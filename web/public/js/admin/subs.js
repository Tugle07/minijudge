import { api } from '../api.js?v=548eb69b';
import { highlightCode } from '../highlight.js?v=15b39b9d';
import { badge, esc, renderAvatar, toast, verdictLabel, verdictVar } from '../ui.js?v=2934f81a';
import { confirmDialog, fmtDateTime, openDrawer } from './kit.js?v=dafb460a';

const VERDICTS = ['AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'PENDING'];
const HEADS = [
  ['id', 'ID', true],
  [null, 'Thời gian', false],
  [null, 'Người nộp', false],
  [null, 'Bài', false],
  [null, 'Kết quả', false],
  ['time', 'Thời gian chạy', true],
  ['memory', 'Bộ nhớ', true],
  [null, 'Mã nguồn', false],
];

const vText = (v) => `<span class="vtext" style="--v:${verdictVar(v)}">${badge(v)}<span style="white-space:nowrap">${esc(verdictLabel(v))}</span></span>`;

export function parseSubsQuery(queryOrSearch = '') {
  const params =
    queryOrSearch instanceof URLSearchParams
      ? queryOrSearch
      : new URLSearchParams(String(queryOrSearch || '').replace(/^[#?]+/, ''));
  return {
    user: params.get('user') || '',
    problem: params.get('problem') || 'all',
    set: params.get('set') || 'all',
    verdict: params.get('verdict') || 'all',
    date: params.get('date') || 'all',
    classId: params.get('classId') || 'all',
    sort: params.get('sort') || 'id',
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
    page: Math.max(0, Number(params.get('page')) || 0),
    subId: Number(params.get('subId') || params.get('open')) || 0,
  };
}

export function renderSubsFilterBarHtml({ f = {}, problems = [], sets = [], classes = [], mode = 'admin' } = {}) {
  return `
    <div class="filters">
      <input class="ctl mono" data-f="user" value="${esc(f.user || '')}" placeholder="Người dùng (MSSV / tên)" aria-label="Lọc người dùng" style="flex:0 1 190px;font-size:13.5px" />
      <select class="ctl" data-f="classId" aria-label="Lọc lớp học">
        <option value="all">${mode === 'teacher' ? 'Mọi lớp phụ trách' : 'Mọi lớp học'}</option>
        ${(Array.isArray(classes) ? classes : [])
          .map(
            (c) =>
              `<option value="${esc(String(c.id))}" ${String(f.classId) === String(c.id) ? 'selected' : ''}>${esc(c.name)}${c.class_code ? ` (${esc(c.class_code)})` : ''}</option>`,
          )
          .join('')}
      </select>
      <select class="ctl" data-f="problem" aria-label="Lọc bài">
        <option value="all">Mọi bài</option>
        ${(Array.isArray(problems) ? problems : [])
          .map((p) => `<option value="${esc(p.id)}" ${f.problem === p.id ? 'selected' : ''}>${esc(p.id)} · ${esc(p.title)}</option>`)
          .join('')}
      </select>
      <select class="ctl" data-f="set" aria-label="Lọc khối">
        <option value="all">Mọi khối</option>
        ${(Array.isArray(sets) ? sets : [])
          .map((s) => `<option value="${esc(s.id)}" ${f.set === s.id ? 'selected' : ''}>${esc(s.short || s.title)}</option>`)
          .join('')}
      </select>
      <select class="ctl" data-f="verdict" aria-label="Lọc kết quả">
        <option value="all">Mọi kết quả</option>
        ${VERDICTS.map((v) => `<option value="${v}" ${f.verdict === v ? 'selected' : ''}>${v === 'PENDING' ? 'Đang chấm' : v}</option>`).join('')}
      </select>
      <select class="ctl" data-f="date" aria-label="Lọc thời gian">
        <option value="all" ${f.date === 'all' ? 'selected' : ''}>Mọi lúc</option>
        <option value="today" ${f.date === 'today' ? 'selected' : ''}>Hôm nay</option>
        <option value="yday" ${f.date === 'yday' ? 'selected' : ''}>Hôm qua</option>
      </select>
      <span class="count" data-count></span>
    </div>`;
}

export async function render(ctx) {
  const mode = ctx.workspace?.mode || (ctx.me?.role === 'teacher' ? 'teacher' : 'admin');
  const [problems, sets, classes] = await Promise.all([
    api('/api/admin/problems'),
    api('/api/admin/sets'),
    api('/api/classes').catch(() => []),
  ]);
  const parsed = parseSubsQuery(ctx.query || location.hash.split('?')[1] || '');
  const f = {
    user: parsed.user,
    problem: parsed.problem,
    set: parsed.set,
    verdict: parsed.verdict,
    date: parsed.date,
    classId: parsed.classId,
    sort: parsed.sort,
    dir: parsed.dir,
    page: parsed.page,
  };
  let data = { rows: [], total: 0, page: 0, pageSize: 20 };
  const sel = new Set();
  let timer;

  const head = () =>
    ctx.setHead({
      crumb: mode === 'teacher' ? 'Bài nộp sinh viên' : 'Giám sát (Chỉ đọc) › Nhật ký bài nộp',
      title: mode === 'teacher' ? 'Bài nộp sinh viên trong lớp' : 'Nhật ký bài nộp',
      actions: `<button class="btn-dark" data-rejudge ${sel.size ? '' : 'disabled'}>Chấm lại ${sel.size ? `(${sel.size})` : ''}</button>`,
    });

  ctx.page.innerHTML = `
    ${renderSubsFilterBarHtml({ f, problems, sets, classes, mode })}
    <div class="panel" style="overflow:auto"><table class="atable" style="min-width:940px">
      <thead data-head></thead><tbody data-rows></tbody></table>
      <div data-empty></div>
      <div class="pager"><span data-pagelabel></span><div style="display:flex;gap:6px"><button class="btn-line" style="height:32px" data-prev>‹ Trước</button><button class="btn-line" style="height:32px" data-next>Sau ›</button></div></div>
    </div>`;
  const $ = (s) => ctx.page.querySelector(s);

  let alive = true;
  async function load() {
    clearTimeout(timer);
    try {
      const qs = new URLSearchParams({ ...f, page: String(f.page) });
      const fresh = await api(`/api/admin/submissions?${qs}`);
      if (!alive) return;
      data = fresh;
      draw();
    } catch {}
    if (alive) {
      const drawerOpen = document.querySelector('.drawer:not([hidden]), dialog[open], .modal-overlay:not([hidden])');
      timer = setTimeout(load, drawerOpen ? 6000 : 3000);
    }
  }

  function draw() {
    head();
    const allSel = data.rows.length && data.rows.every((r) => sel.has(r.id));
    $('[data-head]').innerHTML = `<tr><th style="width:44px"><input type="checkbox" data-all ${allSel ? 'checked' : ''} aria-label="Chọn tất cả trên trang" /></th>${HEADS.map(
      ([k, l, sortable], i) =>
        `<th class="${i === 5 || i === 6 ? 'num' : ''}" ${k ? `aria-sort="${f.sort === k ? (f.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"` : ''}>${
          sortable ? `<button class="sort" data-sort="${k}" style="color:${f.sort === k ? 'var(--fg)' : 'inherit'}">${l} ${f.sort === k ? (f.dir === 'asc' ? '↑' : '↓') : ''}</button>` : l
        }</th>`,
    ).join('')}</tr>`;
    $('[data-rows]').innerHTML = data.rows
      .map(
        (r) => `<tr class="${sel.has(r.id) ? 'sel' : ''}">
          <td><input type="checkbox" data-sel="${r.id}" ${sel.has(r.id) ? 'checked' : ''} aria-label="Chọn bài nộp" /></td>
          <td><button class="link-btn mono" data-open="${r.id}" style="color:var(--fg);font-weight:500;text-decoration:underline;text-decoration-color:var(--line2);text-underline-offset:3px">#${r.id}</button></td>
          <td class="mono muted" style="white-space:nowrap">${fmtDateTime(r.created_at)}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px;">
              ${renderAvatar(r.username, r.avatar, 26, r.fullName)}
              <div style="display:flex;flex-direction:column;min-width:0;">
                <a href="/#/profile/${encodeURIComponent(r.username)}" target="_blank" style="font-weight:600;font-size:13.5px;color:inherit;text-decoration:none;" class="ellipsis" title="Xem hồ sơ ${esc(r.fullName || r.username)}">
                  ${esc(r.fullName || r.username)}
                </a>
                <span class="mono faint" style="font-size:11.5px;">${esc(r.username)}</span>
              </div>
            </div>
          </td>
          <td>
            <div style="display:inline-flex;align-items:center;gap:6px;max-width:280px;">
              <a href="/#/problem/${encodeURIComponent(r.problem_id)}" target="_blank" style="color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:6px;min-width:0;" class="ellipsis" title="Xem đề bài ${esc(r.problem_id)} · ${esc(r.title)} (tab mới)">
                <span class="mono" style="color:var(--accent);font-weight:600;">${esc(r.problem_id)}</span>
                <span style="font-weight:500;" class="ellipsis">${esc(r.title)}</span>
                <span class="faint" style="font-size:11px;opacity:0.7;flex-shrink:0;">↗</span>
              </a>
              <a href="#/probs/${encodeURIComponent(r.problem_id)}" style="color:var(--fg3);text-decoration:none;font-size:11px;opacity:0.75;padding:1px 5px;border-radius:4px;border:1px solid var(--line2);flex-shrink:0;" title="Xem / Chỉnh sửa đề bài">
                Đề
              </a>
            </div>
          </td>
          <td>${vText(r.verdict)}</td>
          <td class="num muted">${r.verdict === 'CE' || r.time_ms == null ? '—' : `${r.verdict === 'TLE' ? '> ' : ''}${r.time_ms} ms`}</td>
          <td class="num muted">${r.verdict === 'CE' || r.memory_kb == null ? '—' : `${r.memory_kb} KB`}</td>
          <td><button type="button" class="btn-line" data-open="${r.id}" style="height:28px;padding:0 10px;font-size:12px">🔍 Xem code</button></td></tr>`,
      )
      .join('');
    $('[data-empty]').innerHTML = data.rows.length
      ? ''
      : '<div class="empty" style="display:flex;flex-direction:column;align-items:center;gap:10px">Không có bài nộp nào khớp bộ lọc.<button class="btn-line" data-clear>Xóa bộ lọc</button></div>';
    const from = data.page * data.pageSize;
    $('[data-count]').textContent = `${data.total} bài nộp`;
    $('[data-pagelabel]').textContent = data.total ? `${from + 1}–${Math.min(data.total, from + data.pageSize)} trên ${data.total}` : '0 kết quả';
    $('[data-prev]').disabled = data.page === 0;
    $('[data-next]').disabled = from + data.pageSize >= data.total;
  }

  async function openDetail(id) {
    const s = await api(`/api/admin/submissions/${id}`);
    const lang = s.lang || 'c';
    const codeData = highlightCode(s.source || '', lang);
    const lineCount = (s.source || '').split('\n').length;
    const tests = s.tests.length
      ? s.tests
          .map(
            (t, i) => `<div style="display:grid;grid-template-columns:44px 1fr 80px 84px;gap:10px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line);font-size:14px">
              <span class="mono muted">#${i + 1}</span>${vText(t.verdict)}<span class="mono muted" style="text-align:right">${t.time_ms} ms</span><span class="mono muted" style="text-align:right">${t.memory_kb} KB</span></div>`,
          )
          .join('')
      : '';
    const drawer = openDrawer({
      wide: true,
      title: `<b class="mono" style="font-weight:600;font-size:16px">#${s.id}</b>${vText(s.verdict)}`,
      html: `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;font-size:14px">
          <div style="display:flex;flex-direction:column">
            <span class="faint" style="font-size:12.5px">Người nộp</span>
            <div style="display:flex;align-items:center;gap:6px;margin-top:2px;">
              ${renderAvatar(s.username, s.avatar, 22, s.fullName)}
              <b style="font-weight:600">${esc(s.fullName || s.username)}</b>
              ${s.fullName ? `<span class="mono faint" style="font-size:12px">(${esc(s.username)})</span>` : ''}
            </div>
          </div>
          <div style="display:flex;flex-direction:column">
            <span class="faint" style="font-size:12.5px">Bài</span>
            <div style="display:flex;align-items:center;gap:8px;margin-top:2px;">
              <a href="/#/problem/${encodeURIComponent(s.problemId)}" target="_blank" style="color:var(--accent);font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:4px;" title="Xem trang đề bài (tab mới)">
                ${esc(s.problemId)} · ${esc(s.title)} <span style="font-size:11px">↗</span>
              </a>
              <a href="#/probs/${encodeURIComponent(s.problemId)}" class="link-btn faint" style="font-size:12px;text-decoration:underline;" title="Xem / Chỉnh sửa đề bài">
                [Xem đề]
              </a>
            </div>
          </div>
          <div style="display:flex;flex-direction:column"><span class="faint" style="font-size:12.5px">Thời điểm</span><span class="mono">${fmtDateTime(s.createdAt)}</span></div>
        </div>
        ${tests || s.compileLog ? `<div style="border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden">${tests}${s.compileLog ? `<pre class="celog" style="border:0;border-radius:0;max-height:160px">${esc(s.compileLog)}</pre>` : ''}</div>` : ''}
        ${s.failOutput ? `<div style="display:flex;flex-direction:column;gap:4px;"><span style="font-size:12px;font-weight:600;color:var(--wa);text-transform:uppercase;letter-spacing:.04em">Kết quả in ra của thí sinh (Gây sai test):</span><pre class="celog" style="border:1px solid color-mix(in oklch, var(--wa) 40%, var(--line));background:color-mix(in oklch, var(--wa) 6%, var(--bg2));color:var(--fg);max-height:140px;white-space:pre-wrap;font-size:13px;">${esc(s.failOutput)}</pre></div>` : ''}
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span style="font-size:12.5px;font-weight:700;color:var(--fg3);text-transform:uppercase;letter-spacing:.04em">Mã nguồn</span>
              <span class="pill" style="font-size:11px;padding:1px 7px;background:var(--bg3);border:1px solid var(--line2);color:var(--accent);font-weight:700;text-transform:uppercase">${esc(lang)}</span>
              <span class="faint mono" style="font-size:11.5px">${lineCount} dòng · ${(s.source || '').length} bytes</span>
            </div>
            <button class="btn-line" data-copy-source type="button" style="height:26px;font-size:11.5px;padding:0 10px;display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
              📋 Sao chép code
            </button>
          </div>
          <div class="code-viewer-panel" style="display:flex;border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;background:#0d1117;max-height:550px;">
            <pre class="code-gutter" style="margin:0;padding:12px 10px 12px 12px;text-align:right;color:#6e7681;user-select:none;background:#090d13;border-right:1px solid #21262d;font:13px/22px var(--font-code);font-variant-ligatures:none !important;font-feature-settings:'liga' 0, 'calt' 0 !important;white-space:pre;">${codeData.gutter}</pre>
            <pre class="sub-code code-content" tabindex="0" style="margin:0;padding:12px 16px;flex:1;overflow:auto;background:transparent;border:0;color:#e6edf3;font:13px/22px var(--font-code);font-variant-ligatures:none !important;font-feature-settings:'liga' 0, 'calt' 0 !important;white-space:pre;tab-size:4;">${codeData.html}</pre>
          </div>
        </div>`,
      footer: '<button class="btn-dark" data-rejudge-one>Chấm lại</button>',
    });
    drawer.el.querySelector('[data-copy-source]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(s.source || '');
        toast('Đã sao chép mã nguồn vào clipboard');
      } catch {
        toast('Không thể sao chép');
      }
    });
    drawer.el.addEventListener('click', async (e) => {
      if (!e.target.closest('[data-rejudge-one]')) return;
      await api('/api/admin/rejudge', { method: 'POST', body: { ids: [s.id] } });
      toast('Đã đưa bài vào hàng đợi chấm lại');
      drawer.close();
      load();
    });
  }

  ctx.page.addEventListener('input', (e) => {
    if (e.target.dataset.f !== 'user') return;
    f.user = e.target.value;
    f.page = 0;
    clearTimeout(timer);
    timer = setTimeout(load, 300);
  });
  ctx.page.addEventListener('change', (e) => {
    const k = e.target.dataset.f;
    if (k && k !== 'user') {
      f[k] = e.target.value;
      f.page = 0;
      return load();
    }
    if (e.target.matches('[data-all]')) {
      data.rows.forEach((r) => (e.target.checked ? sel.add(r.id) : sel.delete(r.id)));
      return draw();
    }
    if (e.target.matches('[data-sel]')) {
      const id = Number(e.target.dataset.sel);
      e.target.checked ? sel.add(id) : sel.delete(id);
      draw();
    }
  });
  ctx.page.addEventListener('click', (e) => {
    const t = e.target;
    const sort = t.closest('[data-sort]');
    if (sort) {
      f.dir = f.sort === sort.dataset.sort && f.dir === 'desc' ? 'asc' : 'desc';
      f.sort = sort.dataset.sort;
      f.page = 0;
      return load();
    }
    if (t.closest('[data-open]')) return openDetail(Number(t.closest('[data-open]').dataset.open));
    if (t.closest('[data-prev]')) return (f.page -= 1), load();
    if (t.closest('[data-next]')) return (f.page += 1), load();
    if (t.closest('[data-clear]')) {
      Object.assign(f, { user: '', problem: 'all', set: 'all', verdict: 'all', date: 'all', classId: 'all', page: 0 });
      ctx.page.querySelectorAll('[data-f]').forEach((el) => (el.value = el.dataset.f === 'user' ? '' : 'all'));
      load();
    }
  });
  ctx.actions().addEventListener('click', async (e) => {
    if (!e.target.closest('[data-rejudge]') || !sel.size) return;
    const ok = await confirmDialog({
      title: `Chấm lại ${sel.size} bài nộp?`,
      body: 'Kết quả cũ sẽ được thay bằng kết quả chấm mới với bộ test hiện tại.',
      cta: 'Chấm lại',
    });
    if (!ok) return;
    const { queued } = await api('/api/admin/rejudge', { method: 'POST', body: { ids: [...sel] } });
    sel.clear();
    toast(`Đã đưa ${queued} bài vào hàng đợi chấm lại`);
    load();
  });

  await load();
  if (parsed.subId > 0) {
    openDetail(parsed.subId).catch(() => {});
  }
  return () => {
    alive = false;
    clearTimeout(timer);
  };
}
