import { api } from '../api.js?v=548eb69b';
import { esc, go, SPINNER, toast } from '../ui.js?v=b772bd8a';

const PAGE_SIZES = [30, 50, 100];
const DIFFICULTIES = ['Dễ', 'Trung bình', 'Khó'];
const SCOPES = ['all', 'enrolled', 'library', 'friends'];
const SCOPE_LABELS = {
  all: 'Tất cả',
  enrolled: 'Lớp & Khóa học của tôi',
  library: 'Thư viện đề 🏛️',
  friends: 'Bạn bè đã giải',
};
const STATUS_OPTIONS = ['ac', 'tried', 'idle'];
const STATUS_LABELS = {
  '': 'Mọi trạng thái',
  ac: 'Đã AC',
  tried: 'Đang thử',
  idle: 'Chưa làm',
};
const SORT_KEYS = ['id', 'title', 'difficulty', 'solved', 'acRate'];

export const CANONICAL_TOPICS = [
  { id: 'co-ban', label: 'Cơ bản & Toán tử', keywords: ['toán tử', 'cơ bản', 'nhập xuất', 'biểu thức', 'số học', 'format', 'kiểu dữ liệu', 'in ra'] },
  { id: 're-nhanh', label: 'Rẽ nhánh (If-Else)', keywords: ['if', 'if-else', 'rẽ nhánh', 'switch-case'] },
  { id: 'vong-lap', label: 'Vòng lặp (For / While)', keywords: ['for', 'while', 'vòng lặp'] },
  { id: 'mang-1d', label: 'Mảng 1 chiều', keywords: ['mảng 1 chiều', 'mảng 1d', 'array'] },
  { id: 'mang-2d', label: 'Mảng 2 chiều (Ma trận)', keywords: ['mảng 2d', 'ma trận', 'xoắn ốc'] },
  { id: 'chuoi', label: 'Chuỗi ký tự (String)', keywords: ['chuỗi', 'string', 'xâu', 'ascii', 'palindrome'] },
  { id: 'ham-de-quy', label: 'Hàm & Đệ quy', keywords: ['hàm', 'đệ quy', 'recursion'] },
  { id: 'con-tro', label: 'Con trỏ & Cấp phát động', keywords: ['con trỏ', 'pointer', 'malloc', 'bộ nhớ'] },
  { id: 'struct', label: 'Cấu trúc (Struct)', keywords: ['struct', 'cấu trúc', 'hồ sơ', 'quản lý'] },
  { id: 'sap-xep-tim-kiem', label: 'Sắp xếp & Tìm kiếm', keywords: ['sắp xếp', 'tìm kiếm', 'binary search', 'qsort', 'hai con trỏ', 'nhị phân'] },
  { id: 'nang-cao', label: 'Thuật toán nâng cao', keywords: ['stack', 'chia để trị', 'bignum', 'bit', 'số nguyên tố', 'ucln', 'fibonacci', 'thuật toán'] },
];
export const TOPIC_OPTIONS = CANONICAL_TOPICS.map((t) => ({ value: t.id, label: t.label }));

function defaultFilterState() {
  return {
    scope: 'all',
    query: '',
    course: '',
    difficulty: '',
    status: '',
    topic: '',
    tags: [],
    hideSolved: false,
    sort: { key: 'id', dir: 'asc' },
    page: 1,
    pageSize: 30,
  };
}

const state = {
  ownerUsername: '',
  all: [],
  baseFiltered: [],
  filtered: [],
  ...defaultFilterState(),
};

const norm = (value) => String(value ?? '').toLocaleLowerCase('vi');
const idCompare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function resetFilterState() {
  Object.assign(state, defaultFilterState());
}

function normalizeTagList(raw) {
  const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const t = String(item ?? '').trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function normalizeDifficulty(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s === '1' || s === '2' || s === '3') return DIFFICULTIES[Number(s) - 1] || '';
  return DIFFICULTIES.includes(s) ? s : '';
}

