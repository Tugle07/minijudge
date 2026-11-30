import { api } from '../api.js?v=548eb69b';
import { diffColor, esc, go, toast } from '../ui.js?v=2934f81a';
import { confirmDialog, pill, promptDialog } from './kit.js?v=dafb460a';
import { renderEditor } from './prob-editor.js?v=bd9c39c7';

const statusPill = (p) => {
  if (p.status === 'deleted') return pill('Thùng rác', 'var(--wa)');
  const v = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
  if (v === 'public') return pill('🌐 Công khai', 'var(--ac)');
  if (v === 'unlisted') return pill('🔗 Có link', '#0284c7');
  if (v === 'restricted') {
    const n = Array.isArray(p.allowUsers) ? p.allowUsers.length : 0;
    return pill(`🔒 Chỉ định (${n})`, '#ea580c');
  }
  return pill('📝 Nháp', 'var(--pd)');
};
const sourceText = (p) => (p.origin === 'repo' ? 'Repo (git)' : p.overridesRepo ? 'Repo · đã sửa trên web' : 'Tạo trên web');

export function probHeadingForMode(mode = 'admin') {
  if (mode === 'teacher') {
    return {
      crumb: 'Học liệu giảng dạy › Ngân hàng bài tập',
      title: 'Ngân hàng bài tập',
      ctaLabel: '+ Tạo bài mới',
    };
  }
  return {
    crumb: 'Học liệu chuẩn › Thư viện đề',
    title: 'Thư viện đề',
    ctaLabel: '+ Tạo bài mới',
  };
}

export function isTeacherOwnProblem(p, me) {
  if (!p || !me) return false;
  return p.origin === 'custom' && !p.overridesRepo && p.createdBy != null && Number(p.createdBy) === Number(me.id);
}

export function splitTeacherProblems(problems = [], me = null) {
  const mine = [];
  const library = [];
  for (const p of problems || []) {
    if (isTeacherOwnProblem(p, me)) {
      mine.push(p);
    } else if (p && p.status !== 'deleted') {
      library.push(p);
    }
  }
  return { mine, library };
}

export function probsBatchBarMarkup({ mode = 'admin', scope = 'all', statusFilter = 'all', sets = [], selectedCount = 0 } = {}) {
  const isTeacher = mode === 'teacher';
  const isTeacherLibrary = isTeacher && scope === 'library';
  const setOptions = (sets || []).map((s) => `<option value="${esc(s.id)}">${esc(s.short || s.title || s.id)}</option>`).join('');

  if (isTeacherLibrary) {
    return `
      <div style="display:flex;align-items:center;gap:12px;">
        <span class="pill" style="background:var(--accent);color:#fff;font-weight:700;font-size:12.5px;padding:3px 10px;" data-batch-count>Đã chọn ${selectedCount} bài</span>
        <button type="button" class="link-btn" data-batch-clear style="font-size:13px;color:var(--fg2);font-weight:550;">Bỏ chọn</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="faint" style="font-size:12.5px">Gắn bài từ Thư viện chung vào khối của bạn:</span>
        <select class="ctl" data-batch-set style="height:32px;font-size:13px;padding:0 8px;">
          <option value="">+ Thêm vào khối của tôi...</option>
          ${setOptions}
        </select>
      </div>`;
  }

  return `
    <div style="display:flex;align-items:center;gap:12px;">
      <span class="pill" style="background:var(--accent);color:#fff;font-weight:700;font-size:12.5px;padding:3px 10px;" data-batch-count>Đã chọn ${selectedCount} bài</span>
      <button type="button" class="link-btn" data-batch-clear style="font-size:13px;color:var(--fg2);font-weight:550;">Bỏ chọn</button>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn-dark" data-batch-action="publish" style="background:#16a34a;color:#fff;border:none;padding:6px 14px;font-size:13px;font-weight:600;border-radius:var(--r-sm);cursor:pointer;display:inline-flex;align-items:center;gap:4px;">✓ Xuất bản</button>
      <button type="button" class="btn-line" data-batch-action="draft" style="padding:6px 14px;font-size:13px;font-weight:600;">Lưu nháp</button>
      ${
        !isTeacher
          ? '<button type="button" class="btn-line" data-batch-action="toggle-library" style="padding:6px 14px;font-size:13px;font-weight:600;color:#8b5cf6;border-color:color-mix(in oklch, #8b5cf6 40%, transparent)">🏛️ Thư viện đề</button>'
          : ''
      }
      <select class="ctl" data-batch-vis style="height:32px;font-size:13px;padding:0 8px;">
        <option value="">⚡ Đổi chế độ hiển thị...</option>
        <option value="public">🌐 Công khai</option>
        <option value="unlisted">🔗 Chỉ xem khi có link</option>
        <option value="restricted">🔒 Chỉ định tài khoản</option>
        <option value="draft">📝 Bản nháp</option>
      </select>
      <select class="ctl" data-batch-set style="height:32px;font-size:13px;padding:0 8px;">
        <option value="">+ Thêm vào khối...</option>
        ${setOptions}
      </select>
      ${statusFilter === 'deleted' ? '<button type="button" class="btn-line" data-batch-action="restore" style="padding:6px 14px;font-size:13px;font-weight:600;">Khôi phục</button>' : ''}
      <button type="button" class="btn-line danger" data-batch-action="delete" style="color:var(--wa);border-color:color-mix(in oklch, var(--wa) 35%, transparent);padding:6px 14px;font-size:13px;font-weight:600;">Xóa (Thùng rác)</button>
    </div>`;
}

