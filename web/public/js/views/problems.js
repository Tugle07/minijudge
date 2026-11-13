import { api } from '../api.js?v=31';
import { diffMeter, esc, SPINNER } from '../ui.js?v=31';

export async function render(ctx) {
  ctx.view.innerHTML = `
    <main class="page probset-page" style="max-width:1160px;padding-top:28px;gap:20px">
      <div style="display:flex;justify-content:center;padding:60px 0">${SPINNER}</div>
    </main>`;

  let data;
  try {
    data = await api('/api/problems');
  } catch (err) {
    ctx.view.innerHTML = `
      <main class="page probset-page" style="max-width:1160px;padding-top:28px">
        <div class="empty-box"><b>Không thể tải danh sách bài tập</b><span class="muted">${esc(err.message)}</span><button class="btn" data-go="#/home">Về trang chủ</button></div>
      </main>`;
    return;
  }

  const allProblems = data.problems || [];
  const totalCount = allProblems.length;
  const myAcCount = allProblems.filter((p) => p.my === 'ac').length;
  const myTriedCount = allProblems.filter((p) => p.my === 'tried').length;
  const acPct = totalCount ? Math.round((myAcCount / totalCount) * 100) : 0;

  // Extract all unique courses
  const allCourses = [...new Set(allProblems.flatMap((p) => p.courses || []))].filter(Boolean).sort();

  // Extract all unique tags
  const tagCounts = new Map();
  allProblems.forEach((p) => {
    (p.tags || []).forEach((t) => {
      const clean = t.trim();
      if (clean) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    });
  });
  // Top tags sorted by popularity
  const popularTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([t]) => t);

  const state = {
    q: '',
    course: 'all',
    difficulty: 'all',
    status: 'all',
    tag: 'all',
    hideSolved: false,
    sortBy: 'id',
    sortDir: 'asc', // 'asc' | 'desc'
    page: 1,
    pageSize: 30,
  };

  function getFilteredProblems() {
    let list = allProblems.slice();

    // Query search (by id, title, or tags)
    if (state.q.trim()) {
      const q = state.q.trim().toLowerCase();
      list = list.filter((p) => {
        const idMatch = p.id.toLowerCase().includes(q);
        const titleMatch = p.title.toLowerCase().includes(q);
        const tagsMatch = (p.tags || []).some((t) => t.toLowerCase().includes(q));
        const courseMatch = (p.courses || []).some((c) => c.toLowerCase().includes(q));
        return idMatch || titleMatch || tagsMatch || courseMatch;
      });
    }

    // Course filter
    if (state.course !== 'all') {
      list = list.filter((p) => (p.courses || []).includes(state.course));
    }

    // Difficulty filter
    if (state.difficulty !== 'all') {
      list = list.filter((p) => p.difficulty === state.difficulty);
    }

    // Status filter
    if (state.status === 'ac') {
      list = list.filter((p) => p.my === 'ac');
    } else if (state.status === 'tried') {
      list = list.filter((p) => p.my === 'tried');
    } else if (state.status === 'todo') {
      list = list.filter((p) => !p.my);
    }

    // Hide solved
    if (state.hideSolved) {
      list = list.filter((p) => p.my !== 'ac');
    }

    // Tag filter
    if (state.tag !== 'all') {
      list = list.filter((p) => (p.tags || []).includes(state.tag));
    }

    // Sorting
    list.sort((a, b) => {
      let cmp = 0;
      if (state.sortBy === 'id') {
        cmp = a.id.localeCompare(b.id, undefined, { numeric: true });
      } else if (state.sortBy === 'title') {
        cmp = a.title.localeCompare(b.title, 'vi');
      } else if (state.sortBy === 'difficulty') {
        const diffRank = { 'Dễ': 1, 'Trung bình': 2, 'Khó': 3 };
        cmp = (diffRank[a.difficulty] || 2) - (diffRank[b.difficulty] || 2);
      } else if (state.sortBy === 'solved') {
        cmp = (a.solved || 0) - (b.solved || 0);
      } else if (state.sortBy === 'status') {
        const statusRank = { ac: 1, tried: 2, '': 3 };
        cmp = (statusRank[a.my] || 3) - (statusRank[b.my] || 3);
      }
      return state.sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }

  function renderView() {
    const filtered = getFilteredProblems();
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    const startIdx = (state.page - 1) * state.pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + state.pageSize);

    const sortIndicator = (col) => {
      if (state.sortBy !== col) return '<span style="opacity:0.25;margin-left:4px">↕</span>';
      return state.sortDir === 'asc' ? '<span style="color:var(--accent);margin-left:4px">↑</span>' : '<span style="color:var(--accent);margin-left:4px">↓</span>';
    };

    ctx.view.innerHTML = `
      <main class="page probset-page" style="max-width:1160px;padding-top:28px;gap:24px">
        <!-- Header & Stats Banner -->
        <div class="probset-hero">
          <div class="probset-hero-text">
            <h1 class="page-title" style="margin:0;display:flex;align-items:center;gap:12px">
              <span>Kho bài tập</span>
              <span class="pill mono" style="font-size:13px;padding:3px 10px;border-radius:12px;background:var(--accent-soft);color:var(--accent-text);font-weight:700">${totalCount} bài</span>
            </h1>
            <p class="muted" style="margin:4px 0 0 0;font-size:14.5px">Hệ thống tổng hợp bài tập thực hành lập trình theo chuẩn Codeforces. Tìm kiếm, giải bài và nâng cao tư duy thuật toán.</p>
          </div>
          <div class="probset-stats-row">
            <div class="prob-stat-card">
              <span class="muted" style="font-size:12px;text-transform:uppercase;font-weight:600;letter-spacing:0.04em">Đã AC</span>
              <b style="font-size:22px;color:var(--ac);font-weight:750;line-height:1.1">${myAcCount} <span style="font-size:12px;color:var(--fg2);font-weight:500">/ ${totalCount}</span></b>
            </div>
            <div class="prob-stat-card">
              <span class="muted" style="font-size:12px;text-transform:uppercase;font-weight:600;letter-spacing:0.04em">Đang thử</span>
              <b style="font-size:22px;color:var(--wa);font-weight:750;line-height:1.1">${myTriedCount} <span style="font-size:12px;color:var(--fg2);font-weight:500">bài</span></b>
            </div>
            <div class="prob-stat-card">
              <span class="muted" style="font-size:12px;text-transform:uppercase;font-weight:600;letter-spacing:0.04em">Hoàn thành</span>
              <b style="font-size:22px;color:var(--fg);font-weight:750;line-height:1.1">${acPct}%</b>
            </div>
          </div>
        </div>

        <!-- Filter Controls Bar -->
        <div class="probset-filter-card">
          <div class="probset-filter-top">
            <!-- Search input -->
            <div class="probset-search-wrap">
              <span class="search-icon" aria-hidden="true">🔍</span>
              <input type="text" class="input probset-search-input" id="probSearch" placeholder="Tìm theo mã bài (#), tên bài, hoặc chủ đề..." value="${esc(state.q)}" />
              ${state.q ? '<button class="clear-search-btn" id="clearSearch" title="Xóa tìm kiếm">✕</button>' : ''}
            </div>

            <!-- Course select -->
            <select class="input probset-select" id="courseSelect" aria-label="Lọc theo khóa học">
              <option value="all" ${state.course === 'all' ? 'selected' : ''}>📚 Tất cả khóa học</option>
              ${allCourses.map((c) => `<option value="${esc(c)}" ${state.course === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>

            <!-- Difficulty select -->
            <select class="input probset-select" id="diffSelect" aria-label="Lọc theo độ khó">
              <option value="all" ${state.difficulty === 'all' ? 'selected' : ''}>🎯 Mọi độ khó</option>
              <option value="Dễ" ${state.difficulty === 'Dễ' ? 'selected' : ''}>Dễ</option>
              <option value="Trung bình" ${state.difficulty === 'Trung bình' ? 'selected' : ''}>Trung bình</option>
              <option value="Khó" ${state.difficulty === 'Khó' ? 'selected' : ''}>Khó</option>
            </select>

            <!-- Status select -->
            <select class="input probset-select" id="statusSelect" aria-label="Lọc theo trạng thái bài">
              <option value="all" ${state.status === 'all' ? 'selected' : ''}>🏷️ Mọi trạng thái</option>
              <option value="ac" ${state.status === 'ac' ? 'selected' : ''}>✓ Đã AC</option>
              <option value="tried" ${state.status === 'tried' ? 'selected' : ''}>✗ Đã thử, chưa AC</option>
              <option value="todo" ${state.status === 'todo' ? 'selected' : ''}>— Chưa làm</option>
            </select>

            <!-- Hide solved checkbox -->
            <label class="probset-check-label" title="Ẩn các bài bạn đã giải thành công">
              <input type="checkbox" id="hideSolvedCheck" ${state.hideSolved ? 'checked' : ''} />
              <span>Ẩn bài đã AC</span>
            </label>
          </div>

          <!-- Popular tag chips -->
          <div class="probset-tags-scroll">
            <span class="muted" style="font-size:12px;font-weight:600;text-transform:uppercase;margin-right:4px">Chủ đề:</span>
            <button class="prob-tag-chip ${state.tag === 'all' ? 'on' : ''}" data-tag="all">Tất cả</button>
            ${popularTags
              .map(
                (t) =>
                  `<button class="prob-tag-chip ${state.tag === t ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)} <small style="opacity:0.75;font-size:10.5px">(${tagCounts.get(t)})</small></button>`
              )
              .join('')}
          </div>
        </div>

        <!-- Table View (Codeforces Problemset Style) -->
        <div class="probset-table-card">
          <div class="probset-table-header">
            <span style="font-size:13.5px;color:var(--fg2)">
              Hiển thị <b>${totalFiltered === 0 ? 0 : startIdx + 1} - ${Math.min(startIdx + state.pageSize, totalFiltered)}</b> trong tổng số <b>${totalFiltered}</b> bài tập ${totalFiltered !== totalCount ? `(lọc từ ${totalCount} bài)` : ''}
            </span>
            <div style="display:flex;align-items:center;gap:8px">
              <label style="font-size:13px;color:var(--fg2)">Số bài/trang:</label>
              <select class="input" id="pageSizeSelect" style="height:28px;padding:0 6px;font-size:12.5px;border-radius:var(--r-sm)">
                <option value="20" ${state.pageSize === 20 ? 'selected' : ''}>20</option>
                <option value="30" ${state.pageSize === 30 ? 'selected' : ''}>30</option>
                <option value="50" ${state.pageSize === 50 ? 'selected' : ''}>50</option>
                <option value="100" ${state.pageSize === 100 ? 'selected' : ''}>100</option>
              </select>
            </div>
          </div>

          <div class="table probset-table" role="table">
            <div class="trow thead probset-cols" role="row">
              <span class="th-sort" data-sort="id">Mã ${sortIndicator('id')}</span>
              <span class="th-sort" data-sort="title">Tên bài tập ${sortIndicator('title')}</span>
              <span class="th-sort" data-sort="difficulty">Độ khó ${sortIndicator('difficulty')}</span>
              <span class="th-sort right wide-only" data-sort="solved">Đã giải ${sortIndicator('solved')}</span>
              <span class="center th-sort" data-sort="status">Trạng thái ${sortIndicator('status')}</span>
              <span class="right">Thao tác</span>
            </div>

            ${
              pageItems.length === 0
                ? `<div class="empty" style="padding:48px 24px;text-align:center">
                    <p style="font-size:16px;font-weight:600;margin:0 0 8px 0">Không tìm thấy bài tập phù hợp</p>
                    <p class="muted" style="font-size:13.5px;margin:0 0 16px 0">Hãy thử đổi từ khóa tìm kiếm hoặc bỏ bớt các bộ lọc chủ đề/độ khó.</p>
                    <button class="btn" id="resetFiltersBtn">Xóa tất cả bộ lọc</button>
                  </div>`
                : pageItems
                    .map((p) => {
                      const probUrl = `#/problem/${encodeURIComponent(p.id)}${p.setId ? `?set=${encodeURIComponent(p.setId)}` : ''}`;
                      const isAc = p.my === 'ac';
                      const isTried = p.my === 'tried';
                      const statusBadge = isAc
                        ? `<span class="pill pill-ac" title="Đã giải chính xác (AC)"><i style="font-style:normal;font-weight:700">✓</i> AC</span>`
                        : isTried
                        ? `<span class="pill pill-wa" title="Đã nộp nhưng chưa đạt điểm tối đa">✗ Chưa AC</span>`
                        : `<span class="pill pill-todo" style="opacity:0.55">—</span>`;

                      const primaryCourse = p.courses && p.courses[0];
                      const tagBadges = (p.tags || [])
                        .slice(0, 3)
                        .map((t) => `<span class="prob-chip tag" data-chip-tag="${esc(t)}">${esc(t)}</span>`)
                        .join('');

                      return `
                        <div class="trow probset-cols ${isAc ? 'row-ac' : isTried ? 'row-tried' : ''}" role="row">
                          <!-- Problem ID -->
                          <div class="col-code">
                            <a href="${probUrl}" class="mono prob-code-link" title="Xem đề bài ${esc(p.id)}">${esc(p.id)}</a>
                          </div>

                          <!-- Problem Name & Tags -->
                          <div class="col-name" style="min-width:0">
                            <a href="${probUrl}" class="prob-title-link ellipsis" title="${esc(p.title)}">${esc(p.title)}</a>
                            <div class="prob-meta-chips">
                              ${primaryCourse ? `<span class="prob-chip course" title="Khóa học: ${esc(primaryCourse)}">${esc(primaryCourse)}</span>` : ''}
                              ${tagBadges}
                              ${(p.tags || []).length > 3 ? `<span class="prob-chip more" title="${esc(p.tags.slice(3).join(', '))}">+${p.tags.length - 3}</span>` : ''}
                            </div>
                          </div>

                          <!-- Difficulty -->
                          <div class="col-diff">
                            ${diffMeter(p.difficulty)}
                          </div>

                          <!-- Solved Count & AC Rate -->
                          <div class="col-solved right wide-only">
                            <div class="ac-rate" title="${p.solved} sinh viên đã giải AC · Tỉ lệ ${p.acRate}%">
                              <span class="bar"><span style="width:${p.acRate}%"></span></span>
                              <span class="mono" style="font-weight:600">${p.solved}</span>
                            </div>
                          </div>

                          <!-- My Status -->
                          <div class="col-status center">
                            ${statusBadge}
                          </div>

                          <!-- Action -->
                          <div class="col-action right">
                            <a href="${probUrl}" class="btn-ghost prob-solve-btn" title="Vào làm bài ${esc(p.id)}">Làm bài →</a>
                          </div>
                        </div>`;
                    })
                    .join('')
            }
          </div>

          <!-- Pagination Bar -->
          ${
            totalPages > 1
              ? `
            <div class="probset-pagination">
              <button class="page-btn" data-page="1" ${state.page === 1 ? 'disabled' : ''} title="Trang đầu">« Đầu</button>
              <button class="page-btn" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} title="Trang trước">‹ Trước</button>
              
              <div class="page-nums">
                ${generatePageNumbers(state.page, totalPages)
                  .map((num) =>
                    num === '...'
                      ? `<span class="page-ellipsis">…</span>`
                      : `<button class="page-num ${num === state.page ? 'on' : ''}" data-page="${num}">${num}</button>`
                  )
                  .join('')}
              </div>

              <button class="page-btn" data-page="${state.page + 1}" ${state.page === totalPages ? 'disabled' : ''} title="Trang sau">Sau ›</button>
              <button class="page-btn" data-page="${totalPages}" ${state.page === totalPages ? 'disabled' : ''} title="Trang cuối">Cuối »</button>
            </div>`
              : ''
          }
        </div>
      </main>`;

    bindEvents();
  }

  function generatePageNumbers(current, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = [];
    pages.push(1);
    if (current > 3) pages.push('...');
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (current < total - 2) pages.push('...');
    pages.push(total);
    return pages;
  }

  function bindEvents() {
    const searchInput = document.getElementById('probSearch');
    if (searchInput) {
      let debounceTimer = null;
      searchInput.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          state.q = e.target.value;
          state.page = 1;
          renderView();
          const nextInput = document.getElementById('probSearch');
          if (nextInput) {
            nextInput.focus();
            nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
          }
        }, 220);
      });
    }

    const clearSearch = document.getElementById('clearSearch');
    if (clearSearch) {
      clearSearch.addEventListener('click', () => {
        state.q = '';
        state.page = 1;
        renderView();
      });
    }

    const courseSelect = document.getElementById('courseSelect');
    if (courseSelect) {
      courseSelect.addEventListener('change', (e) => {
        state.course = e.target.value;
        state.page = 1;
        renderView();
      });
    }

    const diffSelect = document.getElementById('diffSelect');
    if (diffSelect) {
      diffSelect.addEventListener('change', (e) => {
        state.difficulty = e.target.value;
        state.page = 1;
        renderView();
      });
    }

    const statusSelect = document.getElementById('statusSelect');
    if (statusSelect) {
      statusSelect.addEventListener('change', (e) => {
        state.status = e.target.value;
        state.page = 1;
        renderView();
      });
    }

    const hideSolvedCheck = document.getElementById('hideSolvedCheck');
    if (hideSolvedCheck) {
      hideSolvedCheck.addEventListener('change', (e) => {
        state.hideSolved = e.target.checked;
        state.page = 1;
        renderView();
      });
    }

    const pageSizeSelect = document.getElementById('pageSizeSelect');
    if (pageSizeSelect) {
      pageSizeSelect.addEventListener('change', (e) => {
        state.pageSize = Number(e.target.value) || 30;
        state.page = 1;
        renderView();
      });
    }

    const resetFiltersBtn = document.getElementById('resetFiltersBtn');
    if (resetFiltersBtn) {
      resetFiltersBtn.addEventListener('click', () => {
        state.q = '';
        state.course = 'all';
        state.difficulty = 'all';
        state.status = 'all';
        state.tag = 'all';
        state.hideSolved = false;
        state.page = 1;
        renderView();
      });
    }

    ctx.view.querySelectorAll('.prob-tag-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tag = btn.dataset.tag;
        state.page = 1;
        renderView();
      });
    });

    ctx.view.querySelectorAll('[data-chip-tag]').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.tag = chip.dataset.chipTag;
        state.page = 1;
        renderView();
      });
    });

    ctx.view.querySelectorAll('.th-sort').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (state.sortBy === col) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortBy = col;
          state.sortDir = col === 'solved' ? 'desc' : 'asc';
        }
        renderView();
      });
    });

    ctx.view.querySelectorAll('.page-btn, .page-num').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = Number(btn.dataset.page);
        if (p && p !== state.page) {
          state.page = p;
          renderView();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });
  }

  renderView();
}