function normalizeSort(raw) {
  if (raw && typeof raw === 'object') {
    const key = SORT_KEYS.includes(raw.key) ? raw.key : 'id';
    const dir = raw.dir === 'desc' ? 'desc' : 'asc';
    return { key, dir };
  }
  const s = String(raw ?? '').trim();
  if (!s) return { key: 'id', dir: 'asc' };
  const [rawKey, rawDir] = s.split(':');
  if (!SORT_KEYS.includes(rawKey)) return { key: 'id', dir: 'asc' };
  return { key: rawKey, dir: rawDir === 'desc' ? 'desc' : 'asc' };
}

/**
 * Parses problemset hash/query parameters into a normalized filter state without touching DOM globals.
 */
export function parseProblemFilters(hashOrQuery = '') {
  const defaults = defaultFilterState();
  let qs = '';
  if (typeof URLSearchParams !== 'undefined' && hashOrQuery instanceof URLSearchParams) {
    qs = hashOrQuery.toString();
  } else {
    const raw = String(hashOrQuery ?? '');
    const qIdx = raw.indexOf('?');
    if (qIdx >= 0) qs = raw.slice(qIdx + 1);
    else if (!raw.startsWith('#')) qs = raw;
  }
  const params = new URLSearchParams(qs);

  const rawScope = (params.get('scope') || '').trim();
  const scope = SCOPES.includes(rawScope) ? rawScope : defaults.scope;
  const query = params.get('q') ?? params.get('query') ?? '';
  const course = (params.get('course') || '').trim();
  const difficulty = normalizeDifficulty(params.get('diff') ?? params.get('difficulty') ?? '');

  const rawStatus = (params.get('status') || '').trim();
  const mappedStatus = rawStatus === 'unsolved' ? 'idle' : rawStatus;
  const status = STATUS_OPTIONS.includes(mappedStatus) ? mappedStatus : '';

  const rawTopic = (params.get('topic') || '').trim();
  const topic = CANONICAL_TOPICS.some((t) => t.id === rawTopic) ? rawTopic : '';

  const rawTags = params.get('tags');
  const tags = rawTags !== null ? normalizeTagList(rawTags) : normalizeTagList(params.getAll('tag'));

  const hideRaw = (params.get('hide') || '').trim().toLowerCase();
  const hideSolved = hideRaw === '1' || hideRaw === 'true';

  const sort = normalizeSort(params.get('sort'));

  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : defaults.page;

  const rawPageSize = Number(params.get('pageSize') || params.get('size'));
  const pageSize = PAGE_SIZES.includes(rawPageSize) ? rawPageSize : defaults.pageSize;

  return { scope, query, course, difficulty, status, topic, tags, hideSolved, sort, page, pageSize };
}

/**
 * Serializes a problemset filter state back into a canonical `#/problems` hash URL.
 */
export function serializeProblemFilters(filterState = {}) {
  const parts = [];
  const scope = SCOPES.includes(filterState.scope) ? filterState.scope : 'all';
  if (scope !== 'all') parts.push(`scope=${encodeURIComponent(scope)}`);

  const query = String(filterState.query ?? '');
  if (query) parts.push(`q=${encodeURIComponent(query)}`);

  const topic = CANONICAL_TOPICS.some((t) => t.id === filterState.topic) ? filterState.topic : '';
  if (topic) parts.push(`topic=${encodeURIComponent(topic)}`);

  const course = String(filterState.course ?? '').trim();
  if (course) parts.push(`course=${encodeURIComponent(course)}`);

  const diff = normalizeDifficulty(filterState.difficulty);
  if (diff) parts.push(`diff=${DIFFICULTIES.indexOf(diff) + 1}`);

  const status = STATUS_OPTIONS.includes(filterState.status) ? filterState.status : '';
  if (status) parts.push(`status=${encodeURIComponent(status)}`);

  const tags = normalizeTagList(filterState.tags);
  if (tags.length) parts.push(`tags=${tags.map(encodeURIComponent).join(',')}`);

  if (filterState.hideSolved) parts.push('hide=1');

  const sort = normalizeSort(filterState.sort);
  if (sort.key !== 'id' || sort.dir !== 'asc') parts.push(`sort=${sort.key}:${sort.dir}`);

  const page = Number(filterState.page);
  if (Number.isInteger(page) && page > 1) parts.push(`page=${page}`);

  const pageSize = Number(filterState.pageSize);
  if (PAGE_SIZES.includes(pageSize) && pageSize !== 30) parts.push(`pageSize=${pageSize}`);

  return parts.length ? `#/problems?${parts.join('&')}` : '#/problems';
}

