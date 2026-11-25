import { api } from './api.js?v=548eb69b';
import { clearDrafts, setDraftOwner } from './drafts.js?v=9506c3cf';
import { avatarColor, currentTheme, esc, go, initials, renderAvatar, themeButton, themeIcon, themeTooltip, themeText, toast } from './ui.js?v=b772bd8a';
import * as authView from './views/auth.js?v=68aaa9dc';
import * as contestView from './views/contest.js?v=16475514';
import * as contestsView from './views/contests.js?v=4ab60ec4';
import * as homeView from './views/home.js?v=63179cd1';
import * as problemsView from './views/problems.js?v=c3bdda44';
import * as problemView from './views/problem.js?v=efcec65b';
import * as profileView from './views/profile.js?v=c92f8b6f';
import * as courseView from './views/course.js?v=8adb7a51';
import * as setView from './views/set.js?v=4a219c8b';
import * as classView from './views/class.js?v=b7414866';
import * as playgroundView from './views/playground.js?v=8000c9ff';
import { mountNotificationBell } from './notifications.js?v=4ed91eed';

try { sessionStorage.removeItem('mj_dismiss_gclass_prompt'); } catch {}

const topbar = document.getElementById('topbar');
const view = document.getElementById('view');

const ROUTES = {
  login: { view: authView, nav: null, title: 'Đăng nhập' },
  register: { view: authView, nav: null, title: 'Đăng ký' },
  home: { view: homeView, nav: 'home', title: 'Khóa học' },
  courses: { view: homeView, nav: 'home', title: 'Khóa học' },
  problems: { view: problemsView, nav: 'problems', title: 'Bài tập' },
  contests: { view: contestsView, nav: 'contests', title: 'Cuộc thi' },
  contest: { view: contestView, nav: null, title: 'Phòng thi' },
  course: { view: courseView, nav: 'home', title: 'Khóa học' },
  set: { view: setView, nav: 'home', title: 'Khối bài' },
  problem: { view: problemView, nav: 'problems', title: 'Đề bài' },
  profile: { view: profileView, nav: 'profile', title: 'Hồ sơ' },
  class: { view: classView, nav: 'classes', title: 'Lớp học' },
  classes: { view: profileView, nav: 'classes', title: 'Lớp học của tôi' },
  playground: { view: playgroundView, nav: 'playground', title: 'Code Online' },
};
// Thanh nav trên cùng có 4 khu nội dung: Khóa học, Bài tập, Cuộc thi, Code Online.
// "Lớp học" và "Hồ sơ" vào qua menu avatar (cùng mở profileView).
const NAV = [
  ['home', 'Khóa học'],
  ['problems', 'Bài tập'],
  ['contests', 'Cuộc thi'],
  ['playground', 'Code Online'],
];

