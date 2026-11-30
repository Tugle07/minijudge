const escHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ADMIN_NAV_GROUPS = [
  {
    id: 'system',
    label: 'Hệ thống',
    items: [
      { key: 'dash', label: 'Tổng quan Server & Judge', href: '#/dash', matchKeys: ['dash'] },
      { key: 'users', label: 'Người dùng & Vai trò', href: '#/users', matchKeys: ['users'] },
      { key: 'settings', label: 'Cài đặt hệ thống', href: '#/settings', matchKeys: ['settings'] },
    ],
  },
  {
    id: 'catalog',
    label: 'Học liệu chuẩn',
    items: [
      { key: 'courses', label: 'Khóa học mẫu', href: '#/courses', matchKeys: ['courses'] },
      { key: 'sets', label: 'Khối bài chuẩn', href: '#/sets', matchKeys: ['sets'] },
      { key: 'probs', label: 'Thư viện đề', href: '#/probs', matchKeys: ['probs'] },
      { key: 'contests', label: 'Kỳ thi trường', href: '#/contests', matchKeys: ['contests'] },
    ],
  },
  {
    id: 'monitor',
    label: 'Giám sát (Chỉ đọc)',
    items: [
      { key: 'classes', label: 'Lớp học toàn hệ thống', href: '#/classes', matchKeys: ['classes'] },
      { key: 'subs', label: 'Nhật ký bài nộp', href: '#/subs', matchKeys: ['subs'] },
    ],
  },
];

const TEACHER_NAV_GROUPS = [
  {
    id: 'teaching',
    label: '',
    items: [
      { key: 'dash', label: '📊 Tổng quan Giảng dạy', href: '#/dash', matchKeys: ['dash'] },
      { key: 'classes', label: '🏫 Lớp học của tôi', href: '#/classes', matchKeys: ['classes'] },
      { key: 'materials', label: '📚 Học liệu & Khóa bài tập', href: '#/materials', matchKeys: ['materials', 'courses', 'sets', 'probs'] },
      { key: 'contests', label: '🏆 Kiểm tra & Contest', href: '#/contests', matchKeys: ['contests'] },
      { key: 'subs', label: '📝 Kho Bài nộp SV', href: '#/subs', matchKeys: ['subs'] },
    ],
  },
];

function cloneGroups(groups) {
  return groups.map((g) => ({
    ...g,
    items: g.items.map((it) => ({ ...it, matchKeys: [...(it.matchKeys || [it.key])] })),
  }));
}

function parseHash(hash = '') {
  const raw = String(hash || '').trim();
  const withoutHash = raw.startsWith('#') ? raw.slice(1) : raw;
  const qIdx = withoutHash.indexOf('?');
  const pathPart = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const queryString = qIdx >= 0 ? withoutHash.slice(qIdx + 1) : '';
  const segments = pathPart
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });
  return {
    requestedRoute: segments[0] || '',
    params: segments.slice(1),
    query: new URLSearchParams(queryString),
    queryString,
  };
}

/**
 * Pure workspace resolver for `/admin.html` (`Admin Console` · `Teacher Studio` · `TA Helpdesk`).
 */