export function isEnrolledProblem(p) {
  if (!p) return false;
  return (
    Boolean(p.setId) ||
    (Array.isArray(p.setTitles) && p.setTitles.length > 0) ||
    (Array.isArray(p.courses) && p.courses.some((c) => c && c !== 'Thư viện đề'))
  );
}

function matchesScope(p, scope) {
  if (scope === 'enrolled') return isEnrolledProblem(p);
  if (scope === 'library') return Boolean(p?.isLibrary);
  if (scope === 'friends') return Boolean(p?.friendSolved);
  return true;
}

export function stripMarks(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function problemMatchesTopic(p, topicId) {
  if (!topicId) return true;
  const topic = CANONICAL_TOPICS.find((t) => t.id === topicId);
  if (!topic) return false;
  const pTags = (p?.tags || []).map(stripMarks);
  const kwList = topic.keywords.map(stripMarks);
  return kwList.some((kw) => pTags.some((t) => t.includes(kw)));
}

function matchesBaseFilters(p, f) {
  const q = norm(f.query);
  const haystack = q
    ? [
        p.id,
        p.title,
        ...(p.tags || []),
        ...(p.courses || []),
        ...(p.setTitles || []),
        p.isLibrary ? 'thư viện library' : '',
        p.friendSolved ? 'bạn bè friends' : '',
      ]
        .map(norm)
        .join(' ')
    : '';
  return (
    matchesScope(p, f.scope || 'all') &&
    (!f.topic || problemMatchesTopic(p, f.topic)) &&
    (!q || haystack.includes(q)) &&
    (!f.course || (p.courses || []).includes(f.course)) &&
    (!f.difficulty || p.difficulty === f.difficulty) &&
    (!f.status || (f.status === 'idle' ? !p.my : (p.my || '') === f.status)) &&
    (!f.hideSolved || p.my !== 'ac')
  );
}

export function sortProblems(items, sort = state.sort) {
  const { key, dir } = normalizeSort(sort);
  const sign = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    if (key === 'difficulty') {
      const ai = DIFFICULTIES.indexOf(a.difficulty);
      const bi = DIFFICULTIES.indexOf(b.difficulty);
      const av = ai === -1 ? 99 : ai;
      const bv = bi === -1 ? 99 : bi;
      if (av !== bv) return (av - bv) * sign;
      return idCompare(String(a.id), String(b.id));
    }
    if (key === 'solved' || key === 'acRate') {
      const diff = (Number(a[key] || 0) - Number(b[key] || 0)) * sign;
      if (diff !== 0) return diff;
      return idCompare(String(a.id), String(b.id));
    }
    if (key === 'id') {
      return idCompare(String(a.id), String(b.id)) * sign;
    }
    const cmp = norm(a[key]).localeCompare(norm(b[key]), 'vi') * sign;
    return cmp !== 0 ? cmp : idCompare(String(a.id), String(b.id));
  });
}

function splitFilteredProblems(allProblems = [], filterState = defaultFilterState()) {
  const tags = normalizeTagList(filterState.tags);
  const baseFiltered = allProblems.filter((p) => matchesBaseFilters(p, filterState));
  const matched = tags.length
    ? baseFiltered.filter((p) => tags.every((t) => (p.tags || []).includes(t)))
    : baseFiltered;
  return { baseFiltered, filtered: sortProblems(matched, filterState.sort) };
}