/* Thanh điều hướng dưới đáy cho điện thoại: đồng bộ các mục điều hướng chính. */
const TAB_ICONS = {
  home: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14z"/>',
  classes: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 2.7 3 6 3s6-1 6-3v-5"/>',
  problems: '<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m13.5 5-3 14"/>',
  contests: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4"/><path d="M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4"/><path d="M8 20h8"/>',
  playground: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5"/>',
};
const TABS = NAV;
const tabIcon = (k) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TAB_ICONS[k]}</svg>`;

const app = { user: null, cleanup: null };

function toggleTheme(forceDark) {
  const next = typeof forceDark === 'boolean'
    ? (forceDark ? 'dark' : 'light')
    : (currentTheme() === 'dark' ? 'light' : 'dark');
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('mj-theme-v2', next);
  } catch {}
  document.querySelectorAll('.theme-switch-input[data-act="theme"]').forEach((input) => {
    input.checked = next === 'dark';
    const parent = input.closest('.theme-switch');
    if (parent) {
      parent.title = next === 'dark' ? 'Chế độ nền tối (Gạt để chuyển sang sáng)' : 'Chế độ nền sáng (Gạt để chuyển sang tối)';
    }
  });
  document.querySelectorAll('button[data-act="theme"]').forEach((b) => {
    b.innerHTML = themeIcon(next);
    b.title = themeTooltip(next);
  });
}

document.addEventListener('change', (e) => {
  const switchInput = e.target.closest('.theme-switch-input[data-act="theme"]');
  if (switchInput) toggleTheme(switchInput.checked);
});

let currentNav = 'home';
let notifCtl = null;
let mountedTopbarKey = '';

function destroyNotifBell() {
  notifCtl?.destroy();
  notifCtl = null;
  mountedTopbarKey = '';
}

function handleNotifChanged() {
  const [hashPath] = location.hash.split('?');
  const [, page = 'home'] = hashPath.split('/');
  if (page === 'profile' || page === 'classes') {
    router({ skipNotifRefresh: true });
  }
}

window.updateUserAvatar = (avatar) => {
  if (app.user) {
    app.user.avatar = avatar;
    if (!topbar.hidden) renderTopbar(currentNav);
  }
};

window.updateUserFullName = (fullName) => {
  if (app.user) {
    app.user.fullName = fullName;
    if (!topbar.hidden) renderTopbar(currentNav);
  }
};

function renderTopbar(active) {
  currentNav = active;
  const name = app.user.username;
  const rawFullName = app.user?.fullName || '';
  const cleanFullName = rawFullName.replace(new RegExp(`\\s*\\(${name}\\)`, 'i'), '').trim() || name;
  const isTA = app.user.role === 'student' && Number(app.user.taClasses) > 0;
  const userKey = `${name}|${app.user.role}|${Number(app.user.taClasses || 0)}|${app.user?.avatar || ''}|${cleanFullName}`;

  if (notifCtl && mountedTopbarKey === userKey && topbar.querySelector('[data-notif-host]')) {
    topbar.querySelectorAll('.topnav button').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.go === `#/${active}`);
    });
    topbar.querySelectorAll('.tabbar button').forEach((btn) => {
      const on = btn.dataset.go === `#/${active}`;
      btn.classList.toggle('on', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    topbar.hidden = false;
    return;
  }

  destroyNotifBell();

  const roleText =
    app.user.role === 'admin'
      ? 'Quản trị viên'
      : app.user.role === 'teacher'
        ? 'Giảng viên'
        : isTA
          ? 'Sinh viên · Trợ giảng'
          : 'Sinh viên';
  const rolePortalBtn =
    app.user.role === 'admin'
      ? '<button type="button" class="role-pill is-admin" data-act="admin" title="Mở Cổng Quản trị hệ thống">⚙ Quản trị hệ thống</button>'
      : app.user.role === 'teacher'
        ? '<button type="button" class="role-pill is-teacher" data-act="admin" title="Mở Không gian Giảng dạy">🎓 Không gian Giảng dạy</button>'
        : isTA
          ? `<button type="button" class="role-pill is-ta" data-act="admin" title="Quản lý lớp trợ giảng">🤝 Trợ giảng (${Number(app.user.taClasses)})</button>`
          : '';

  topbar.innerHTML = `
    <div class="topbar-inner">
      <button class="brand" data-go="#/home"><span class="logo-mark" aria-hidden="true"></span><span class="logo-text">MiniJudge</span></button>
      <nav class="topnav wide-only">${NAV.map(([k, label]) => `<button class="${k === active ? 'on' : ''}" data-go="#/${k}">${label}</button>`).join('')}</nav>
      <div class="user-menu">
        ${rolePortalBtn}
        <div class="notif-host" data-notif-host></div>
        ${themeButton()}
        <button class="avatar-btn" aria-haspopup="menu" aria-expanded="false" data-act="menu" title="${esc(cleanFullName)} (@${esc(name)})">
          ${renderAvatar(name, app.user?.avatar, 26, cleanFullName)}
          <span class="wide-only nav-username">${esc(cleanFullName)}</span>
        </button>
        <div class="menu" role="menu" hidden>
          <div style="padding:10px 12px 10px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:3px;margin-bottom:4px;">
            <div style="font-size:14px;font-weight:700;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(cleanFullName)}</div>
            <div class="faint" style="font-size:12px;display:flex;align-items:center;gap:6px">
              <span style="font-weight:600;color:var(--ac)">${roleText}</span>
              <span>·</span>
              <span class="mono">@${esc(name)}</span>
            </div>
          </div>
          <div class="narrow-only">${NAV.map(([k, label]) => `<button role="menuitem" style="width:100%" data-go="#/${k}">${label}</button>`).join('')}<hr /></div>
          ${(app.user.role === 'admin' || app.user.role === 'teacher') ? '<button role="menuitem" data-act="admin">Quản trị</button>' : ''}
          ${app.user.role === 'student' ? '<button role="menuitem" data-act="classes">Lớp học của tôi</button>' : ''}
          ${isTA ? '<button role="menuitem" data-act="admin">Lớp tôi trợ giảng</button>' : ''}
          <button role="menuitem" data-act="profile">Hồ sơ</button>
          <button role="menuitem" class="danger" data-act="logout">Đăng xuất</button>
        </div>
      </div>
    </div>
    <nav class="tabbar" aria-label="Điều hướng chính">${TABS.map(([k, label]) => `<button class="${k === active ? 'on' : ''}" data-go="#/${k}"${k === active ? ' aria-current="page"' : ''}>${tabIcon(k)}<span>${label}</span></button>`).join('')}</nav>`;
  topbar.hidden = false;
  mountedTopbarKey = userKey;

  const notifHost = topbar.querySelector('[data-notif-host]');
  if (notifHost) {
    notifCtl = mountNotificationBell(notifHost, {
      initialUnread: Number(app.user?.unreadNotifications || 0),
      onChanged: handleNotifChanged,
      onUnreadChange: (count) => {
        if (app.user) app.user.unreadNotifications = count;
      },
    });
  }
}

document.addEventListener('click', async (e) => {
  const menu = topbar.querySelector('.menu');
  const menuBtn = topbar.querySelector('.avatar-btn[data-act="menu"]');
  const closeMenu = () => {
    if (menu) menu.hidden = true;
    menuBtn?.setAttribute('aria-expanded', 'false');
  };
  const target = e.target.closest('[data-go],[data-act]');
  if (menu && !menu.hidden && !e.target.closest('.avatar-btn, .menu')) closeMenu();
  if (!target) return;
  if (target.dataset.go) {
    closeMenu();
    notifCtl?.close?.();
    return go(target.dataset.go);
  }
  const act = target.dataset.act;
  if (act === 'theme' && target.tagName !== 'INPUT' && !target.classList.contains('theme-switch')) toggleTheme();
  if (act === 'menu' && menu) {
    notifCtl?.close?.();
    menu.hidden = !menu.hidden;
    target.setAttribute('aria-expanded', String(!menu.hidden));
  }
  if (act === 'admin') location.href = app.user?.role === 'admin' ? '/admin.html' : '/admin.html#/classes';
  if (act === 'classes') {
    closeMenu();
    go('#/classes');
  }
  if (act === 'profile') {
    closeMenu();
    go('#/profile');
  }
  if (act === 'logout') {
    destroyNotifBell();
    topbar.innerHTML = '';
    topbar.hidden = true;
    await api('/api/logout', { method: 'POST' });
    clearDrafts(app.user?.username);
    setDraftOwner('');
    app.user = null;
    gclassPromptChecked = false;
    sessionStorage.removeItem('mj_dismiss_gclass_prompt');
    go('#/login');
  }
});

function onLoggedIn(userOrName, role = 'student', avatar = '', fullName = '') {
  gclassPromptChecked = false;
  sessionStorage.removeItem('mj_dismiss_gclass_prompt');
  let mustChangePw = false;
  if (userOrName && typeof userOrName === 'object') {
    mustChangePw = Boolean(userOrName.mustChangePw);
    app.user = {
      username: userOrName.username,
      role: userOrName.role || 'student',
      avatar: userOrName.avatar || '',
      fullName: userOrName.fullName || '',
      mustChangePw,
      taClasses: Number(userOrName.taClasses || 0),
      unreadNotifications: Number(userOrName.unreadNotifications || 0),
    };
  } else {
    app.user = {
      username: userOrName,
      role,
      avatar,
      fullName,
      taClasses: 0,
      unreadNotifications: 0,
    };
  }
  setDraftOwner(app.user.username);
  const nextHash = sessionStorage.getItem('mj_login_next');
  sessionStorage.removeItem('mj_login_next');
  if (mustChangePw) {
    toast('⚠️ Bạn đang dùng mật khẩu mặc định. Vui lòng đổi mật khẩu mới để bảo mật tài khoản.');
    go('#/profile');
  } else if (nextHash && nextHash.startsWith('#/playground')) {
    go(nextHash);
  } else {
    go('#/home');
  }
}

async function router(opts = {}) {
  const [hashPath, hashSearch = ''] = location.hash.split('?');
  const [, page = 'home', arg, extra] = hashPath.split('/');
  const query = new URLSearchParams(hashSearch);
  const route = ROUTES[page] || ROUTES.home;
  if (!app.user && route.view !== authView && page !== 'playground') return go('#/login');
  if (app.user && route.view === authView) return go('#/home');
  if (app.user?.mustChangePw && page !== 'profile' && route.view !== authView) {
    toast('⚠️ Bạn cần đổi mật khẩu mặc định trước khi tiếp tục.');
    return go('#/profile');
  }

  app.cleanup?.();
  app.cleanup = null;
  document.body.classList.remove('editor-open');
  window.scrollTo(0, 0);
  if (route.nav && page !== 'playground') {
    renderTopbar(route.nav);
    if (!opts.skipNotifRefresh && notifCtl) {
      notifCtl.close?.();
      notifCtl.refresh({ silent: true });
    }
  } else {
    topbar.hidden = true;
    if (!app.user) {
      destroyNotifBell();
      topbar.innerHTML = '';
    }
  }
  /* Trang làm bài và Code Online có bố cục toàn màn hình riêng nên không hiện thanh điều hướng đáy. */
  document.body.classList.toggle('has-tabbar', Boolean(route.nav) && page !== 'problem' && page !== 'playground');
  document.title = `${page === 'problem' && arg ? decodeURIComponent(arg) : route.title} · MiniJudge`;

  try {
    const ctx = { view, page, user: app.user, arg: arg && decodeURIComponent(arg), extra, query, onLoggedIn };
    app.cleanup = (await route.view.render(ctx)) || null;
    if (page !== 'contest' && page !== 'playground' && page !== 'login' && page !== 'register') {
      setTimeout(checkStudentClassroomPrompt, 500);
    }
  } catch (err) {
    if (err.status === 401) {
      destroyNotifBell();
      topbar.innerHTML = '';
      topbar.hidden = true;
      app.user = null;
      setDraftOwner('');
      return go('#/login');
    }
    /* Đang trong giờ thi: mọi trang luyện tập chuyển về phòng thi. */
    if (err.status === 423 && err.data?.contestId) return go(`#/contest/${err.data.contestId}`);
    view.innerHTML = `<main class="page" style="max-width:720px"><div class="empty-box"><b>Có lỗi xảy ra</b><span class="muted">${esc(err.message)}</span><button class="btn" data-go="#/home">Về trang chủ</button></div></main>`;
  }
}

window.addEventListener('hashchange', () => router());
api('/api/me')
  .then(({ user }) => {
    app.user = user;
    setDraftOwner(user?.username);
  })
  .catch(() => {})
  .finally(() => router());

let gclassPromptChecked = false;
/* "Để sau" ở hộp mời liên kết Classroom được nhớ 1 ngày; trước đây F5 là hộp hiện lại. */
const GCLASS_SNOOZE_MS = 24 * 60 * 60 * 1000;
const gclassSnoozeKey = () => `mj_gclass_snooze_${app.user?.username || ''}`;
async function checkStudentClassroomPrompt() {
  if (gclassPromptChecked) return;
  if (!app.user || app.user.role !== 'student') return;
  try {
    if (Number(localStorage.getItem(gclassSnoozeKey())) > Date.now()) return;
  } catch {}

  try {
    const status = await api('/api/classroom/status');
    if (!status || status.connected || !status.requiresGoogle) return;

    // Chỉ chặn khi đang ở trang đăng nhập, đăng ký hoặc phòng thi
    if (location.hash.startsWith('#/login') || location.hash.startsWith('#/register') || location.hash.startsWith('#/contest')) return;
    gclassPromptChecked = true;

    if (document.querySelector('.pf-dialog-classroom-prompt')) return;

    const dlg = document.createElement('dialog');
    dlg.className = 'pf-dialog pf-dialog-classroom-prompt';
    dlg.style.cssText = 'max-width:440px;width:calc(100vw - 32px);padding:24px;border-radius:var(--r-xl);border:1px solid var(--line);background:var(--bg2);box-shadow:0 24px 48px rgba(0,0,0,0.5);margin:auto;color:var(--fg);position:relative;outline:none;';
    dlg.innerHTML = `
      <button type="button" data-prompt-dismiss title="Đóng" tabindex="-1" style="position:absolute;top:16px;right:16px;width:30px;height:30px;border-radius:8px;border:none;background:transparent;color:var(--fg3);cursor:pointer;font-size:16px;display:grid;place-items:center;outline:none;transition:all .15s">✕</button>

      <div style="display:flex;flex-direction:column;gap:18px">
        <!-- Top: Centered Brand Logos -->
        <div style="display:flex;align-items:center;justify-content:center;gap:14px;margin-top:6px">
          <!-- MiniJudge Logo -->
          <div style="width:46px;height:46px;border-radius:12px;background:var(--bg3);border:1px solid var(--line2);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,0.15)">
            <span class="logo-mark" aria-hidden="true"></span>
          </div>
          <!-- Arrow -->
          <div style="display:flex;align-items:center;gap:3px;color:var(--fg3)">
            <span style="display:inline-block;width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.5"></span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--accent)"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </div>
          <!-- Official Google Classroom Logo -->
          <div style="width:46px;height:46px;border-radius:12px;background:var(--bg3);border:1px solid var(--line2);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,0.15)">
            <svg width="32" height="32" viewBox="0 0 48 48">
              <path fill="#1e8e3e" d="M42 6H6C3.79 6 2 7.79 2 10v28c0 2.21 1.79 4 4 4h36c2.21 0 4-1.79 4-4V10c0-2.21-1.79-4-4-4z"/>
              <path fill="#fbc02d" d="M41 9H7c-1.1 0-2 .9-2 2v26c0 1.1.9 2 2 2h34c1.1 0 2-.9 2-2V11c0-1.1-.9-2-2-2z"/>
              <path fill="#137333" d="M39 12H9c-.55 0-1 .45-1 1v22c0 .55.45 1 1 1h30c.55 0 1-.45 1-1V13c0-.55-.45-1-1-1z"/>
              <circle cx="24" cy="21" r="3.5" fill="#fff"/>
              <path fill="#fff" d="M17 31c0-2.8 2.8-4.5 7-4.5s7 1.7 7 4.5v1H17v-1z"/>
              <circle cx="16" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M11 31c.4-1.8 2-3 4.5-3 1.2 0 2.2.3 3 .8-.5.7-.8 1.4-.8 2.2H11z"/>
              <circle cx="32" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M37 31h-6.7c0-.8-.3-1.5-.8-2.2.8-.5 1.8-.8 3-.8 2.5 0 4.1 1.2 4.5 3z"/>
            </svg>
          </div>
        </div>

        <!-- Heading & Description (Centered) -->
        <div style="text-align:center">
          <h3 style="margin:0 0 8px 0;font-size:18px;font-weight:700;color:var(--fg);letter-spacing:-0.2px">Tự động nộp bài Google Classroom</h3>
          <p class="faint" style="margin:0 auto;max-width:360px;font-size:13.5px;line-height:1.55">
            Liên kết tài khoản Google để hệ thống tự động đồng bộ kết quả học tập và bài thực hành của bạn.
          </p>
        </div>

        <!-- Action buttons (Centered) -->
        <div style="display:flex;align-items:center;justify-content:center;flex-wrap:wrap-reverse;gap:10px;margin-top:4px">
          <button type="button" class="btn-ghost" data-prompt-dismiss style="height:38px;padding:0 18px;white-space:nowrap;font-size:13.5px;font-weight:500;border-radius:var(--r-sm);border:1px solid var(--line2);background:transparent;color:var(--fg2);cursor:pointer;outline:none;transition:all .15s">
            Để sau
          </button>
          <button type="button" class="btn-primary" data-prompt-connect style="height:38px;padding:0 18px;white-space:nowrap;font-size:13.5px;font-weight:600;border-radius:var(--r-sm);background:#1a73e8;border:1px solid #1a73e8;color:#fff;cursor:pointer;display:inline-flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(26,115,232,0.35);outline:none;transition:all .15s">
            <svg width="15" height="15" viewBox="0 0 24 24"><path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#fff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>
            <span>Kết nối Google Classroom</span>
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(dlg);
    dlg.showModal();

    // Focus connect button so close button doesn't get focus outline
    dlg.querySelector('[data-prompt-connect]')?.focus();

    const dismiss = () => {
      try {
        localStorage.setItem(gclassSnoozeKey(), String(Date.now() + GCLASS_SNOOZE_MS));
      } catch {}
      dlg.close();
      dlg.remove();
    };

    dlg.querySelectorAll('[data-prompt-dismiss]').forEach(btn => btn.addEventListener('click', dismiss));

    dlg.querySelector('[data-prompt-connect]')?.addEventListener('click', async () => {
      try {
        const { url } = await api('/api/classroom/auth-url');
        location.href = url;
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });

    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      dismiss();
    });

    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dismiss();
    });
  } catch {}
}
