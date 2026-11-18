import { api } from '../api.js';
import { currentTheme, esc, renderAvatar } from '../ui.js';
import { SKELETON } from './kit.js';
import { mobileNavMarkupForWorkspace, navMarkupForWorkspace, resolveWorkspace } from './workspaces.js';
import * as classesPage from './classes.js?v=304';
import * as contestsPage from './contests.js';
import * as coursesPage from './courses.js?v=39';
import * as dashPage from './dash.js';
import * as probsPage from './probs.js';
import * as setsPage from './sets.js';
import * as settingsPage from './settings.js?v=41';
import * as subsPage from './subs.js';
import * as usersPage from './users.js';

const root = document.getElementById('admin');
const state = { me: null, cleanup: null, judgeDown: false };
const isWide = () => window.matchMedia('(min-width: 900px)').matches;

function themeBtnContent() {
  const isDark = currentTheme() === 'dark';
  return isDark
    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg> <span data-theme-label>Sáng</span>`
    : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> <span data-theme-label>Tối</span>`;
}

const materialsFallbackPage = {
  async render(ctx) {
    const rawTab = ctx.query?.get('tab') || 'courses';
    const tab = rawTab === 'sets' || rawTab === 'probs' ? rawTab : 'courses';
    const tabs = [
      ['courses', '📘 Khóa học của tôi'],
      ['sets', '🗂️ Khối bài tập'],
      ['probs', '📝 Ngân hàng bài tập'],
    ];
    ctx.page.innerHTML = `
      <div class="seg" role="tablist" aria-label="Học liệu giảng dạy" style="align-self:flex-start">
        ${tabs
          .map(
            ([k, label]) =>
              `<button type="button" role="tab" class="${k === tab ? 'on' : ''}" data-mat-tab="${k}" aria-selected="${k === tab}">${label}</button>`,
          )
          .join('')}
      </div>
      <div data-materials-body style="display:flex;flex-direction:column;gap:22px">${SKELETON}</div>`;

    ctx.page.querySelector('[role="tablist"]')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mat-tab]');
      if (!btn) return;
      location.hash = `#/materials?tab=${encodeURIComponent(btn.dataset.matTab)}`;
    });

    const bodyEl = ctx.page.querySelector('[data-materials-body]');
    const delegate = tab === 'sets' ? setsPage : tab === 'probs' ? probsPage : coursesPage;
    const renderFn = delegate.render || delegate.mount;
    return (await renderFn({ ...ctx, page: bodyEl })) || null;
  },
};

const PAGE_HANDLERS = {
  dash: dashPage,
  classes: classesPage,
  materials: materialsFallbackPage,
  courses: coursesPage,
  sets: setsPage,
  probs: probsPage,
  contests: contestsPage,
  subs: subsPage,
  users: usersPage,
  settings: settingsPage,
};