/**
 * Pure filter & sort pipeline (used by UI and unit tests).
 */
export function filterAndSortProblems(allProblems = [], filterState = defaultFilterState()) {
  return splitFilteredProblems(allProblems, filterState).filtered;
}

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

function syncUrl() {
  if (typeof window === 'undefined' || typeof history === 'undefined' || typeof location === 'undefined') return;
  if (!location.hash.startsWith('#/problems')) return;
  const nextHash = serializeProblemFilters(state);
  if (location.hash !== nextHash) {
    history.replaceState(null, '', nextHash);
  }
}

function applyFilters() {
  const { baseFiltered, filtered } = splitFilteredProblems(state.all, state);
  state.baseFiltered = baseFiltered;
  state.filtered = filtered;
  const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
  state.page = Math.min(state.page, maxPage);
}

function difficultyMarkup(difficulty) {
  const label = difficulty || '—';
  const level = DIFFICULTIES.indexOf(label) + 1;
  return `<span class="probset-difficulty probset-difficulty--${level}" title="${esc(label)}"><i></i><i></i><i></i><b>${esc(label)}</b></span>`;
}

function statusMarkup(status) {
  const symbol = status === 'ac' ? '✓' : status === 'tried' ? '✕' : '—';
  const label = status === 'ac' ? 'Đã AC' : status === 'tried' ? 'Đang thử' : 'Chưa làm';
  return `<span class="probset-status probset-status--${status || 'idle'}" title="${label}">${symbol}</span>`;
}

function selectMarkup(name, label, options, current, allLabel = 'Tất cả') {
  const opts = options.map((opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt));
  return `<label class="probset-select"><span class="sr-only">${esc(label)}</span><select data-filter="${esc(name)}" aria-label="${esc(label)}"><option value="">${esc(allLabel)}</option>${opts
    .map((o) => `<option value="${esc(o.value)}" ${o.value === current ? 'selected' : ''}>${esc(o.label)}</option>`)
    .join('')}</select></label>`;
}

function uniqueCourses() {
  const values = new Set();
  state.all.forEach((p) =>
    (Array.isArray(p.courses) ? p.courses : [p.courses])
      .filter((c) => c && c !== 'Thư viện đề')
      .forEach((c) => values.add(c))
  );
  return [...values].sort((a, b) => String(a).localeCompare(String(b), 'vi'));
}

function hasActiveFilters() {
  return Boolean(
    state.scope !== 'all' ||
      state.query.trim() ||
      state.course ||
      state.difficulty ||
      state.status ||
      state.topic ||
      state.tags.length ||
      state.hideSolved
  );
}

function renderScopeTier() {
  const counts = {
    all: state.all.length,
    enrolled: state.all.filter((p) => matchesScope(p, 'enrolled')).length,
    library: state.all.filter((p) => matchesScope(p, 'library')).length,
    friends: state.all.filter((p) => matchesScope(p, 'friends')).length,
  };
  return `<div class="probset-scopes" role="group" aria-label="Phạm vi bài tập">
    ${SCOPES.map(
      (key) => `<button type="button" class="probset-scope-btn ${state.scope === key ? 'is-active' : ''}" data-scope="${key}" aria-pressed="${state.scope === key}">
        <span>${esc(SCOPE_LABELS[key])}</span><span class="probset-pill-count">${counts[key]}</span>
      </button>`
    ).join('')}
  </div>`;
}