function matchProblemFilter(p, f) {
  const q = f.q.trim().toLowerCase();
  if (f.status === 'all') {
    if (p.status === 'deleted') return false;
  } else if (f.status === 'deleted') {
    if (p.status !== 'deleted') return false;
  } else if (f.status === 'library') {
    if (p.status === 'deleted' || !p.isLibrary) return false;
  } else {
    if (p.status === 'deleted') return false;
    const v = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
    if (f.status === 'pub' || f.status === 'public') {
      if (v !== 'public' && p.status !== 'pub') return false;
    } else if (f.status === 'draft') {
      if (v !== 'draft' && p.status !== 'draft') return false;
    } else if (f.status === 'unlisted') {
      if (v !== 'unlisted') return false;
    } else if (f.status === 'restricted') {
      if (v !== 'restricted') return false;
    }
  }
  if (f.set !== 'all' && (f.set === 'none' ? p.sets.length : !p.sets.some((s) => s.id === f.set))) return false;
  if (q && !`${p.id} ${p.title}`.toLowerCase().includes(q)) return false;
  return true;
}

export async function mountProblems(ctx, opts = {}) {
  if (ctx.params?.[0]) return renderEditor(ctx, ctx.params[0]);

  const mode = ctx.workspace?.mode || (ctx.me?.role === 'teacher' ? 'teacher' : 'admin');
  const isTeacher = mode === 'teacher';
  const isAdmin = mode === 'admin';
  const heading = probHeadingForMode(mode);

  ctx.setHead({
    crumb: opts.crumb || heading.crumb,
    title: opts.title || heading.title,
    actions: `<button class="btn-dark" data-new>${esc(heading.ctaLabel)}</button>`,
  });

  let scope = isTeacher ? (ctx.query?.get('scope') === 'library' ? 'library' : 'mine') : (ctx.query?.get('scope') === 'teacher' ? 'teacher' : 'system');
  let [problems, sets] = await Promise.all([
    api(isAdmin ? `/api/admin/problems?scope=${scope}` : '/api/admin/problems'),
    api(isAdmin ? '/api/admin/sets?scope=system' : '/api/admin/sets'),
  ]);
  const f = {
    q: opts.initialQuery ?? ctx.query?.get('q') ?? '',
    set: opts.initialSet ?? ctx.query?.get('set') ?? 'all',
    status: opts.initialStatus ?? ctx.query?.get('status') ?? 'all',
  };
  const selected = new Set();

  function getActivePool() {
    if (!isTeacher) return problems;
    const split = splitTeacherProblems(problems, ctx.me);
    return scope === 'library' ? split.library : split.mine;
  }

  function renderShell() {
    const split = isTeacher ? splitTeacherProblems(problems, ctx.me) : null;
    const mineActiveCount = split ? split.mine.filter((p) => p.status !== 'deleted').length : 0;
    const libCount = split ? split.library.length : 0;
    const isAdminAudit = isAdmin && scope === 'teacher';

    ctx.setHead({
      crumb: opts.crumb || heading.crumb,
      title: opts.title || heading.title,
      actions: isAdminAudit ? '' : `<button class="btn-dark" data-new>${esc(heading.ctaLabel)}</button>`,
    });

    ctx.page.innerHTML = `
      ${
        isTeacher
          ? `<div class="ws-scope-bar">
              <div class="seg" role="tablist" aria-label="Phân loại ngân hàng bài tập" data-prob-subtabs>
                <button type="button" role="tab" class="${scope === 'mine' ? 'on' : ''}" data-prob-scope="mine" aria-selected="${scope === 'mine'}">
                  ✏️ Bài tôi soạn (${mineActiveCount})
                </button>
                <button type="button" role="tab" class="${scope === 'library' ? 'on' : ''}" data-prob-scope="library" aria-selected="${scope === 'library'}">
                  🏛️ Thư viện đề dùng chung (${libCount})
                </button>
              </div>
              <span class="ws-scope-note">
                ${
                  scope === 'library'
                    ? '📖 Chế độ xem trước (Chỉ đọc) · Chọn bài để gắn vào Khối bài tập của bạn'
                    : '✏️ Đề do bạn tự biên soạn · Bộ test ẩn &amp; lời giải được bảo mật riêng'
                }
              </span>
            </div>`
          : `<div class="ws-scope-bar ${isAdminAudit ? 'is-audit' : ''}">
              <div class="seg" role="tablist" aria-label="Phạm vi đề bài" data-prob-subtabs>
                <button type="button" role="tab" class="${scope === 'system' ? 'on' : ''}" data-prob-scope="system" aria-selected="${scope === 'system'}">
                  🏛️ Thư viện đề chuẩn Hệ thống
                </button>
                <button type="button" role="tab" class="${scope === 'teacher' ? 'on' : ''}" data-prob-scope="teacher" aria-selected="${scope === 'teacher'}">
                  🔍 Tra cứu kỹ thuật đề GV (Bảo mật test ẩn &amp; lời giải)
                </button>
              </div>
              <span class="ws-scope-note">
                ${
                  isAdminAudit
                    ? '🔒 Chỉ xem metadata đề do Giảng viên tự soạn; bộ test ẩn và code lời giải được bảo vệ.'
                    : '🏛️ Đề trong repo &amp; Thư viện đề dùng chung toàn hệ thống.'
                }
              </span>
            </div>`
      }
      <div class="filters">
        <input class="ctl" data-q placeholder="Tìm theo mã hoặc tên bài" value="${esc(f.q)}" style="flex:1 1 240px;max-width:340px" />
        <select class="ctl" data-set aria-label="Lọc theo khối">
          <option value="all" ${f.set === 'all' ? 'selected' : ''}>Tất cả khối</option>
          <option value="none" ${f.set === 'none' ? 'selected' : ''}>Chưa thuộc khối nào</option>
          ${sets.map((s) => `<option value="${esc(s.id)}" ${f.set === s.id ? 'selected' : ''}>${esc(s.short)}</option>`).join('')}
        </select>
        ${
          isTeacher && scope === 'library'
            ? ''
            : `<select class="ctl" data-status aria-label="Lọc trạng thái">
                <option value="all" ${f.status === 'all' ? 'selected' : ''}>Mọi trạng thái</option>
                <option value="public" ${f.status === 'public' ? 'selected' : ''}>🌐 Công khai</option>
                <option value="unlisted" ${f.status === 'unlisted' ? 'selected' : ''}>🔗 Có link</option>
                <option value="restricted" ${f.status === 'restricted' ? 'selected' : ''}>🔒 Chỉ định</option>
                <option value="draft" ${f.status === 'draft' ? 'selected' : ''}>📝 Nháp</option>
                ${!isTeacher ? `<option value="library" ${f.status === 'library' ? 'selected' : ''}>🏛️ Thư viện đề chung</option>` : ''}
                <option value="deleted" ${f.status === 'deleted' ? 'selected' : ''}>🗑️ Thùng rác</option>
              </select>`
        }
        <span class="count" data-count></span>
      </div>
      <div class="panel" style="overflow:auto"><table class="atable" style="width:100%;min-width:920px">
        <thead><tr>
          ${isAdminAudit ? '' : '<th style="width:40px;text-align:center"><input type="checkbox" data-select-all title="Chọn tất cả bài hiển thị" style="cursor:pointer;width:16px;height:16px;accent-color:var(--accent);" /></th>'}
          <th style="width:70px;white-space:nowrap;text-align:center">Mã</th>
          <th style="min-width:180px">Tên bài</th>
          <th style="min-width:180px;max-width:320px;white-space:nowrap">Khối</th>
          <th style="width:130px;white-space:nowrap">${isAdminAudit ? 'Giảng viên tạo' : 'Nguồn'}</th>
          <th style="width:85px;white-space:nowrap;text-align:center">Độ khó</th>
          <th style="width:60px;white-space:nowrap;text-align:center">Test</th>
          <th style="width:75px;white-space:nowrap;text-align:center">Bài nộp</th>
          <th style="width:80px;white-space:nowrap;text-align:center">Tỉ lệ AC</th>
          <th style="width:145px;min-width:145px;white-space:nowrap;text-align:center">Trạng thái</th>
        </tr></thead>
        <tbody data-rows></tbody></table><div data-empty></div></div>
      
      <div data-batch-bar hidden class="batch-float-bar"></div>`;
  }

  function updateBatchBar(visibleRows) {
    const bar = ctx.page.querySelector('[data-batch-bar]');
    const selectAll = ctx.page.querySelector('[data-select-all]');
    if (!bar) return;

    const isAdminAudit = isAdmin && scope === 'teacher';
    const n = isAdminAudit ? 0 : selected.size;
    bar.hidden = n === 0;
    bar.innerHTML = probsBatchBarMarkup({
      mode,
      scope,
      statusFilter: f.status,
      sets,
      selectedCount: n,
    });

    if (selectAll) {
      const visibleIds = visibleRows.map((r) => r.id);
      selectAll.checked = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
      selectAll.indeterminate = n > 0 && !selectAll.checked;
    }
  }

  function draw() {
    const pool = getActivePool();
    const isAdminAudit = isAdmin && scope === 'teacher';
    const rows = pool.filter((p) => matchProblemFilter(p, isTeacher && scope === 'library' ? { ...f, status: 'all' } : f));
    const countEl = ctx.page.querySelector('[data-count]');
    if (countEl) countEl.textContent = `${rows.length} bài`;

    const rowsEl = ctx.page.querySelector('[data-rows]');
    if (rowsEl) {
      rowsEl.innerHTML = rows
        .map((p) => {
          const setsList = p.sets.map((s) => s.short);
          const setsTooltip = setsList.join(', ') || '—';
          const setsDisplay = setsList.length > 1
            ? `${esc(setsList[0])} <span class="vis-chip">+${setsList.length - 1}</span>`
            : esc(setsList[0] || '—');
          const srcCol = isAdminAudit ? `<span class="mono">@${esc(p.creatorUsername || '—')}</span>` : sourceText(p);

          return `<tr class="click ${selected.has(p.id) ? 'selected-row' : ''}" data-open="${esc(p.id)}" style="${selected.has(p.id) ? 'background:color-mix(in oklch, var(--accent) 10%, transparent);' : ''}">
            ${isAdminAudit ? '' : `<td style="text-align:center" data-stop-click><input type="checkbox" data-chk="${esc(p.id)}" ${selected.has(p.id) ? 'checked' : ''} style="cursor:pointer;width:16px;height:16px;accent-color:var(--accent);" /></td>`}
            <td class="mono muted" style="white-space:nowrap;text-align:center;font-weight:600">${esc(p.id)}</td>
            <td style="min-width:180px;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600" title="${esc(p.title)}">${esc(p.title)}${p.isLibrary ? ' <span class="vis-chip vis-chip--library" style="margin-left:6px" title="Đề thuộc Thư viện chung của Admin">🏛️ Thư viện</span>' : ''}</td>
            <td class="muted" style="min-width:180px;max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(setsTooltip)}">${setsDisplay}</td>
            <td class="muted" style="font-size:13px;white-space:nowrap">${srcCol}</td>
            <td style="color:${diffColor(p.difficulty)};white-space:nowrap;text-align:center;font-weight:600">${esc(p.difficulty)}</td>
            <td class="mono" style="white-space:nowrap;text-align:center">${p.tests}</td>
            <td class="mono" style="white-space:nowrap;text-align:center">${p.submissions}</td>
            <td class="mono" style="white-space:nowrap;text-align:center">${p.acRate}%</td>
            <td style="width:145px;min-width:145px;white-space:nowrap;text-align:center">${statusPill(p)}</td></tr>`;
        })
        .join('');
    }

    const emptyEl = ctx.page.querySelector('[data-empty]');
    if (emptyEl) {
      if (rows.length) {
        emptyEl.innerHTML = '';
      } else if (isTeacher && scope === 'mine' && pool.length === 0) {
        emptyEl.innerHTML = '<div class="empty" style="display:flex;flex-direction:column;align-items:center;gap:10px">Bạn chưa soạn bài tập riêng nào. Bấm <b>+ Tạo bài mới</b> để biên soạn hoặc chuyển sang tab <b>🏛️ Thư viện đề dùng chung</b> để gắn đề có sẵn vào khối bài.</div>';
      } else {
        emptyEl.innerHTML = '<div class="empty" style="display:flex;flex-direction:column;align-items:center;gap:10px">Không có bài nào khớp bộ lọc.<button type="button" class="btn-line" data-clear>Xóa bộ lọc</button></div>';
      }
    }

    updateBatchBar(rows);
  }

  renderShell();

  ctx.page.addEventListener('input', (e) => {
    if (e.target.matches('[data-q]')) {
      f.q = e.target.value;
      draw();
    }
  });
  ctx.page.addEventListener('change', async (e) => {
    if (e.target.matches('[data-set]')) {
      f.set = e.target.value;
      draw();
      return;
    }
    if (e.target.matches('[data-status]')) {
      f.status = e.target.value;
      draw();
      return;
    }

    // Checkbox chọn bài đơn lẻ
    if (e.target.matches('[data-chk]')) {
      const id = e.target.dataset.chk;
      if (e.target.checked) selected.add(id);
      else selected.delete(id);
      draw();
      return;
    }

    // Checkbox chọn tất cả bài đang hiển thị
    if (e.target.matches('[data-select-all]')) {
      const pool = getActivePool();
      const visible = pool.filter((p) => matchProblemFilter(p, isTeacher && scope === 'library' ? { ...f, status: 'all' } : f));
      if (e.target.checked) {
        visible.forEach((p) => selected.add(p.id));
      } else {
        visible.forEach((p) => selected.delete(p.id));
      }
      draw();
      return;
    }

    if (e.target.matches('[data-batch-vis]') && e.target.value) {
      if (isTeacher && scope === 'library') return;
      const visibility = e.target.value;
      const ids = Array.from(selected);
      if (!ids.length) return;
      try {
        await api('/api/admin/problems/batch', { method: 'POST', body: { action: 'visibility', ids, visibility } });
        toast(`Đã đổi chế độ cho ${ids.length} bài!`);
        selected.clear();
        [problems, sets] = await Promise.all([api('/api/admin/problems'), api('/api/admin/sets')]);
        renderShell();
        draw();
      } catch (err) {
        toast(err.message);
      }
      e.target.value = '';
      return;
    }

    // Chọn Khối từ dropdown thao tác hàng loạt
    if (e.target.matches('[data-batch-set]') && e.target.value) {
      const setId = e.target.value;
      const ids = Array.from(selected);
      if (!ids.length) return;
      try {
        await api('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId, ids } });
        toast(`Đã thêm ${ids.length} bài vào khối!`);
        selected.clear();
        [problems, sets] = await Promise.all([api('/api/admin/problems'), api('/api/admin/sets')]);
        renderShell();
        draw();
      } catch (err) {
        toast(err.message);
      }
      e.target.value = '';
    }
  });

  ctx.page.addEventListener('click', async (e) => {
    const scopeBtn = e.target.closest('[data-prob-scope]');
    if (scopeBtn) {
      const nextScope = scopeBtn.dataset.probScope;
      if (nextScope && nextScope !== scope) {
        scope = nextScope;
        selected.clear();
        f.status = 'all';
        if (isAdmin) {
          problems = await api(`/api/admin/problems?scope=${scope}`);
        }
        renderShell();
        draw();
      }
      return;
    }

    // Ngăn click vào checkbox mở modal sửa bài
    if (e.target.closest('[data-stop-click]') || e.target.matches('[data-chk]') || e.target.matches('[data-select-all]')) {
      return;
    }

    // Thao tác hàng loạt (Batch actions)
    const batchBtn = e.target.closest('[data-batch-action]');
    if (batchBtn) {
      const act = batchBtn.dataset.batchAction;
      if (isTeacher && (act === 'toggle-library' || scope === 'library')) return;
      const ids = Array.from(selected);
      if (!ids.length) return;

      if (act === 'delete') {
        const ok = await confirmDialog({
          title: `Xóa ${ids.length} bài tập?`,
          body: `Các bài được chọn sẽ được chuyển vào Thùng rác và gỡ khỏi các khối bài tập.`,
          cta: 'Xóa bài',
          danger: true,
        });
        if (!ok) return;
      }

      try {
        await api('/api/admin/problems/batch', { method: 'POST', body: { action: act, ids } });
        const actLabel = act === 'publish' ? 'xuất bản' : act === 'draft' ? 'lưu nháp' : act === 'restore' ? 'khôi phục' : act === 'toggle-library' ? 'cập nhật Thư viện đề cho' : 'chuyển vào thùng rác';
        toast(`Đã ${actLabel} ${ids.length} bài tập!`);
        selected.clear();
        [problems, sets] = await Promise.all([api('/api/admin/problems'), api('/api/admin/sets')]);
        renderShell();
        draw();
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    // Bỏ chọn tất cả
    if (e.target.closest('[data-batch-clear]')) {
      selected.clear();
      draw();
      return;
    }

    const row = e.target.closest('[data-open]');
    if (row) return go(`#/probs/${encodeURIComponent(row.dataset.open)}`);
    if (e.target.closest('[data-clear]')) {
      Object.assign(f, { q: '', set: 'all', status: 'all' });
      const qInput = ctx.page.querySelector('[data-q]');
      const setSelect = ctx.page.querySelector('[data-set]');
      const statusSelect = ctx.page.querySelector('[data-status]');
      if (qInput) qInput.value = '';
      if (setSelect) setSelect.value = 'all';
      if (statusSelect) statusSelect.value = 'all';
      draw();
    }
  });

  const actionsEl = ctx.actions?.();
  const onActionClick = async (e) => {
    if (!e.target.closest('[data-new]')) return;
    const nums = problems.map((p) => Number(/^P(\d+)$/.exec(p.id)?.[1] || 0));
    const suggestion = `P${String(Math.max(0, ...nums) + 1).padStart(2, '0')}`;
    const id = await promptDialog({
      title: 'Tạo bài mới',
      body: 'Bài mới được lưu dạng nháp. Sau khi soạn đề, thêm test và kiểm tra lời giải thì bấm Xuất bản.',
      label: 'Mã bài (chữ in hoa, số, dấu _)',
      value: suggestion,
      mono: true,
    });
    if (!id) return;
    try {
      const p = await api('/api/admin/problems', { method: 'POST', body: { id } });
      toast(`Đã tạo ${p.id} (nháp)`);
      go(`#/probs/${encodeURIComponent(p.id)}`);
    } catch (err) {
      toast(err.message);
    }
  };
  actionsEl?.addEventListener('click', onActionClick);

  draw();
  return () => {
    actionsEl?.removeEventListener('click', onActionClick);
  };
}

export async function render(ctx) {
  return mountProblems(ctx);
}
