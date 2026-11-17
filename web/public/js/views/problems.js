import { api } from '../api.js?v=36';
import { esc, SPINNER } from '../ui.js?v=36';

const PAGE_SIZES = [30, 50, 100];
const DIFFICULTIES = ['Dễ', 'Trung bình', 'Khó'];
const STATUS_LABELS = { '': 'Chưa làm', tried: 'Đang thử', ac: 'Đã AC' };

const state = {
  all: [],
  filtered: [],
  query: '',
  course: '',
  difficulty: '',
  status: '',
  tag: '',
  hideSolved: false,
  sort: { key: 'id', dir: 'asc' },
  page: 1,
  pageSize: 30,
};

const norm = (value) => String(value ?? '').toLocaleLowerCase('vi');
const idCompare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function getRoot(ctx) {
  return (
    ctx?.view ||
    ctx?.el ||
    ctx?.root ||
    ctx?.container ||
    document.querySelector('#view') ||
    document.querySelector('#app') ||
    document.body
  );
}

function sortProblems(items) {
  const { key, dir } = state.sort;
  const sign = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    let av = a[key],
      bv = b[key];
    if (key === 'difficulty') {
      av = DIFFICULTIES.indexOf(av);
      bv = DIFFICULTIES.indexOf(bv);
    }
    if (key === 'solved') return (Number(av || 0) - Number(bv || 0)) * sign;
    return (key === 'id' ? idCompare(String(av), String(bv)) : norm(av).localeCompare(norm(bv), 'vi')) * sign;
  });
}

function applyFilters() {
  const q = norm(state.query);
  state.filtered = sortProblems(
    state.all.filter((p) => {
      const haystack = [p.id, p.title, ...(p.tags || []), ...(p.courses || []), p.isLibrary ? 'thư viện library' : ''].map(norm).join(' ');
      return (
        (!q || haystack.includes(q)) &&
        (!state.course || (p.courses || []).includes(state.course)) &&
        (!state.difficulty || p.difficulty === state.difficulty) &&
        (!state.status || (p.my || '') === state.status) &&
        (!state.tag || (p.tags || []).includes(state.tag)) &&
        (!state.hideSolved || p.my !== 'ac')
      );
    })
  );
  const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
  state.page = Math.min(state.page, maxPage);
}

function difficultyMarkup(difficulty) {
  const level = DIFFICULTIES.indexOf(difficulty) + 1;
  return `<span class="probset-difficulty probset-difficulty--${level}" title="${esc(difficulty)}"><i></i><i></i><i></i><b>${esc(difficulty)}</b></span>`;
}

function statusMarkup(status) {
  const symbol = status === 'ac' ? '✓' : status === 'tried' ? '✕' : '—';
  return `<span class="probset-status probset-status--${status || 'idle'}" title="${STATUS_LABELS[status || '']}">${symbol}</span>`;
}