function renderActiveFiltersBar() {
  const chips = [];
  if (state.scope !== 'all') chips.push({ key: 'scope', label: `Phạm vi: ${SCOPE_LABELS[state.scope] || state.scope}` });
  if (state.query.trim()) chips.push({ key: 'query', label: `Tìm: "${state.query.trim()}"` });
  if (state.topic) {
    const matchedTopic = CANONICAL_TOPICS.find((t) => t.id === state.topic);
    if (matchedTopic) chips.push({ key: 'topic', label: `Chủ đề: ${matchedTopic.label}` });
  }
  if (state.course) chips.push({ key: 'course', label: `Khóa học: ${state.course}` });
  if (state.difficulty) chips.push({ key: 'difficulty', label: `Độ khó: ${state.difficulty}` });
  if (state.status) chips.push({ key: 'status', label: `Trạng thái: ${STATUS_LABELS[state.status] || state.status}` });
  if (state.hideSolved) chips.push({ key: 'hideSolved', label: 'Ẩn bài đã AC' });
  for (const tag of state.tags) {
    chips.push({ key: 'tag', value: tag, label: `Tag: ${tag}` });
  }
  if (!chips.length) return '';

  return `<div class="probset-active-bar" aria-label="Bộ lọc đang bật">
    <span class="probset-active-label">Đang lọc:</span>
    <div class="probset-active-chips">
      ${chips
        .map((c) =>
          c.key === 'tag'
            ? `<button type="button" class="probset-active-chip" data-clear-tag="${esc(c.value)}" title="Bỏ chủ đề ${esc(c.value)}"><span>${esc(c.label)}</span><span aria-hidden="true">×</span></button>`
            : `<button type="button" class="probset-active-chip" data-clear-filter="${esc(c.key)}" title="Bỏ lọc"><span>${esc(c.label)}</span><span aria-hidden="true">×</span></button>`
        )
        .join('')}
    </div>
    <button type="button" class="probset-reset-btn" data-reset-filters>Xóa bộ lọc</button>
  </div>`;
}

function renderFilters() {
  const courses = uniqueCourses();
  const statusOpts = STATUS_OPTIONS.map((v) => ({ value: v, label: STATUS_LABELS[v] }));
  const noResults = state.filtered.length === 0;

  return `<section class="probset-filters" aria-label="Bộ lọc bài tập">
    ${renderScopeTier()}
    <div class="probset-toolbar">
      <label class="probset-search"><span class="probset-search-icon" aria-hidden="true">⌕</span><input data-search type="search" value="${esc(state.query)}" placeholder="Tìm mã bài, tên bài, từ khóa…" autocomplete="off"><kbd>/</kbd></label>
      ${selectMarkup('topic', 'Chủ đề', TOPIC_OPTIONS, state.topic, 'Mọi chủ đề')}
      ${selectMarkup('difficulty', 'Độ khó', DIFFICULTIES, state.difficulty, 'Mọi độ khó')}
      ${selectMarkup('status', 'Trạng thái', statusOpts, state.status, 'Mọi trạng thái')}
      ${selectMarkup('course', 'Khóa học', courses, state.course, 'Tất cả khóa học')}
      <label class="probset-check ${state.hideSolved ? 'is-checked' : ''}"><input type="checkbox" data-hide ${state.hideSolved ? 'checked' : ''}><span>Ẩn bài đã AC</span></label>
      <button type="button" class="probset-random-btn" data-random ${noResults ? 'disabled title="Không có bài phù hợp để gợi ý"' : 'title="Chọn ngẫu nhiên 1 bài chưa AC trong danh sách đang lọc"'}>🎲 Gợi ý 1 bài</button>
    </div>
    ${renderActiveFiltersBar()}
  </section>`;
}

const IGNORED_DISPLAY_TAGS = new Set(['28tech', 'đề 8 bài', 'format', 'k67', 'dự phòng', 'chính thức']);