function shell(ws) {
  const me = state.me.username;
  const rawFullName = state.me?.fullName || '';
  const displayName = rawFullName
    ? rawFullName.replace(new RegExp(`\\s*\\(${me}\\)$`, 'i'), '').trim() || rawFullName
    : me;
  const handle = state.me?.email || `${me.toLowerCase()}@tuxstudy.site`;

  root.classList.toggle('ta-shell', ws.mode === 'ta');
  root.dataset.workspace = ws.mode;

  if (ws.mode === 'ta') {
    const taCount = Number(state.me?.taClasses) || 1;
    root.innerHTML = `
      <div class="admin-body">
        <header class="ta-topbar">
          <div class="ta-topbar-left">
            <span class="logo-mark" aria-hidden="true"></span>
            <b class="ta-brand-title">MiniJudge</b>
            <span class="ws-badge ws-badge--ta" data-ws-badge>${esc(ws.roleLabel)}</span>
            <a class="ta-nav-pill ${ws.routeKey === 'classes' ? 'on' : ''}" href="#/classes">🏫 Lớp trợ giảng (${taCount})</a>
          </div>
          <div class="ta-topbar-right">
            <a class="btn-line ta-back-btn" href="/#/home" title="Quay về trang học tập">← Về trang học tập</a>
            <button class="btn-line ta-theme-btn" data-theme-toggle title="Đổi giao diện">${themeBtnContent()}</button>
            <div class="ta-user-chip" title="${esc(displayName)} (${esc(handle)})">
              ${renderAvatar(me, state.me?.avatar, 28, displayName)}
              <span class="ta-user-name">${esc(displayName)}</span>
            </div>
            <button class="btn-ghost ta-logout-btn" data-act="logout" title="Đăng xuất">Đăng xuất</button>
          </div>
        </header>
        <div data-alert></div>
        <main class="admin-main">
          <div class="admin-head">
            <div style="display:flex;flex-direction:column;gap:4px">
              <div class="crumb" data-crumb></div>
              <h1 data-title></h1>
            </div>
            <div data-actions style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"></div>
          </div>
          <div data-page style="display:flex;flex-direction:column;gap:22px">${SKELETON}</div>
        </main>
      </div>`;
    return;
  }

  const showTeacherHubSwitch = ws.mode === 'teacher' && (ws.routeKey === 'dash' || (ws.routeKey === 'classes' && ws.params.length === 0));

  root.innerHTML = `
    <aside class="side" data-wide-only>
      <div class="side-brand">
        <span class="logo-mark" aria-hidden="true"></span>
        <span style="font-weight:600;font-size:16px">MiniJudge</span>
      </div>
      <div class="ws-badge ws-badge--${esc(ws.mode)}" data-ws-badge>${esc(ws.roleLabel)}</div>
      <div class="side-nav-scroll">
        ${navMarkupForWorkspace(ws, { activeRoute: ws.routeKey, judgeDown: state.judgeDown })}
      </div>
      <div style="flex:1"></div>
      <div class="side-card">
        <div class="side-card-user side-user">
          ${renderAvatar(me, state.me?.avatar, 38, displayName)}
          <div class="side-card-meta">
            <span class="side-card-name" title="${esc(displayName)}">${esc(displayName)}</span>
            <span class="side-card-sub" title="${esc(handle)}">${esc(handle)}</span>
          </div>
        </div>
        <div class="side-card-actions">
          <a class="side-card-btn" href="/#/home" title="Quay về trang học tập">
            <span>← Về trang học tập</span>
          </a>
          <button class="side-card-btn" data-theme-toggle title="Đổi giao diện">
            ${themeBtnContent()}
          </button>
        </div>
        <div>
          <button class="side-card-logout" data-act="logout" title="Đăng xuất">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </aside>
    <div class="admin-body">
      <header class="admin-mobile-head" data-narrow-only>
        <div class="admin-mobile-top">
          <span class="logo-mark" aria-hidden="true"></span>
          <b style="font-weight:600">MiniJudge</b>
          <span class="ws-badge ws-badge--${esc(ws.mode)}">${esc(ws.roleLabel)}</span>
          <a class="btn-ghost" href="/#/home" style="margin-left:auto;font-size:13px;text-decoration:none;display:inline-flex;align-items:center;gap:4px">← Về trang học tập</a>
          <button class="btn-ghost" data-theme-toggle style="display:inline-flex;align-items:center;gap:4px">${themeBtnContent()}</button>
          <button class="btn-ghost" data-act="logout" style="color:var(--wa)">Đăng xuất</button>
        </div>
        ${mobileNavMarkupForWorkspace(ws, { activeRoute: ws.routeKey })}
      </header>
      <div data-alert></div>
      <main class="admin-main">
        ${
          showTeacherHubSwitch
            ? `<div class="teacher-hub-switch" role="navigation" aria-label="Chuyển nhanh Việc cần làm và Lớp học">
                <a class="hub-switch-pill ${ws.routeKey === 'dash' ? 'on' : ''}" href="#/dash">🏠 Việc cần làm hôm nay</a>
                <a class="hub-switch-pill ${ws.routeKey === 'classes' ? 'on' : ''}" href="#/classes">🏫 Danh sách Lớp của tôi</a>
              </div>`
            : ''
        }
        <div class="admin-head">
          <div style="display:flex;flex-direction:column;gap:4px">
            <div class="crumb" data-crumb></div>
            <h1 data-title></h1>
          </div>
          <div data-actions style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"></div>
        </div>
        <div data-page style="display:flex;flex-direction:column;gap:22px">${SKELETON}</div>
      </main>
    </div>`;

  root.querySelectorAll('[data-wide-only]').forEach((el) => (el.hidden = !isWide()));
  root.querySelectorAll('[data-narrow-only]').forEach((el) => (el.hidden = isWide()));
}