function selectMarkup(name, label, values, current, allLabel = 'Tất cả') {
  return `<label class="probset-select"><span class="sr-only">${label}</span><select data-filter="${name}"><option value="">${allLabel}</option>${values
    .map((v) => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`)
    .join('')}</select></label>`;
}

function uniqueValues(key) {
  const values = new Set();
  state.all.forEach((p) => (Array.isArray(p[key]) ? p[key] : [p[key]]).filter(Boolean).forEach((v) => values.add(v)));
  return [...values].sort((a, b) => String(a).localeCompare(String(b), 'vi'));
}

function renderToolbar() {
  const courses = uniqueValues('courses');
  const tags = uniqueValues('tags');
  return `<section class="probset-toolbar" aria-label="Bộ lọc bài tập">
    <label class="probset-search"><span class="probset-search-icon">⌕</span><input data-search type="search" value="${esc(state.query)}" placeholder="Tìm mã bài, tên bài, chủ đề, thư viện…" autocomplete="off"><kbd>/</kbd></label>
    ${selectMarkup('course', 'Khóa học', courses, state.course, 'Tất cả bài tập')}
    ${selectMarkup('difficulty', 'Độ khó', DIFFICULTIES, state.difficulty, 'Mọi độ khó')}
    ${selectMarkup('status', 'Trạng thái', ['ac', 'tried'], state.status, 'Mọi trạng thái')}
    <label class="probset-check"><input type="checkbox" data-hide ${state.hideSolved ? 'checked' : ''}><span>Ẩn bài đã giải</span></label>
  </section>
  <div class="probset-topics" role="list" aria-label="Chủ đề">
    <button class="probset-topic ${!state.tag ? 'is-active' : ''}" data-tag="">Tất cả</button>${tags
      .map((t) => `<button class="probset-topic ${state.tag === t ? 'is-active' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`)
      .join('')}
  </div>`;
}

function renderTable() {
  const start = (state.page - 1) * state.pageSize;
  const rows = state.filtered.slice(start, start + state.pageSize);
  const arrow = (key) =>
    state.sort.key === key ? `<span class="probset-sort-arrow">${state.sort.dir === 'asc' ? '↑' : '↓'}</span>` : '';
  return `<div class="probset-table-wrap"><table class="probset-table"><thead><tr>
    <th class="probset-col-status">TT</th><th><button data-sort="id"># ${arrow('id')}</button></th><th><button data-sort="title">Tên bài ${arrow('title')}</button></th><th><button data-sort="difficulty">Độ khó ${arrow('difficulty')}</button></th><th><button data-sort="solved">Đã giải ${arrow('solved')}</button></th><th class="probset-col-action"></th>
  </tr></thead><tbody>${
    rows.length
      ? rows
          .map(
            (p) => `<tr>
    <td>${statusMarkup(p.my)}</td><td><a class="probset-id" href="#/problem/${encodeURIComponent(p.id)}${p.setId ? `?set=${encodeURIComponent(p.setId)}` : ''}">${esc(p.id)}</a></td>
    <td>
      <a class="probset-title" href="#/problem/${encodeURIComponent(p.id)}${p.setId ? `?set=${encodeURIComponent(p.setId)}` : ''}">${esc(p.title)}</a>
      <div class="probset-tags">
        ${p.isLibrary ? '<span class="probset-badge-lib">🏛️ Thư viện</span>' : ''}
        ${(p.courses || []).filter(c => c !== 'Thư viện đề').map(c => `<span class="probset-badge-course">${esc(c)}</span>`).join('')}
        ${(p.tags || []).map((t) => `<span>${esc(t)}</span>`).join('<i>·</i>')}
      </div>
    </td>
    <td>${difficultyMarkup(p.difficulty)}</td><td><span class="probset-solved">👤 ${Number(p.solved || 0).toLocaleString('vi-VN')}</span><small>${Number(p.acRate || 0)}% AC</small></td>
    <td><a class="probset-action" href="#/problem/${encodeURIComponent(p.id)}${p.setId ? `?set=${encodeURIComponent(p.setId)}` : ''}">Làm bài <span>→</span></a></td>
  </tr>`
          )
          .join('')
      : `<tr><td colspan="6" class="probset-empty">Không tìm thấy bài tập phù hợp.</td></tr>`
  }</tbody></table></div>`;
}

function renderPagination() {
  const total = state.filtered.length;
  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  const from = total ? (state.page - 1) * state.pageSize + 1 : 0;
  const to = Math.min(state.page * state.pageSize, total);
  const buttons = [Math.max(1, state.page - 1), state.page, Math.min(pages, state.page + 1)].filter(
    (p, i, a) => p >= 1 && p <= pages && a.indexOf(p) === i
  );
  return `<footer class="probset-pagination"><span>Hiển thị <b>${from}–${to}</b> trong <b>${total}</b> bài</span><div class="probset-pages"><button data-page="prev" ${state.page === 1 ? 'disabled' : ''}>←</button>${buttons
    .map((p) => `<button data-page="${p}" class="${p === state.page ? 'is-current' : ''}">${p}</button>`)
    .join('')}<button data-page="next" ${state.page === pages ? 'disabled' : ''}>→</button></div><label class="probset-page-size"><span>Dòng</span><select data-page-size>${PAGE_SIZES.map(
    (s) => `<option ${s === state.pageSize ? 'selected' : ''}>${s}</option>`
  ).join('')}</select></label></footer>`;
}

function renderView(root) {
  const activeEl = document.activeElement;
  const isSearchActive = activeEl && activeEl.matches && activeEl.matches('[data-search]');
  const cursorStart = isSearchActive ? activeEl.selectionStart : null;
  const cursorEnd = isSearchActive ? activeEl.selectionEnd : null;

  applyFilters();
  const ac = state.all.filter((p) => p.my === 'ac').length;
  root.innerHTML = `<main class="probset"><header class="probset-header"><div><p class="probset-eyebrow">MINIJUDGE / PROBLEMSET</p><h1>Kho bài tập <span>(${state.all.length || 352})</span></h1></div><div class="probset-stats"><span>Đã AC: <b>${ac}/${state.all.length || 352}</b></span><span>Đang thử: <b>${state.all.filter((p) => p.my === 'tried').length}</b></span><span>Hoàn thành: <b>${state.all.length ? Math.round((ac / state.all.length) * 100) : 0}%</b></span></div></header>${renderToolbar()}${renderTable()}${renderPagination()}</main>`;
  bindEvents(root);

  if (isSearchActive) {
    const newSearch = root.querySelector('[data-search]');
    if (newSearch) {
      newSearch.focus();
      if (cursorStart !== null && cursorEnd !== null) {
        newSearch.setSelectionRange(cursorStart, cursorEnd);
      }
    }
  }
}

function bindEvents(root) {
  root.querySelector('[data-search]')?.addEventListener('input', (e) => {
    state.query = e.target.value;
    state.page = 1;
    renderView(root);
  });
  root.querySelectorAll('[data-filter]').forEach((el) =>
    el.addEventListener('change', (e) => {
      state[e.target.dataset.filter] = e.target.value;
      state.page = 1;
      renderView(root);
    })
  );
  root.querySelector('[data-hide]')?.addEventListener('change', (e) => {
    state.hideSolved = e.target.checked;
    state.page = 1;
    renderView(root);
  });
  root.querySelectorAll('[data-tag]').forEach((el) =>
    el.addEventListener('click', () => {
      state.tag = el.dataset.tag;
      state.page = 1;
      renderView(root);
    })
  );
  root.querySelectorAll('[data-sort]').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.sort;
      state.sort = {
        key,
        dir: state.sort.key === key && state.sort.dir === 'asc' ? 'desc' : 'asc',
      };
      renderView(root);
    })
  );
  root.querySelectorAll('[data-page]').forEach((el) =>
    el.addEventListener('click', () => {
      const pages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
      const value =
        el.dataset.page === 'prev'
          ? state.page - 1
          : el.dataset.page === 'next'
          ? state.page + 1
          : Number(el.dataset.page);
      state.page = Math.max(1, Math.min(pages, value));
      renderView(root);
      /* Đổi trang thì cuộn về đầu danh sách (trước đây giữ nguyên vị trí ở cuối trang). */
      const top = root.getBoundingClientRect().top + window.scrollY - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    })
  );
  root.querySelector('[data-page-size]')?.addEventListener('change', (e) => {
    state.pageSize = Number(e.target.value);
    state.page = 1;
    renderView(root);
  });
  root.querySelector('[data-search]')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      state.query = '';
      renderView(root);
    }
  });
}

export async function render(ctx) {
  const root = getRoot(ctx);
  root.innerHTML = `<div class="probset-loading">${SPINNER || '<span class="spinner"></span>'}<span>Đang tải bài tập…</span></div>`;

  const onDocKeyDown = (e) => {
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      root.querySelector('[data-search]')?.focus();
    }
  };
  window.addEventListener('keydown', onDocKeyDown);

  try {
    const payload = await api('/api/problems');
    state.all = Array.isArray(payload?.problems) ? payload.problems : [];
    renderView(root);
  } catch (error) {
    root.innerHTML = `<div class="probset-error"><strong>Không thể tải kho bài tập.</strong><span>${esc(error?.message || 'Vui lòng thử lại sau.')}</span><button data-retry>Thử lại</button></div>`;
    root.querySelector('[data-retry]')?.addEventListener('click', () => render(ctx));
  }

  return () => {
    window.removeEventListener('keydown', onDocKeyDown);
  };
}