function renderTable() {
  const start = (state.page - 1) * state.pageSize;
  const rows = state.filtered.slice(start, start + state.pageSize);
  const arrow = (key) =>
    state.sort.key === key ? `<span class="probset-sort-arrow">${state.sort.dir === 'asc' ? '↑' : '↓'}</span>` : '';
  const showReset = hasActiveFilters();

  return `<div class="probset-table-wrap"><table class="probset-table"><thead><tr>
    <th class="probset-col-status">Trạng thái</th>
    <th><button type="button" data-sort="id">Mã bài ${arrow('id')}</button></th>
    <th><button type="button" data-sort="title">Tên bài ${arrow('title')}</button></th>
    <th><button type="button" data-sort="difficulty">Độ khó ${arrow('difficulty')}</button></th>
    <th><button type="button" data-sort="solved">Đã giải ${arrow('solved')}</button></th>
    <th><button type="button" data-sort="acRate">% AC ${arrow('acRate')}</button></th>
    <th class="probset-col-action"></th>
  </tr></thead><tbody>${
    rows.length
      ? rows
          .map((p) => {
            const href = `#/problem/${encodeURIComponent(p.id)}${p.setId ? `?set=${encodeURIComponent(p.setId)}` : ''}`;
            const friendBadge =
              p.friendSolved && Number(p.friendSolvedCount) > 0
                ? `<span class="probset-badge-friend" title="${Number(p.friendSolvedCount)} bạn bè đã AC bài này">🤝 ${Number(p.friendSolvedCount)} bạn đã giải</span>`
                : '';
            const topicChips = (p.tags || [])
              .filter((t) => !IGNORED_DISPLAY_TAGS.has(String(t).toLowerCase().trim()))
              .slice(0, 2)
              .map((t) => `<span class="probset-tag-chip">${esc(t)}</span>`)
              .join('');
            return `<tr>
    <td>${statusMarkup(p.my)}</td>
    <td><a class="probset-id" href="${href}">${esc(p.id)}</a></td>
    <td>
      <a class="probset-title" href="${href}">${esc(p.title)}</a>
      <div class="probset-tags">
        ${friendBadge}
        ${topicChips}
      </div>
    </td>
    <td>${difficultyMarkup(p.difficulty)}</td>
    <td><span class="probset-solved">👤 ${Number(p.solved || 0).toLocaleString('vi-VN')}</span></td>
    <td><span class="probset-acrate">${Number(p.acRate || 0)}%<span class="probset-acrate-suffix"> AC</span></span></td>
    <td><a class="probset-action" href="${href}">Làm bài <span aria-hidden="true">→</span></a></td>
  </tr>`;
          })
          .join('')
      : `<tr><td colspan="7" class="probset-empty">
          <div class="probset-empty-inner">
            <span>Không tìm thấy bài tập phù hợp.</span>
            ${showReset ? '<button type="button" class="probset-reset-btn" data-reset-filters>Xóa bộ lọc</button>' : ''}
          </div>
        </td></tr>`
  }</tbody></table></div>`;
}

export function buildPageItems(currentPage, totalPages) {
  const pages = Math.max(1, Number(totalPages) || 1);
  const page = Math.max(1, Math.min(pages, Number(currentPage) || 1));
  if (pages <= 7) {
    return Array.from({ length: pages }, (_, i) => i + 1);
  }
  const set = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 2) set.add(3);
  if (page >= pages - 1) set.add(pages - 2);
  const sorted = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const items = [];
  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    const prev = sorted[i - 1];
    if (prev !== undefined) {
      if (curr - prev === 2) items.push(prev + 1);
      else if (curr - prev > 2) items.push('...');
    }
    items.push(curr);
  }
  return items;
}

function renderPagination() {
  const total = state.filtered.length;
  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  const from = total ? (state.page - 1) * state.pageSize + 1 : 0;
  const to = Math.min(state.page * state.pageSize, total);
  const items = buildPageItems(state.page, pages);
  return `<footer class="probset-pagination"><span>Hiển thị <b>${from}–${to}</b> trong <b>${total}</b> bài</span><div class="probset-pages"><button type="button" data-page="prev" ${state.page === 1 ? 'disabled' : ''}>←</button>${items
    .map((item) =>
      item === '...'
        ? '<span class="probset-page-ellipsis" aria-hidden="true">…</span>'
        : `<button type="button" data-page="${item}" class="${item === state.page ? 'is-current' : ''}">${item}</button>`
    )
    .join('')}<button type="button" data-page="next" ${state.page === pages ? 'disabled' : ''}>→</button></div><label class="probset-page-size"><span>Dòng</span><select data-page-size>${PAGE_SIZES.map(
    (s) => `<option ${s === state.pageSize ? 'selected' : ''}>${s}</option>`
  ).join('')}</select></label></footer>`;
}

function renderView(root, { sync = true } = {}) {
  const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
  const isSearchActive = activeEl && activeEl.matches && activeEl.matches('[data-search]');
  const cursorStart = isSearchActive ? activeEl.selectionStart : null;
  const cursorEnd = isSearchActive ? activeEl.selectionEnd : null;

  applyFilters();
  if (sync) syncUrl();

  const totalCount = state.all.length;
  const ac = state.all.filter((p) => p.my === 'ac').length;
  const tried = state.all.filter((p) => p.my === 'tried').length;
  const completionPct = totalCount ? Math.round((ac / totalCount) * 100) : 0;

  root.innerHTML = `<main class="probset">
    <header class="probset-header">
      <div>
        <p class="probset-eyebrow">MINIJUDGE / PROBLEMSET</p>
        <h1>Kho bài tập <span>(${totalCount})</span></h1>
      </div>
      <div class="probset-stats">
        <span>Đã AC: <b>${ac}/${totalCount}</b></span>
        <span>Đang thử: <b>${tried}</b></span>
        <span>Hoàn thành: <b>${completionPct}%</b></span>
      </div>
    </header>
    ${renderFilters()}
    ${renderTable()}
    ${renderPagination()}
  </main>`;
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

function pickRandomProblem() {
  const unsolved = state.filtered.filter((p) => p.my !== 'ac');
  const pool = unsolved.length ? unsolved : state.filtered;
  if (!pool.length) {
    toast?.('Không có bài phù hợp với bộ lọc hiện tại.');
    return;
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const href = `#/problem/${encodeURIComponent(chosen.id)}${chosen.setId ? `?set=${encodeURIComponent(chosen.setId)}` : ''}`;
  go(href);
}

