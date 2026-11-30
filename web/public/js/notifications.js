import { api } from './api.js?v=548eb69b';
import { esc, fmtWhen, go, renderAvatar, toast } from './ui.js?v=50ff88ed';

export const NOTIF_POLL_MS = 35_000;

/**
 * Mounts the notification bell & Neo-Brutalist popover into `hostEl`.
 * Polls `/api/notifications` every 35s while visible and cleans up completely on `destroy()`.
 */
export function mountNotificationBell(hostEl, options = {}) {
  if (!hostEl) {
    return { refresh: async () => null, destroy: () => {}, setUnread: () => {} };
  }

  const pollMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : NOTIF_POLL_MS;
  const onChanged = options.onChanged || options.onFriendChanged;
  const onUnreadChange = options.onUnreadChange;

  let destroyed = false;
  let isOpen = false;
  let unreadCount = Math.max(0, Number(options.initialUnread) || 0);
  let items = [];
  let loadedOnce = false;
  let loadError = '';
  let pollTimer = null;
  let fetchSeq = 0;
  let inFlight = null;
  const pendingActions = new Set();

  hostEl.innerHTML = `
    <div class="notif-wrap">
      <button type="button" class="notif-btn" data-notif-toggle aria-label="Thông báo" aria-haspopup="dialog" aria-expanded="false" title="Thông báo">
        <span class="notif-icon" aria-hidden="true">🔔</span>
        <span class="notif-badge" hidden>0</span>
      </button>
      <div class="notif-popover" role="dialog" aria-label="Thông báo" hidden>
        <div class="notif-head">
          <b class="notif-title">Thông báo</b>
          <button type="button" class="notif-mark-all" data-notif-read-all hidden>Đánh dấu tất cả đã đọc</button>
        </div>
        <div class="notif-body"></div>
      </div>
    </div>
  `;

  const btnEl = hostEl.querySelector('.notif-btn');
  const badgeEl = hostEl.querySelector('.notif-badge');
  const popoverEl = hostEl.querySelector('.notif-popover');
  const markAllEl = hostEl.querySelector('[data-notif-read-all]');
  const bodyEl = hostEl.querySelector('.notif-body');

  function syncBadge(nextCount) {
    unreadCount = Math.max(0, Number(nextCount) || 0);
    badgeEl.hidden = unreadCount <= 0;
    badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    btnEl.classList.toggle('has-unread', unreadCount > 0);
    btnEl.setAttribute('aria-label', unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo');
    const hasUnreadItems = items.some((it) => !it.readAt);
    markAllEl.hidden = unreadCount <= 0 && !hasUnreadItems;
    onUnreadChange?.(unreadCount);
  }

  function renderItem(item) {
    const isUnread = !item.readAt;
    const showFriendActions = item.type === 'friend_request' && item.refId && !item.readAt && !item._resolved;
    const showCoInviteActions = item.type === 'class_co_invite' && item.refId && !item.readAt && !item._resolved;
    const busy = pendingActions.has(item.id);
    const actorDisplay = item.actorName || item.actorUsername;
    const avatarHtml = actorDisplay
      ? renderAvatar(item.actorUsername || actorDisplay, item.actorAvatar || '', 36, actorDisplay)
      : '<span class="avatar" aria-hidden="true">🔔</span>';

    const resolvedHtml =
      item._resolved === 'accepted'
        ? `<div class="notif-resolved">✓ ${item.type === 'class_co_invite' ? 'Đã nhận lời đồng quản lý lớp' : 'Đã đồng ý kết bạn'}</div>`
        : item._resolved === 'rejected'
          ? `<div class="notif-resolved rejected">✕ ${item.type === 'class_co_invite' ? 'Đã từ chối lời mời lớp' : 'Đã từ chối lời mời'}</div>`
          : '';

    const actionsHtml = showFriendActions
      ? `<div class="notif-actions">
          <button type="button" class="notif-act-btn accept" data-notif-action="accept" data-notif-id="${esc(item.id)}" data-ref-id="${esc(item.refId)}"${busy ? ' disabled' : ''}>Đồng ý</button>
          <button type="button" class="notif-act-btn reject" data-notif-action="reject" data-notif-id="${esc(item.id)}" data-ref-id="${esc(item.refId)}"${busy ? ' disabled' : ''}>Từ chối</button>
        </div>`
      : showCoInviteActions
        ? `<div class="notif-actions">
            <button type="button" class="notif-act-btn accept" data-notif-class-invite="accept" data-notif-id="${esc(item.id)}" data-ref-id="${esc(item.refId)}"${busy ? ' disabled' : ''}>Chấp nhận</button>
            <button type="button" class="notif-act-btn reject" data-notif-class-invite="decline" data-notif-id="${esc(item.id)}" data-ref-id="${esc(item.refId)}"${busy ? ' disabled' : ''}>Từ chối</button>
          </div>`
        : resolvedHtml;

    return `
      <div class="notif-item${isUnread ? ' unread' : ''}" data-notif-id="${esc(item.id)}" tabindex="0">
        ${avatarHtml}
        <div class="notif-item-main">
          <div class="notif-item-title">${esc(item.title)}</div>
          ${item.body ? `<div class="notif-item-desc">${esc(item.body)}</div>` : ''}
          <div class="notif-item-meta"><span>${esc(fmtWhen(item.createdAt))}</span></div>
          ${actionsHtml}
        </div>
        ${isUnread ? '<span class="notif-dot" aria-hidden="true"></span>' : ''}
      </div>
    `;
  }

  function renderBody() {
    if (!loadedOnce && !items.length && !loadError) {
      bodyEl.innerHTML = '<div class="notif-empty"><span class="spinner" aria-hidden="true"></span><span class="faint">Đang tải thông báo…</span></div>';
      return;
    }
    if (loadError && !items.length) {
      bodyEl.innerHTML = `
        <div class="notif-error">
          <span>${esc(loadError)}</span>
          <button type="button" class="btn-ghost" data-notif-retry>Thử lại</button>
        </div>
      `;
      return;
    }
    if (!items.length) {
      bodyEl.innerHTML = `
        <div class="notif-empty">
          <span class="notif-empty-ico" aria-hidden="true">🔕</span>
          <b>Chưa có thông báo nào</b>
          <span class="faint">Lời mời kết bạn và cập nhật học tập sẽ xuất hiện tại đây.</span>
        </div>
      `;
      return;
    }
    bodyEl.innerHTML = items.map(renderItem).join('');
  }

  function setOpen(next) {
    if (destroyed) return;
    isOpen = Boolean(next);
    popoverEl.hidden = !isOpen;
    btnEl.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) {
      renderBody();
      refresh({ silent: false, force: true });
    }
  }

  function canPollNow() {
    if (destroyed) return false;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;
    if (typeof hostEl.closest === 'function' && hostEl.closest('[hidden]')) return false;
    return true;
  }

  async function refresh({ silent = true, force = false } = {}) {
    if (destroyed) return null;
    if (!force && !canPollNow()) return null;
    if (inFlight) return inFlight;

    const seq = ++fetchSeq;
    inFlight = (async () => {
      try {
        const data = await api('/api/notifications');
        if (destroyed || seq !== fetchSeq) return null;
        loadedOnce = true;
        loadError = '';
        items = Array.isArray(data?.items) ? data.items : [];
        syncBadge(data?.unreadCount ?? 0);
        if (isOpen) renderBody();
        return data;
      } catch (err) {
        if (destroyed || seq !== fetchSeq) return null;
        // Bỏ qua lỗi 401/423 (hết phiên / đang khóa phòng thi) và lỗi nền tạm thời để không spam toast
        if (err?.status === 401 || err?.status === 423 || silent) {
          if (!silent && isOpen && !items.length) {
            loadError = err?.status === 423 ? 'Đang trong giờ thi, tạm khóa thông báo' : 'Phiên đăng nhập đã hết hạn';
            renderBody();
          }
          return null;
        }
        loadError = err?.message || 'Không thể tải thông báo';
        if (isOpen) renderBody();
        return null;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  function startPolling() {
    if (destroyed || pollTimer) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    pollTimer = setInterval(() => {
      if (canPollNow()) refresh({ silent: true });
    }, pollMs);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function handleFriendAction(item, action) {
    if (destroyed || !item?.refId || pendingActions.has(item.id)) return;
    if (action !== 'accept' && action !== 'reject') return;
    pendingActions.add(item.id);
    if (isOpen) renderBody();

    try {
      await api(`/api/friends/${encodeURIComponent(item.refId)}/${action}`, { method: 'POST' });
      if (destroyed) return;
      const wasUnread = !item.readAt;
      item.readAt = item.readAt || Date.now();
      item._resolved = action === 'accept' ? 'accepted' : 'rejected';
      syncBadge(wasUnread ? Math.max(0, unreadCount - 1) : unreadCount);
      const actor = item.actorName || item.actorUsername || '';
      toast(
        action === 'accept'
          ? actor
            ? `Đã đồng ý kết bạn với ${actor}`
            : 'Đã đồng ý kết bạn'
          : 'Đã từ chối lời mời kết bạn',
      );
      if (isOpen) renderBody();
      onChanged?.();
    } catch (err) {
      if (destroyed) return;
      if (err?.status === 404 || err?.status === 409) {
        if (!item.readAt) {
          item.readAt = Date.now();
          syncBadge(Math.max(0, unreadCount - 1));
          api(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }).catch(() => {});
        }
        toast(err.message || 'Lời mời kết bạn đã được xử lý trước đó');
        if (isOpen) renderBody();
        onChanged?.();
      } else {
        toast(err?.message || 'Không thể xử lý lời mời kết bạn');
      }
    } finally {
      pendingActions.delete(item.id);
      if (!destroyed && isOpen) renderBody();
    }
  }

  async function handleMarkAllRead() {
    if (destroyed || markAllEl.disabled) return;
    markAllEl.disabled = true;
    try {
      await api('/api/notifications/read', { method: 'POST' });
      if (destroyed) return;
      const now = Date.now();
      items = items.map((it) => (it.readAt ? it : { ...it, readAt: now }));
      syncBadge(0);
      if (isOpen) renderBody();
      toast('Đã đánh dấu tất cả thông báo là đã đọc');
    } catch (err) {
      if (!destroyed) toast(err?.message || 'Không thể đánh dấu đã đọc');
    } finally {
      if (!destroyed) markAllEl.disabled = false;
    }
  }

  async function handleClassInviteAction(item, answer) {
    if (destroyed || !item?.refId || pendingActions.has(item.id)) return;
    if (answer !== 'accept' && answer !== 'decline') return;
    pendingActions.add(item.id);
    if (isOpen) renderBody();

    try {
      await api(`/api/classes/${encodeURIComponent(item.refId)}/invite/${answer}`, { method: 'POST' });
      if (destroyed) return;
      const wasUnread = !item.readAt;
      item.readAt = item.readAt || Date.now();
      item._resolved = answer === 'accept' ? 'accepted' : 'rejected';
      api(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }).catch(() => {});
      syncBadge(wasUnread ? Math.max(0, unreadCount - 1) : unreadCount);
      toast(answer === 'accept' ? 'Đã chấp nhận đồng quản lý lớp học' : 'Đã từ chối lời mời đồng quản lý');
      if (isOpen) renderBody();
      onChanged?.();
    } catch (err) {
      if (destroyed) return;
      if (err?.status === 404 || err?.status === 409) {
        if (!item.readAt) {
          item.readAt = Date.now();
          syncBadge(Math.max(0, unreadCount - 1));
          api(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }).catch(() => {});
        }
        toast(err.message || 'Lời mời lớp học đã được xử lý');
        if (isOpen) renderBody();
        onChanged?.();
      } else {
        toast(err?.message || 'Không thể xử lý lời mời lớp học');
      }
    } finally {
      pendingActions.delete(item.id);
      if (!destroyed && isOpen) renderBody();
    }
  }

  function handleItemActivate(item) {
    if (!item || destroyed) return;
    if (!item.readAt) {
      item.readAt = Date.now();
      syncBadge(Math.max(0, unreadCount - 1));
      if (isOpen) renderBody();
      api(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' })
        .then((res) => {
          if (!destroyed && typeof res?.unreadCount === 'number') syncBadge(res.unreadCount);
        })
        .catch(() => {});
    }
    const isAdminNotif = item.type === 'class_co_invite' || item.type === 'class_ta_assign';
    const onAdminPortal = typeof location !== 'undefined' && String(location?.pathname || '').endsWith('/admin.html');
    if (isAdminNotif) {
      setOpen(false);
      const targetHash = typeof item.linkHash === 'string' && item.linkHash.startsWith('#/') ? item.linkHash : '#/classes';
      if (onAdminPortal) {
        go(targetHash);
      } else {
        location.href = `/admin.html${targetHash}`;
      }
      return;
    }
    if (typeof item.linkHash === 'string' && item.linkHash.startsWith('#/')) {
      setOpen(false);
      if (onAdminPortal) {
        location.href = `/${item.linkHash}`;
      } else {
        go(item.linkHash);
      }
    }
  }

  const onHostClick = (e) => {
    if (destroyed) return;
    if (e.target.closest('[data-notif-toggle]')) {
      setOpen(!isOpen);
      return;
    }
    if (e.target.closest('[data-notif-read-all]')) {
      handleMarkAllRead();
      return;
    }
    if (e.target.closest('[data-notif-retry]')) {
      loadError = '';
      renderBody();
      refresh({ silent: false, force: true });
      return;
    }
    const actBtn = e.target.closest('[data-notif-action]');
    if (actBtn) {
      const item = items.find((x) => String(x.id) === String(actBtn.dataset.notifId));
      if (item) handleFriendAction(item, actBtn.dataset.notifAction);
      return;
    }
    const clsBtn = e.target.closest('[data-notif-class-invite]');
    if (clsBtn) {
      const item = items.find((x) => String(x.id) === String(clsBtn.dataset.notifId));
      if (item) handleClassInviteAction(item, clsBtn.dataset.notifClassInvite);
      return;
    }
    const rowEl = e.target.closest('[data-notif-id]');
    if (rowEl) {
      const item = items.find((x) => String(x.id) === String(rowEl.dataset.notifId));
      if (item) handleItemActivate(item);
    }
  };

  const onHostKeydown = (e) => {
    if (destroyed || (e.key !== 'Enter' && e.key !== ' ')) return;
    const rowEl = e.target.closest?.('[data-notif-id]');
    if (!rowEl || e.target.closest?.('button')) return;
    e.preventDefault();
    const item = items.find((x) => String(x.id) === String(rowEl.dataset.notifId));
    if (item) handleItemActivate(item);
  };

  const onDocClick = (e) => {
    if (!isOpen || destroyed) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const inside = path.length ? path.includes(hostEl) : hostEl.contains(e.target);
    if (!inside) setOpen(false);
  };

  const onDocKeydown = (e) => {
    if (isOpen && !destroyed && e.key === 'Escape') {
      setOpen(false);
      btnEl.focus?.();
    }
  };

  const onVisibilityChange = () => {
    if (destroyed) return;
    if (document.visibilityState === 'visible') {
      startPolling();
      refresh({ silent: true });
    } else {
      stopPolling();
    }
  };

  hostEl.addEventListener('click', onHostClick);
  hostEl.addEventListener('keydown', onHostKeydown);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onDocKeydown);
  document.addEventListener('visibilitychange', onVisibilityChange);

  syncBadge(unreadCount);
  startPolling();

  return {
    refresh: (opts) => refresh(opts),
    setUnread: (n) => syncBadge(n),
    close: () => setOpen(false),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopPolling();
      hostEl.removeEventListener('click', onHostClick);
      hostEl.removeEventListener('keydown', onHostKeydown);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onDocKeydown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      hostEl.innerHTML = '';
    },
  };
}
