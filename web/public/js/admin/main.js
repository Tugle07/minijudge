import { api } from '../api.js';
import { avatarColor, currentTheme, esc, initials, renderAvatar } from '../ui.js';
import { SKELETON } from './kit.js';
import * as classesPage from './classes.js?v=303';
import * as contestsPage from './contests.js';
import * as coursesPage from './courses.js?v=39';
import * as dashPage from './dash.js';
import * as probsPage from './probs.js';
import * as setsPage from './sets.js';
import * as settingsPage from './settings.js?v=41';
import * as subsPage from './subs.js';
import * as usersPage from './users.js';

const ALL_PAGES = [
  ['dash', 'Tổng quan', dashPage],
  ['classes', 'Quản lý lớp', classesPage],
  ['courses', 'Khóa học', coursesPage],
  ['sets', 'Khối bài tập', setsPage],
  ['probs', 'Bài tập', probsPage],
  ['contests', 'Cuộc thi', contestsPage],
  ['subs', 'Bài nộp', subsPage],
  ['users', 'Người dùng', usersPage],
  ['settings', 'Cài đặt', settingsPage],
];

const root = document.getElementById('admin');
const state = { me: null, cleanup: null, judgeDown: false };
const isWide = () => window.matchMedia('(min-width: 900px)').matches;
function themeBtnContent() {
  const isDark = currentTheme() === 'dark';
  return isDark
    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg> <span data-theme-label>Sáng</span>`
    : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> <span data-theme-label>Tối</span>`;
}

/* Sinh viên trợ giảng chỉ thấy mục Quản lý lớp (và chỉ các lớp mình trợ giảng). */
const isTA = () => state.me?.role === 'student';

function getPages() {
  if (isTA()) return ALL_PAGES.filter(([k]) => k === 'classes');
  if (state.me?.role === 'teacher') {
    return ALL_PAGES.filter(([k]) => k !== 'users' && k !== 'settings');
  }
  return ALL_PAGES;
}

function shell(active) {
  const me = state.me.username;
  const isTeacher = state.me?.role === 'teacher';
  const roleLabel = isTA() ? 'Trợ giảng' : isTeacher ? 'Giảng viên' : 'Admin';
  const pages = getPages();
  const rawFullName = state.me?.fullName || '';
  const displayName = rawFullName
    ? rawFullName.replace(new RegExp(`\\s*\\(${me}\\)$`, 'i'), '').trim() || rawFullName
    : me;
  const handle = state.me?.email || `${me.toLowerCase()}@tuxstudy.site`;

  root.innerHTML = `
    <aside class="side" data-wide-only>
      <div class="side-brand"><span class="logo-mark" aria-hidden="true"></span><span style="font-weight:600;font-size:16px">MiniJudge</span></div>
      ${pages.map(
        ([k, label]) =>
          `<a class="side-nav ${k === active ? 'on' : ''}" href="#/${k}" ${k === active ? 'aria-current="page"' : ''}>${label}${
            k === 'dash' && state.judgeDown ? '<span class="badge">!</span>' : ''
          }</a>`,
      ).join('')}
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
          <a class="side-card-btn" href="/#/home" title="Trang học viên">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 20h8M12 17v3"/></svg>
            <span>Học viên</span>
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
        <div style="display:flex;align-items:center;gap:10px"><span class="logo-mark" aria-hidden="true"></span><b style="font-weight:600">MiniJudge</b>
          <a class="btn-ghost" href="/#/home" style="margin-left:auto;font-size:13px;text-decoration:none;display:inline-flex;align-items:center;gap:4px">Học viên</a>
          <button class="btn-ghost" data-theme-toggle style="display:inline-flex;align-items:center;gap:4px">${themeBtnContent()}</button>
          <button class="btn-ghost" data-act="logout" style="color:#f87171">Đăng xuất</button></div>
        <p class="faint" style="margin:0;font-size:13px">Trên điện thoại chỉ xem Tổng quan. Mở trên máy tính để quản lý khối, bài và sinh viên.</p>
      </header>
      <div data-alert></div>
      <main class="admin-main">
        <div class="admin-head"><div style="display:flex;flex-direction:column;gap:4px"><div class="crumb" data-crumb></div><h1 data-title></h1></div><div data-actions style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"></div></div>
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
  const pages = getPages();
  const defaultPage = state.me?.role === 'admin' ? 'dash' : 'classes';
  const [, rawPage, ...rest] = location.hash.split('?')[0].split('/');
  const page = rawPage || defaultPage;
  const found = pages.find(([k]) => k === page) || pages[0];
  const key = isWide() ? found[0] : (state.me?.role === 'admin' ? 'dash' : 'classes');
  shell(key);

  const setHead = ({ crumb = '', title = '', actions = '' } = {}) => {
    const crumbEl = root.querySelector('[data-crumb]');
    const titleEl = root.querySelector('[data-title]');
    const actionsEl = root.querySelector('[data-actions]');
    if (crumb && crumbEl) crumbEl.innerHTML = `${state.me?.role === 'admin' ? 'Quản trị' : 'Lớp học'} › ${crumb}`;
    if (title && titleEl) titleEl.textContent = title;
    if (actions !== undefined && actionsEl) actionsEl.innerHTML = actions;
  };

  const ctx = {
    page: root.querySelector('[data-page]'),
    me: state.me,
    params: rest.map(decodeURIComponent),
    setHead,
    setTitle: (title) => setHead({ title }),
    setCrumb: (crumb) => setHead({ crumb }),
    setActions: (actions) => setHead({ actions }),
    actions: () => root.querySelector('[data-actions]'),
    setJudgeDown,
  };

  try {
    const pageHandler = pages.find(([k]) => k === key)[2];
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