function bindEvents(root) {
  root.querySelectorAll('[data-scope]').forEach((el) =>
    el.addEventListener('click', () => {
      const nextScope = el.dataset.scope;
      if (!SCOPES.includes(nextScope) || state.scope === nextScope) return;
      state.scope = nextScope;
      state.page = 1;
      renderView(root);
    })
  );

  root.querySelector('[data-search]')?.addEventListener('input', (e) => {
    state.query = e.target.value;
    state.page = 1;
    renderView(root);
  });

  root.querySelector('[data-search]')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      state.query = '';
      state.page = 1;
      renderView(root);
    }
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

  root.querySelector('[data-random]')?.addEventListener('click', pickRandomProblem);

  root.querySelectorAll('[data-tag]').forEach((el) =>
    el.addEventListener('click', () => {
      const tag = el.dataset.tag;
      if (!tag) {
        state.tags = [];
      } else if (state.tags.includes(tag)) {
        state.tags = state.tags.filter((t) => t !== tag);
      } else {
        state.tags = [...state.tags, tag];
      }
      state.page = 1;
      renderView(root);
    })
  );

  root.querySelectorAll('[data-clear-filter]').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.clearFilter;
      if (key === 'scope') state.scope = 'all';
      else if (key === 'hideSolved') state.hideSolved = false;
      else if (key === 'query' || key === 'course' || key === 'difficulty' || key === 'status' || key === 'topic') state[key] = '';
      state.page = 1;
      renderView(root);
    })
  );

  root.querySelectorAll('[data-clear-tag]').forEach((el) =>
    el.addEventListener('click', () => {
      const tag = el.dataset.clearTag;
      state.tags = state.tags.filter((t) => t !== tag);
      state.page = 1;
      renderView(root);
    })
  );

  root.querySelectorAll('[data-reset-filters]').forEach((el) =>
    el.addEventListener('click', () => {
      const { sort, pageSize } = state;
      resetFilterState();
      state.sort = sort;
      state.pageSize = pageSize;
      renderView(root);
    })
  );

  root.querySelectorAll('[data-sort]').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.sort;
      if (!SORT_KEYS.includes(key)) return;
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
      const top = root.getBoundingClientRect().top + window.scrollY - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    })
  );

  root.querySelector('[data-page-size]')?.addEventListener('change', (e) => {
    const nextSize = Number(e.target.value);
    state.pageSize = PAGE_SIZES.includes(nextSize) ? nextSize : 30;
    state.page = 1;
    renderView(root);
  });
}

