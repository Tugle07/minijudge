import { api } from '../api.js?v=548eb69b';
import { esc, go, renderAvatar, toast } from '../ui.js?v=50ff88ed';
import { confirmDialog, fmtAgo } from './kit.js?v=a88e3827';

export const ONLINE_WINDOW_MS = 15 * 60 * 1000;

export const USER_ROLE_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'online', label: 'Đang Online' },
  { key: 'admin', label: 'Quản trị' },
  { key: 'teacher', label: 'Giảng viên' },
  { key: 'ta', label: 'Trợ giảng đang gán' },
  { key: 'student', label: 'Sinh viên' },
];

export function isUserOnline(u, now = Date.now()) {
  if (!u || u.locked) return false;
  if (typeof u.online === 'boolean') return u.online;
  const ts = Number(u.last_seen || 0);
  return ts > 0 && now - ts <= ONLINE_WINDOW_MS;
}

const COLS = [
  { key: 'username', label: 'Tên đăng nhập', defaultDir: 'asc', align: 'left', minWidth: '220px' },
  { key: 'role', label: 'Vai trò', defaultDir: 'desc', align: 'center', width: '170px' },
  { key: 'solved', label: 'Đã giải', defaultDir: 'desc', align: 'center', width: '110px' },
  { key: 'last_seen', label: 'Hoạt động cuối', defaultDir: 'desc', align: 'center', width: '160px' },
  { key: 'locked', label: 'Trạng thái', defaultDir: 'desc', align: 'center', width: '140px' },
];

export function matchesUserRoleTab(u, roleTab = 'all') {
  if (!u) return false;
  if (!roleTab || roleTab === 'all') return true;
  if (roleTab === 'online') return isUserOnline(u);
  if (roleTab === 'ta') return Number(u.taClasses || 0) > 0;
  return u.role === roleTab;
}

export function filterUsersByRoleTab(users = [], roleTab = 'all', query = '') {
  const q = String(query || '').trim().toLowerCase();
  return (Array.isArray(users) ? users : []).filter((u) => {
    const matchQ = !q || String(u.username || '').toLowerCase().includes(q) || String(u.fullName || '').toLowerCase().includes(q);
    return matchQ && matchesUserRoleTab(u, roleTab);
  });
}