export function resolveWorkspace(user, hash = '', opts = {}) {
  const isMobile = Boolean(opts?.isMobile);
  const role = user?.role || '';
  const mode = role === 'admin' ? 'admin' : role === 'teacher' ? 'teacher' : 'ta';

  const { requestedRoute, params, query } = parseHash(hash);

  if (mode === 'admin') {
    const navGroups = cloneGroups(ADMIN_NAV_GROUPS);
    const navItems = navGroups.flatMap((g) => g.items);
    const allowedRoutes = ['dash', 'users', 'settings', 'courses', 'sets', 'probs', 'contests', 'classes', 'subs'];
    const mobileAllowedRoutes = ['dash', 'classes', 'subs', 'contests', 'users', 'settings'];
    const defaultRoute = '#/dash';

    let routeKey = 'dash';
    let redirectHash = null;

    if (!requestedRoute) {
      routeKey = 'dash';
    } else if (requestedRoute === 'materials') {
      const tab = query.get('tab');
      const target = tab === 'sets' || tab === 'probs' ? tab : 'courses';
      routeKey = target;
      redirectHash = `#/${target}`;
    } else if (allowedRoutes.includes(requestedRoute)) {
      routeKey = requestedRoute;
    } else {
      routeKey = 'dash';
      redirectHash = defaultRoute;
    }

    return {
      mode,
      roleLabel: '⚙ Quản trị hệ thống',
      crumbRoot: 'Quản trị hệ thống',
      defaultRoute,
      allowedRoutes,
      navGroups,
      navItems,
      mobileAllowedRoutes,
      routeKey,
      activeNavKey: routeKey,
      params,
      query,
      redirectHash,
      mobileBlocked: Boolean(isMobile && !mobileAllowedRoutes.includes(routeKey)),
    };
  }

  if (mode === 'teacher') {
    const navGroups = cloneGroups(TEACHER_NAV_GROUPS);
    const navItems = navGroups.flatMap((g) => g.items);
    const allowedRoutes = ['dash', 'classes', 'materials', 'contests', 'subs', 'probs'];
    const mobileAllowedRoutes = ['dash', 'classes', 'contests', 'subs'];
    const defaultRoute = '#/dash';

    let routeKey = 'dash';
    let redirectHash = null;

    if (!requestedRoute) {
      routeKey = 'dash';
    } else if (requestedRoute === 'courses' || requestedRoute === 'sets') {
      routeKey = 'materials';
      redirectHash = `#/materials?tab=${requestedRoute}`;
    } else if (requestedRoute === 'probs') {
      if (params.length === 0) {
        routeKey = 'materials';
        redirectHash = '#/materials?tab=probs';
      } else {
        routeKey = 'probs';
      }
    } else if (allowedRoutes.includes(requestedRoute)) {
      routeKey = requestedRoute;
    } else {
      routeKey = 'dash';
      redirectHash = defaultRoute;
    }

    const activeNavItem = navItems.find((it) => it.matchKeys.includes(routeKey)) || navItems[0];

    return {
      mode,
      roleLabel: '🎓 Không gian Giảng dạy',
      crumbRoot: 'Không gian Giảng dạy',
      defaultRoute,
      allowedRoutes,
      navGroups,
      navItems,
      mobileAllowedRoutes,
      routeKey,
      activeNavKey: activeNavItem ? activeNavItem.key : routeKey,
      params,
      query,
      redirectHash,
      mobileBlocked: Boolean(isMobile && !mobileAllowedRoutes.includes(routeKey)),
    };
  }

  // TA Helpdesk mode (`student` with `taClasses > 0`)
  const allowedRoutes = ['classes'];
  const mobileAllowedRoutes = ['classes'];
  const defaultRoute = '#/classes';

  let routeKey = 'classes';
  let redirectHash = null;

  if (!requestedRoute) {
    routeKey = 'classes';
  } else if (requestedRoute === 'classes') {
    routeKey = 'classes';
  } else {
    routeKey = 'classes';
    redirectHash = defaultRoute;
  }

  return {
    mode: 'ta',
    roleLabel: '🤝 Không gian Trợ giảng',
    crumbRoot: 'Không gian Trợ giảng',
    defaultRoute,
    allowedRoutes,
    navGroups: [],
    navItems: [],
    mobileAllowedRoutes,
    routeKey,
    activeNavKey: 'classes',
    params,
    query,
    redirectHash,
    mobileBlocked: Boolean(isMobile && !mobileAllowedRoutes.includes(routeKey)),
  };
}

/**
 * Pure DOM-free sidebar navigation HTML builder for `admin` and `teacher`.
 * Returns `''` for `ta` (topbar-only workspace).
 */
export function navMarkupForWorkspace(ws, { activeRoute, judgeDown = false } = {}) {
  if (!ws || ws.mode === 'ta' || !Array.isArray(ws.navGroups) || !ws.navGroups.length) {
    return '';
  }
  const current = activeRoute || ws.routeKey || '';
  return ws.navGroups
    .map((group) => {
      const heading = group.label ? `<div class="side-group-label">${escHtml(group.label)}</div>` : '';
      const links = (group.items || [])
        .map((item) => {
          const matchList = Array.isArray(item.matchKeys) ? item.matchKeys : [item.key];
          const isOn = item.key === current || matchList.includes(current);
          const badge = item.key === 'dash' && judgeDown ? '<span class="badge">!</span>' : '';
          return `<a class="side-nav ${isOn ? 'on' : ''}" href="${escHtml(item.href)}" ${isOn ? 'aria-current="page"' : ''}>${escHtml(item.label)}${badge}</a>`;
        })
        .join('');
      const body = group.label ? `<div class="side-group-items">${links}</div>` : links;
      return `<div class="side-group" data-nav-group="${escHtml(group.id || '')}">${heading}${body}</div>`;
    })
    .join('');
}

/**
 * Pure DOM-free mobile navigation pills HTML builder for `< 900px` header.
 */
export function mobileNavMarkupForWorkspace(ws, { activeRoute } = {}) {
  if (!ws || ws.mode === 'ta') return '';
  const current = activeRoute || ws.routeKey || '';
  if (ws.mode === 'teacher') {
    const mobileLinks = [
      { key: 'dash', label: '🏠 Việc cần làm', href: '#/dash' },
      { key: 'classes', label: '🏫 Lớp của tôi', href: '#/classes' },
      { key: 'contests', label: '🏆 Thi & Giám sát', href: '#/contests' },
      { key: 'subs', label: '📝 Bài nộp SV', href: '#/subs' },
    ];
    return `<nav class="admin-mobile-nav" aria-label="Điều hướng nhanh">${mobileLinks
      .map(
        (it) =>
          `<a class="mobile-nav-pill ${it.key === current ? 'on' : ''}" href="${it.href}" ${it.key === current ? 'aria-current="page"' : ''}>${escHtml(it.label)}</a>`,
      )
      .join('')}</nav>`;
  }
  const items = (ws.navItems || []).filter((it) => (ws.mobileAllowedRoutes || []).includes(it.key));
  return `<nav class="admin-mobile-nav" aria-label="Điều hướng nhanh">${items
    .map(
      (it) =>
        `<a class="mobile-nav-pill ${it.key === current ? 'on' : ''}" href="${escHtml(it.href)}" ${it.key === current ? 'aria-current="page"' : ''}>${escHtml(it.label)}</a>`,
    )
    .join('')}</nav>`;
}