export function render(ctx) {
  const root = getRoot(ctx);
  let disposed = false;

  const nextOwner = String(ctx?.user?.username || '');
  if (state.ownerUsername !== nextOwner) {
    state.ownerUsername = nextOwner;
    resetFilterState();
  }

  const rawQuery =
    typeof URLSearchParams !== 'undefined' && ctx?.query instanceof URLSearchParams
      ? ctx.query.toString()
      : typeof location !== 'undefined'
        ? location.hash.split('?')[1] || ''
        : '';
  if (rawQuery) {
    Object.assign(state, parseProblemFilters(rawQuery));
  }

  const inEditable = () => {
    const el = document.activeElement;
    return el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable;
  };
  const moveCursor = (delta) => {
    const rows = [...root.querySelectorAll('.probset-table tbody tr')];
    if (!rows.length) return;
    state.cursor = Math.max(0, Math.min(rows.length - 1, (state.cursor ?? -1) + delta));
    rows.forEach((r, i) => r.classList.toggle('is-cursor', i === state.cursor));
    rows[state.cursor].scrollIntoView({ block: 'nearest' });
  };
  const onDocKeyDown = (e) => {
    if (disposed || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' && !inEditable()) {
      e.preventDefault();
      root.querySelector('[data-search]')?.focus();
      return;
    }
    if (inEditable()) return;
    if (e.key === 'j') { e.preventDefault(); moveCursor(1); return; }
    if (e.key === 'k') { e.preventDefault(); moveCursor(-1); return; }
    if (e.key === 'Enter') {
      const row = root.querySelectorAll('.probset-table tbody tr')[state.cursor];
      const link = row?.querySelector('.probset-action, .probset-title');
      if (link) { e.preventDefault(); go(link.getAttribute('href')); }
      return;
    }
    if (['1', '2', '3', '4'].includes(e.key)) {
      const sc = SCOPES[Number(e.key) - 1];
      if (sc) { e.preventDefault(); state.scope = sc; state.page = 1; state.cursor = -1; renderView(root); }
    }
  };

  async function loadProblems() {
    if (disposed) return;
    root.innerHTML = `<div class="probset-loading">${SPINNER || '<span class="spinner"></span>'}<span>Đang tải bài tập…</span></div>`;
    try {
      const payload = await api('/api/problems');
      if (disposed) return;
      state.all = Array.isArray(payload?.problems) ? payload.problems : [];
      renderView(root);
    } catch (error) {
      if (disposed) return;
      if (error?.status === 401) {
        go('#/login');
        return;
      }
      if (error?.status === 423 && error?.data?.contestId) {
        go(`#/contest/${error.data.contestId}`);
        return;
      }
      root.innerHTML = `<div class="probset-error"><strong>Không thể tải kho bài tập.</strong><span>${esc(error?.message || 'Vui lòng thử lại sau.')}</span><button type="button" data-retry>Thử lại</button></div>`;
      root.querySelector('[data-retry]')?.addEventListener('click', () => {
        if (!disposed) loadProblems();
      });
    }
  }

  if (!disposed) {
    window.addEventListener('keydown', onDocKeyDown);
    loadProblems();
  }

  return () => {
    disposed = true;
    window.removeEventListener('keydown', onDocKeyDown);
  };
}