function setJudgeDown(down, queued = 0) {
  state.judgeDown = down;
  const el = root.querySelector('[data-alert]');
  if (el) {
    el.innerHTML = down
      ? `<div class="alert-bar" role="alert"><span class="dot">!</span><b style="font-weight:600">Judge mất kết nối — bài nộp đang xếp hàng</b><span class="muted" style="font-size:14px">${queued} bài đang chờ</span></div>`
      : '';
  }
}

async function route() {
  state.cleanup?.();
  state.cleanup = null;

  let ws = resolveWorkspace(state.me, location.hash, { isMobile: !isWide() });
  if (ws.redirectHash && location.hash !== ws.redirectHash) {
    history.replaceState(null, '', ws.redirectHash);
    ws = resolveWorkspace(state.me, ws.redirectHash, { isMobile: !isWide() });
  }

  shell(ws);

  const setHead = ({ crumb = '', title = '', actions = '' } = {}) => {
    const crumbEl = root.querySelector('[data-crumb]');
    const titleEl = root.querySelector('[data-title]');
    const actionsEl = root.querySelector('[data-actions]');
    if (crumb && crumbEl) crumbEl.innerHTML = `${esc(ws.crumbRoot)} › ${crumb}`;
    if (title && titleEl) titleEl.textContent = title;
    if (actions !== undefined && actionsEl) actionsEl.innerHTML = actions;
  };

  const ctx = {
    page: root.querySelector('[data-page]'),
    me: state.me,
    workspace: ws,
    params: ws.params,
    query: ws.query,
    setHead,
    setTitle: (title) => setHead({ title }),
    setCrumb: (crumb) => setHead({ crumb }),
    setActions: (actions) => setHead({ actions }),
    actions: () => root.querySelector('[data-actions]'),
    setJudgeDown,
  };

  if (ws.mobileBlocked) {
    setHead({ crumb: 'Thiết bị di động', title: 'Trình biên tập học liệu tối ưu cho máy tính', actions: '' });
    ctx.page.innerHTML = `
      <div class="panel pad" data-mobile-editor-notice>
        <b style="font-size:15.5px">Mở trên máy tính (≥ 900px) để soạn đề, bộ test hoặc cấu trúc khóa học</b>
        <p class="muted" style="margin:0;font-size:14px">
          Trên điện thoại và máy tính bảng, bạn vẫn có thể duyệt sinh viên vào lớp, xử lý Hàng đợi hỗ trợ, đặt lại mật khẩu sinh viên và giám sát kỳ thi trực tiếp.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">
          <a class="btn-dark" href="#/classes" style="display:inline-flex;align-items:center;text-decoration:none">🏫 Quản lý lớp & Duyệt SV</a>
          <a class="btn-line" href="#/dash" style="display:inline-flex;align-items:center;text-decoration:none">🏠 Việc cần làm</a>
          <a class="btn-line" href="#/contests" style="display:inline-flex;align-items:center;text-decoration:none">🏆 Giám sát kỳ thi</a>
        </div>
      </div>`;
    return;
  }

  try {
    const pageHandler = PAGE_HANDLERS[ws.routeKey] || dashPage;
    const renderFn = pageHandler.render || pageHandler.mount;
    state.cleanup = (await renderFn(ctx)) || null;
  } catch (err) {
    console.error('Error rendering page:', err);
    ctx.page.innerHTML = `<div class="panel pad"><b>Có lỗi xảy ra</b><span class="muted">${esc(err.message)}</span></div>`;
  }
}

document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-act="logout"]')) {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {}
    location.replace('/#/login');
    return;
  }
  if (!e.target.closest('[data-theme-toggle]')) return;
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('mj-theme-v2', next);
  } catch {}
  document.querySelectorAll('[data-theme-toggle]').forEach((el) => {
    el.innerHTML = themeBtnContent();
  });
});

/* Đóng mọi menu ⋯ khi bấm ra ngoài. */
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('.row-menu')) return;
  document.querySelectorAll('.row-menu .menu').forEach((m) => (m.hidden = true));
});

let lastWide = isWide();
window.addEventListener('resize', () => {
  if (isWide() !== lastWide) {
    lastWide = isWide();
    route();
  }
});
window.addEventListener('hashchange', route);

const { user } = await api('/api/me');
if (!user) location.replace('/#/login');
else if (user.role !== 'admin' && user.role !== 'teacher' && !(user.taClasses > 0)) location.replace('/#/home');
else {
  state.me = user;
  route();
}