export function userRoleTabsMarkup(users = [], activeTab = 'all') {
  const list = Array.isArray(users) ? users : [];
  return `<div class="seg" role="tablist" aria-label="Phân nhóm vai trò người dùng" data-user-role-tabs style="flex-wrap:wrap">
    ${USER_ROLE_TABS.map((tab) => {
      const count = list.filter((u) => matchesUserRoleTab(u, tab.key)).length;
      const isOn = activeTab === tab.key;
      const dot = tab.key === 'online'
        ? `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${isOn ? 'currentColor' : 'var(--ac)'};margin-right:5px;vertical-align:middle"></span>`
        : '';
      return `<button type="button" role="tab" aria-selected="${isOn}" class="${isOn ? 'on' : ''}" data-role-tab="${esc(tab.key)}">${dot}${esc(tab.label)} <span class="mono" style="font-size:12px;opacity:${isOn ? '0.95' : '0.7'}">(${count})</span></button>`;
    }).join('')}
  </div>`;
}

export async function render(ctx) {
  ctx.setHead({ crumb: 'Hệ thống', title: 'Người dùng & Vai trò' });
  let users = await api('/api/admin/users');
  let q = '';
  let roleFilter = ctx.query?.get('role') || 'all';
  if (!USER_ROLE_TABS.some((t) => t.key === roleFilter)) roleFilter = 'all';
  let sortKey = 'username';
  let sortDir = 'asc';

  ctx.page.innerHTML = `
    <div class="ws-scope-bar" data-role-tabs-wrap>
      ${userRoleTabsMarkup(users, roleFilter)}
    </div>
    <div class="filters" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <input class="ctl" data-q placeholder="Tìm người dùng (MSSV, tên)" style="flex:1 1 220px;max-width:300px" />
      <select class="ctl" data-role-filter aria-label="Lọc theo vai trò" style="flex:0 0 auto">
        <option value="all">Tất cả vai trò</option>
        <option value="online">Đang Online</option>
        <option value="admin">Quản trị (Admin)</option>
        <option value="teacher">Giảng viên</option>
        <option value="ta">Trợ giảng đang gán</option>
        <option value="student">Sinh viên</option>
      </select>
      <select class="ctl" data-sort-select aria-label="Sắp xếp danh sách" style="flex:0 0 auto">
        <option value="username:asc">Tên đăng nhập (A → Z)</option>
        <option value="username:desc">Tên đăng nhập (Z → A)</option>
        <option value="solved:desc">Đã giải (Nhiều nhất ↓)</option>
        <option value="solved:asc">Đã giải (Ít nhất ↑)</option>
        <option value="last_seen:desc">Hoạt động cuối (Mới nhất ↓)</option>
        <option value="last_seen:asc">Hoạt động cuối (Cũ nhất ↑)</option>
        <option value="role:desc">Vai trò (Admin trước)</option>
        <option value="role:asc">Vai trò (Sinh viên trước)</option>
        <option value="locked:desc">Trạng thái (Bị khóa trước)</option>
        <option value="locked:asc">Trạng thái (Hoạt động trước)</option>
      </select>
      <span class="count" data-count style="margin-left:auto"></span>
    </div>
    <div class="panel" style="overflow:auto">
      <table class="atable" style="min-width:860px">
        <thead data-head></thead>
        <tbody data-rows></tbody>
      </table>
      <div data-empty></div>
    </div>`;

  function draw() {
    const tabsWrap = ctx.page.querySelector('[data-role-tabs-wrap]');
    if (tabsWrap) tabsWrap.innerHTML = userRoleTabsMarkup(users, roleFilter);

    const roleSel = ctx.page.querySelector('[data-role-filter]');
    if (roleSel && roleSel.value !== roleFilter) roleSel.value = roleFilter;

    const list = filterUsersByRoleTab(users, roleFilter, q);

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'username') {
        cmp = a.username.localeCompare(b.username, 'vi');
      } else if (sortKey === 'role') {
        const weight = (u) => (u.role === 'admin' ? 3 : u.role === 'teacher' ? 2 : Number(u.taClasses || 0) > 0 ? 1.5 : 1);
        cmp = weight(a) - weight(b);
      } else if (sortKey === 'solved') {
        cmp = (a.solved || 0) - (b.solved || 0);
      } else if (sortKey === 'last_seen') {
        cmp = (a.last_seen || 0) - (b.last_seen || 0);
      } else if (sortKey === 'locked') {
        cmp = (a.locked || 0) - (b.locked || 0);
      }
      if (cmp !== 0) return sortDir === 'asc' ? cmp : -cmp;
      return a.username.localeCompare(b.username, 'vi');
    });

    ctx.page.querySelector('[data-count]').textContent = `${list.length} người dùng`;

    const sortSel = ctx.page.querySelector('[data-sort-select]');
    if (sortSel) sortSel.value = `${sortKey}:${sortDir}`;

    ctx.page.querySelector('[data-head]').innerHTML = `<tr>
      ${COLS.map((col) => {
        const isCurrent = sortKey === col.key;
        const arrow = isCurrent ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';
        const color = isCurrent ? 'var(--accent, #2563eb)' : 'inherit';
        const weight = isCurrent ? '700' : '600';
        const isCenter = col.align === 'center';
        const thStyle = [
          col.width ? `width:${col.width}` : '',
          col.minWidth ? `min-width:${col.minWidth}` : '',
          isCenter ? 'text-align:center' : 'text-align:left',
          'white-space:nowrap',
        ]
          .filter(Boolean)
          .join(';');
        const btnJustify = isCenter ? 'justify-content:center;margin:0 auto;' : 'justify-content:flex-start;';
        return `<th style="${thStyle}" aria-sort="${isCurrent ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}">
          <button class="sort" data-sort="${col.key}" style="cursor:pointer;color:${color};font-weight:${weight};display:inline-flex;align-items:center;${btnJustify};gap:4px;border:none;background:none;font:inherit;width:100%;">
            <span>${col.label}</span><span style="font-size:12px;opacity:${isCurrent ? '1' : '0.4'}">${arrow || ' ↕'}</span>
          </button>
        </th>`;
      }).join('')}
      <th style="width:56px;text-align:center"></th>
    </tr>`;

    ctx.page.querySelector('[data-rows]').innerHTML = list
      .map((u) => {
        const admin = u.role === 'admin';
        const me = u.username === ctx.me.username;
        const stColor = u.locked ? 'var(--wa)' : 'var(--ac)';
        const taCount = Number(u.taClasses || 0);
        return `<tr>
          <td>
            <a href="/#/profile/${encodeURIComponent(u.username)}" target="_blank" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit" title="Xem hồ sơ ${esc(u.fullName || u.username)}">
              ${renderAvatar(u.username, u.avatar, 30, u.fullName)}
              <span style="display:flex;flex-direction:column">
                <span style="font-weight:700;font-size:13.5px;color:var(--accent-text)">${esc(u.fullName || u.username)}</span>
                <span class="mono faint" style="font-size:11.5px">MSSV: ${esc(u.username)}</span>
              </span>
              ${me ? '<span class="me-tag">Bạn</span>' : ''}
            </a>
          </td>
          <td style="text-align:center">
            <div style="display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px">
              <span class="vis-chip ${admin ? 'vis-chip--library' : u.role === 'teacher' ? 'vis-chip--public' : ''}">${admin ? '⚙ Quản trị' : u.role === 'teacher' ? '🎓 Giảng viên' : 'Sinh viên'}</span>
              ${u.role === 'teacher' ? `<span class="vis-chip" title="Số lớp và khóa học giảng viên đang quản lý">🏫 ${Number(u.classCount || 0)} lớp · 📚 ${Number(u.courseCount || 0)} khóa</span>` : ''}
              ${taCount > 0 ? `<span class="vis-chip vis-chip--restricted" title="Đang được gán trợ giảng ${taCount} lớp">🤝 TA (${taCount})</span>` : ''}
            </div>
          </td>
          <td style="text-align:center">
            <b class="mono" style="font-size:14.5px">${u.solved}</b>
          </td>
          <td class="muted" style="text-align:center;white-space:nowrap">
            ${isUserOnline(u)
              ? `<span style="display:inline-flex;align-items:center;gap:5px;color:var(--ac);font-weight:600"><span style="width:7px;height:7px;border-radius:50%;background:currentColor"></span>Online</span>`
              : fmtAgo(u.last_seen)}
          </td>
          <td style="text-align:center;white-space:nowrap">
            <span style="display:inline-flex;align-items:center;justify-content:center;gap:6px;color:${stColor};font-size:13.5px;font-weight:500">
              <span style="width:7px;height:7px;border-radius:50%;background:currentColor"></span>${u.locked ? 'Bị khóa' : 'Hoạt động'}
            </span>
          </td>
          <td class="row-menu" style="text-align:center">
            <button class="dots-btn" data-menu aria-haspopup="menu" aria-label="Thao tác">⋯</button>
            <div class="menu" role="menu" hidden>
              <button data-profile="${esc(u.username)}">Xem hồ sơ</button>
              ${
                me
                  ? ''
                  : `
                ${u.role !== 'teacher' ? `<button data-set-role="${u.id}" data-to="teacher">Thành Giảng viên</button>` : ''}
                ${u.role !== 'student' ? `<button data-set-role="${u.id}" data-to="student">Thành Sinh viên</button>` : ''}
                ${u.role !== 'admin' ? `<button data-set-role="${u.id}" data-to="admin">Thành Admin</button>` : ''}
              `
              }
              <button data-reset="${u.id}">Đặt lại mật khẩu</button>
              <button data-subs="${esc(u.username)}">Xem bài nộp</button>
              ${me ? '' : `<button class="danger" data-lock="${u.id}">${u.locked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}</button>`}
            </div>
          </td></tr>`;
      })
      .join('');
    ctx.page.querySelector('[data-empty]').innerHTML = list.length ? '' : '<div class="empty">Không tìm thấy người dùng nào khớp bộ lọc.</div>';
  }

  const reload = async () => {
    users = await api('/api/admin/users');
    draw();
  };
  const userById = (id) => users.find((u) => u.id === Number(id));

  ctx.page.addEventListener('input', (e) => {
    if (e.target.matches('[data-q]')) {
      q = e.target.value.trim().toLowerCase();
      draw();
    }
  });

  ctx.page.addEventListener('change', (e) => {
    if (e.target.matches('[data-role-filter]')) {
      roleFilter = e.target.value;
      draw();
    }
    if (e.target.matches('[data-sort-select]')) {
      const [k, dir] = e.target.value.split(':');
      sortKey = k;
      sortDir = dir;
      draw();
    }
  });

  ctx.page.addEventListener('click', async (e) => {
    const t = e.target;

    const roleTabBtn = t.closest('[data-role-tab]');
    if (roleTabBtn) {
      roleFilter = roleTabBtn.dataset.roleTab;
      draw();
      return;
    }

    const sortBtn = t.closest('[data-sort]');
    if (sortBtn) {
      const k = sortBtn.dataset.sort;
      if (sortKey === k) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey = k;
        const col = COLS.find((c) => c.key === k);
        sortDir = col?.defaultDir || 'desc';
      }
      draw();
      return;
    }

    const menuBtn = t.closest('[data-menu]');
    if (menuBtn) {
      const m = menuBtn.nextElementSibling;
      ctx.page.querySelectorAll('.row-menu .menu').forEach((x) => x !== m && (x.hidden = true));
      m.hidden = !m.hidden;
      return;
    }
    if (!t.closest('.row-menu')) {
      ctx.page.querySelectorAll('.row-menu .menu').forEach((x) => (x.hidden = true));
    }

    const pickId = (k) => t.closest(`[data-${k}]`)?.dataset[k];
    try {
      if (pickId('profile')) {
        return window.open(`/#/profile/${encodeURIComponent(pickId('profile'))}`, '_blank');
      }
      if (t.closest('[data-set-role]')) {
        const btn = t.closest('[data-set-role]');
        const u = userById(btn.dataset.setRole);
        const toRole = btn.dataset.to;
        await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role: toRole } });
        toast(`Đã đổi vai trò của ${u.username} thành ${toRole === 'admin' ? 'Admin' : toRole === 'teacher' ? 'Giảng viên' : 'Sinh viên'}`);
        return reload();
      }
      if (pickId('role')) {
        const u = userById(pickId('role'));
        await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { role: u.role === 'admin' ? 'student' : 'admin' } });
        toast(`Đã đổi vai trò của ${u.username}`);
        return reload();
      }
      if (pickId('reset')) {
        const u = userById(pickId('reset'));
        const ok = await confirmDialog({
          title: `Đặt lại mật khẩu của ${u.username}?`,
          body: 'Mật khẩu cũ ngừng hoạt động ngay và người dùng bị đăng xuất. Hệ thống tạo một mật khẩu tạm để bạn gửi riêng cho họ.',
          cta: 'Đặt lại',
        });
        if (!ok) return;
        const { tempPassword } = await api(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
        await confirmDialog({
          title: 'Mật khẩu tạm',
          body: `Gửi riêng cho ${u.username}: ${tempPassword} — mật khẩu này chỉ hiện một lần.`,
          cta: 'Đã ghi lại',
        });
        return;
      }
      if (pickId('subs')) return go(`#/subs?user=${encodeURIComponent(pickId('subs'))}`);
      if (pickId('lock')) {
        const u = userById(pickId('lock'));
        if (!u.locked) {
          const ok = await confirmDialog({
            title: `Khóa tài khoản ${u.username}?`,
            body: 'Người dùng sẽ bị đăng xuất và không thể đăng nhập hay nộp bài cho tới khi được mở khóa.',
            cta: 'Khóa tài khoản',
            danger: true,
          });
          if (!ok) return;
        }
        await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { locked: !u.locked } });
        toast(u.locked ? `Đã mở khóa ${u.username}` : `Đã khóa ${u.username}`);
        return reload();
      }
    } catch (err) {
      toast(err.message);
    }
  });

  draw();

  const POLL_MS = 5000;
  let alive = true;
  const timer = setInterval(async () => {
    if (!alive) return;
    const menuOpen = ctx.page.querySelector('.row-menu .menu:not([hidden])');
    const modalOpen = document.querySelector('.modal-overlay:not([hidden]), dialog[open]');
    if (menuOpen || modalOpen) return;
    try {
      const fresh = await api('/api/admin/users');
      if (!alive) return;
      users = fresh;
      draw();
    } catch {}
  }, POLL_MS);

  return () => {
    alive = false;
    clearInterval(timer);
  };
}
