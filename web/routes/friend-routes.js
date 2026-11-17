import { Router } from 'express';

const DAY_MS = 86_400_000;
const TZ_OFFSET_MS = 7 * 3600_000;

const parsePositiveId = (raw) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const displayName = (u) => (u?.full_name || '').trim() || u?.username || '';

/**
 * Friendships, user search (by full name, username, or ID), and in-app notifications router.
 */
export function createFriendRouter(db, auth) {
  const r = Router();
  r.use(auth.requireUser);

  const inTx = (fn) => {
    db.exec('BEGIN');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };

  const findAllActiveOtherUsers = db.prepare('SELECT id, username, full_name, role, avatar FROM users WHERE locked = 0 AND id != ?');
  const findUserById = db.prepare('SELECT id, username, full_name, role, avatar, locked FROM users WHERE id = ?');
  const findUserByUsername = db.prepare('SELECT id, username, full_name, role, avatar, locked FROM users WHERE username = ? COLLATE NOCASE');

  const findFriendshipById = db.prepare('SELECT id, requester_id, addressee_id, status, created_at, updated_at FROM friendships WHERE id = ?');
  const findFriendshipBetweenStmt = db.prepare(`
    SELECT id, requester_id, addressee_id, status, created_at, updated_at
    FROM friendships
    WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
  `);
  const findFriendshipBetween = (aId, bId) => findFriendshipBetweenStmt.get(aId, bId, bId, aId);

  const insertFriendship = db.prepare(`
    INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at)
    VALUES (?, ?, 'pending', ?, ?)
  `);
  const updateFriendshipAccepted = db.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'pending'");
  const deleteFriendshipById = db.prepare('DELETE FROM friendships WHERE id = ?');

  const listUserFriendships = db.prepare(`
    SELECT f.id AS friendship_id, f.requester_id, f.addressee_id, f.status, f.created_at, f.updated_at,
           u.id AS user_id, u.username, u.full_name, u.avatar, u.role
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
    WHERE f.requester_id = ? OR f.addressee_id = ?
    ORDER BY f.updated_at DESC, f.id DESC
  `);

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, actor_id, ref_id, title, body, link_hash, read_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
  `);
  const markRequestNotifsReadStmt = db.prepare(`
    UPDATE notifications
    SET read_at = COALESCE(read_at, ?)
    WHERE user_id = ? AND type = 'friend_request' AND ref_id = ?
  `);
  const deletePendingRequestNotif = db.prepare(`
    DELETE FROM notifications
    WHERE user_id = ? AND type = 'friend_request' AND ref_id = ?
  `);

  const countUnreadNotifs = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL');
  const listNotifs = db.prepare(`
    SELECT n.id, n.type, n.actor_id, n.ref_id, n.title, n.body, n.link_hash, n.read_at, n.created_at,
           u.username AS actor_username, u.full_name AS actor_full_name, u.avatar AS actor_avatar
    FROM notifications n
    LEFT JOIN users u ON u.id = n.actor_id
    WHERE n.user_id = ?
    ORDER BY n.created_at DESC, n.id DESC
    LIMIT ?
  `);
  const findNotifById = db.prepare('SELECT id, user_id, read_at FROM notifications WHERE id = ?');
  const markAllNotifsRead = db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL');
  const markOneNotifRead = db.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?');

  function loadUserStats(userIds) {
    const taMap = new Map();
    const solvedMap = new Map();
    const activeDaysMap = new Map();
    if (!userIds.length) return { taMap, solvedMap, activeDaysMap };

    const ph = userIds.map(() => '?').join(',');
    for (const row of db.prepare(`SELECT user_id, COUNT(*) AS n FROM classroom_teachers WHERE kind = 'ta' AND status = 'active' AND user_id IN (${ph}) GROUP BY user_id`).all(...userIds)) {
      taMap.set(row.user_id, row.n);
    }
    for (const row of db.prepare(`SELECT user_id, COUNT(DISTINCT problem_id) AS n FROM submissions WHERE contest_id IS NULL AND verdict = 'AC' AND user_id IN (${ph}) GROUP BY user_id`).all(...userIds)) {
      solvedMap.set(row.user_id, row.n);
    }
    for (const row of db.prepare(`SELECT user_id, COUNT(DISTINCT ((created_at + ${TZ_OFFSET_MS}) / ${DAY_MS})) AS n FROM submissions WHERE verdict NOT IN ('PENDING', 'IE') AND user_id IN (${ph}) GROUP BY user_id`).all(...userIds)) {
      activeDaysMap.set(row.user_id, row.n);
    }
    return { taMap, solvedMap, activeDaysMap };
  }

  function createNotification({ userId, type, actorId, refId, title, body, linkHash, now }) {
    insertNotif.run(userId, type, actorId ?? null, refId ?? null, title, body ?? '', linkHash ?? '', now);
  }

  function relationOf(row, myId) {
    if (!row) return { friendStatus: 'none', friendshipId: null };
    if (row.status === 'accepted') return { friendStatus: 'accepted', friendshipId: row.id };
    return {
      friendStatus: row.requester_id === myId ? 'pending_sent' : 'pending_received',
      friendshipId: row.id,
    };
  }

  r.get('/users/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) return res.json({ users: [] });

    const limit = Math.min(Math.max(1, Number(req.query.limit) || 25), 50);
    const needle = q.toLowerCase();
    const idQuery = /^#?\d+$/.test(q) ? Number(q.replace(/^#/, '')) : null;

    const candidates = findAllActiveOtherUsers.all(req.user.id);
    const scored = [];
    for (const u of candidates) {
      const uname = u.username.toLowerCase();
      const fname = (u.full_name || '').toLowerCase();
      const idExact = idQuery !== null && u.id === idQuery;
      const unameMatch = uname.includes(needle);
      const fnameMatch = fname.includes(needle);
      if (!idExact && !unameMatch && !fnameMatch) continue;

      let rank = 2;
      if (idExact || uname === needle || fname === needle) rank = 0;
      else if (uname.startsWith(needle) || fname.startsWith(needle)) rank = 1;
      scored.push({ u, rank });
    }

    scored.sort((a, b) => a.rank - b.rank || displayName(a.u).localeCompare(displayName(b.u)));
    const matched = scored.slice(0, limit).map((x) => x.u);
    if (!matched.length) return res.json({ users: [] });

    const userIds = matched.map((u) => u.id);
    const ph = userIds.map(() => '?').join(',');
    const relRows = db.prepare(`
      SELECT id, requester_id, addressee_id, status
      FROM friendships
      WHERE (requester_id = ? AND addressee_id IN (${ph}))
         OR (addressee_id = ? AND requester_id IN (${ph}))
    `).all(req.user.id, ...userIds, req.user.id, ...userIds);

    const relMap = new Map();
    for (const row of relRows) {
      const otherId = row.requester_id === req.user.id ? row.addressee_id : row.requester_id;
      relMap.set(otherId, row);
    }

    const { taMap, solvedMap } = loadUserStats(userIds);
    const users = matched.map((u) => {
      const { friendStatus, friendshipId } = relationOf(relMap.get(u.id), req.user.id);
      return {
        id: u.id,
        username: u.username,
        fullName: u.full_name || '',
        avatar: u.avatar || '',
        role: u.role,
        taClasses: u.role === 'student' ? (taMap.get(u.id) || 0) : 0,
        solved: solvedMap.get(u.id) || 0,
        friendStatus,
        friendshipId,
      };
    });

    res.json({ users });
  });

  r.get('/friends', (req, res) => {
    const rows = listUserFriendships.all(req.user.id, req.user.id, req.user.id);
    const userIds = [...new Set(rows.map((row) => row.user_id))];
    const { taMap, solvedMap, activeDaysMap } = loadUserStats(userIds);

    const friends = [];
    const incoming = [];
    const outgoing = [];

    for (const row of rows) {
      const item = {
        id: row.user_id,
        username: row.username,
        fullName: row.full_name || '',
        avatar: row.avatar || '',
        role: row.role,
        taClasses: row.role === 'student' ? (taMap.get(row.user_id) || 0) : 0,
        solved: solvedMap.get(row.user_id) || 0,
        activeDays: activeDaysMap.get(row.user_id) || 0,
        friendshipId: row.friendship_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
      if (row.status === 'accepted') friends.push(item);
      else if (row.addressee_id === req.user.id) incoming.push(item);
      else outgoing.push(item);
    }

    res.json({ friends, incoming, outgoing });
  });

  r.post('/friends/request', (req, res) => {
    const { targetUserId, username } = req.body ?? {};
    let target = null;

    if (targetUserId !== undefined && targetUserId !== null && String(targetUserId).trim() !== '') {
      const tid = parsePositiveId(targetUserId);
      if (!tid) {
        return res.status(400).json({
          error: 'ID người dùng không hợp lệ',
          fields: { targetUserId: 'ID người dùng không hợp lệ' },
        });
      }
      target = findUserById.get(tid);
    } else if (typeof username === 'string' && username.trim()) {
      target = findUserByUsername.get(username.trim());
    } else {
      return res.status(400).json({
        error: 'Thiếu thông tin người nhận lời mời',
        fields: { targetUserId: 'Chọn người dùng hoặc nhập tên đăng nhập' },
      });
    }

    if (!target || target.locked) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({
        error: 'Không thể gửi lời mời kết bạn cho chính mình',
        fields: { targetUserId: 'Không thể kết bạn với chính mình' },
      });
    }

    const existing = findFriendshipBetween(req.user.id, target.id);
    if (existing) {
      if (existing.status === 'accepted') {
        return res.status(409).json({
          error: 'Hai bạn đã là bạn bè rồi',
          status: 'accepted',
          friendshipId: existing.id,
        });
      }
      if (existing.requester_id === req.user.id) {
        return res.status(409).json({
          error: 'Bạn đã gửi lời mời kết bạn tới người này rồi',
          status: 'pending',
          friendshipId: existing.id,
        });
      }

      /* Lời mời ngược lại đang chờ -> tự động chấp nhận và báo cho đối phương. */
      const now = Date.now();
      const actorName = displayName(req.user);
      inTx(() => {
        updateFriendshipAccepted.run(now, existing.id);
        markRequestNotifsReadStmt.run(now, req.user.id, String(existing.id));
        createNotification({
          userId: target.id,
          type: 'friend_accepted',
          actorId: req.user.id,
          refId: String(existing.id),
          title: `${actorName} đã chấp nhận lời mời kết bạn`,
          body: 'Hai bạn giờ đã là bạn bè trên MiniJudge.',
          linkHash: `#/profile/${encodeURIComponent(req.user.username)}`,
          now,
        });
      });
      return res.status(200).json({ status: 'accepted', friendshipId: existing.id });
    }

    const now = Date.now();
    const actorName = displayName(req.user);
    const friendshipId = inTx(() => {
      const info = insertFriendship.run(req.user.id, target.id, now, now);
      const fid = Number(info.lastInsertRowid);
      createNotification({
        userId: target.id,
        type: 'friend_request',
        actorId: req.user.id,
        refId: String(fid),
        title: `${actorName} đã gửi lời mời kết bạn`,
        body: 'Nhấn Đồng ý để kết bạn và theo dõi tiến độ học tập.',
        linkHash: '#/profile?tab=friends',
        now,
      });
      return fid;
    });

    res.status(201).json({ status: 'pending', friendshipId });
  });

  function loadPendingAddresseeRow(req, res) {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID lời mời không hợp lệ' });
      return null;
    }
    const row = findFriendshipById.get(id);
    if (!row) {
      res.status(404).json({ error: 'Không tìm thấy lời mời kết bạn' });
      return null;
    }
    if (row.addressee_id !== req.user.id) {
      res.status(403).json({ error: 'Bạn không có quyền xử lý lời mời kết bạn này' });
      return null;
    }
    if (row.status !== 'pending') {
      res.status(409).json({ error: 'Lời mời kết bạn này đã được xử lý trước đó' });
      return null;
    }
    return row;
  }

  r.post('/friends/:id/accept', (req, res) => {
    const row = loadPendingAddresseeRow(req, res);
    if (!row) return;

    const now = Date.now();
    const actorName = displayName(req.user);
    inTx(() => {
      updateFriendshipAccepted.run(now, row.id);
      markRequestNotifsReadStmt.run(now, req.user.id, String(row.id));
      createNotification({
        userId: row.requester_id,
        type: 'friend_accepted',
        actorId: req.user.id,
        refId: String(row.id),
        title: `${actorName} đã chấp nhận lời mời kết bạn`,
        body: 'Hai bạn giờ đã là bạn bè trên MiniJudge.',
        linkHash: `#/profile/${encodeURIComponent(req.user.username)}`,
        now,
      });
    });

    res.json({ ok: true, status: 'accepted', friendshipId: row.id });
  });

  r.post('/friends/:id/reject', (req, res) => {
    const row = loadPendingAddresseeRow(req, res);
    if (!row) return;

    const now = Date.now();
    inTx(() => {
      deleteFriendshipById.run(row.id);
      markRequestNotifsReadStmt.run(now, req.user.id, String(row.id));
    });

    res.json({ ok: true, status: 'rejected', friendshipId: row.id });
  });

  r.delete('/friends/:userId', (req, res) => {
    const targetId = parsePositiveId(req.params.userId);
    if (!targetId) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });
    if (targetId === req.user.id) return res.status(400).json({ error: 'Không hợp lệ' });

    const row = findFriendshipBetween(req.user.id, targetId);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy kết nối bạn bè' });

    inTx(() => {
      deleteFriendshipById.run(row.id);
      if (row.status === 'pending') {
        deletePendingRequestNotif.run(row.addressee_id, String(row.id));
      }
    });

    res.json({ ok: true });
  });

  r.get('/notifications', (req, res) => {
    const limit = Math.min(Math.max(1, Number(req.query.limit) || 30), 100);
    const unreadCount = countUnreadNotifs.get(req.user.id).n;
    const items = listNotifs.all(req.user.id, limit).map((row) => ({
      id: row.id,
      type: row.type,
      actorId: row.actor_id ?? null,
      actorUsername: row.actor_username || '',
      actorName: displayName({ full_name: row.actor_full_name, username: row.actor_username }),
      actorAvatar: row.actor_avatar || '',
      refId: row.ref_id ?? null,
      title: row.title,
      body: row.body || '',
      linkHash: row.link_hash || '',
      readAt: row.read_at ?? null,
      createdAt: row.created_at,
    }));

    res.json({ unreadCount, items });
  });

  r.post('/notifications/read', (req, res) => {
    markAllNotifsRead.run(Date.now(), req.user.id);
    res.json({ ok: true, unreadCount: 0 });
  });

  r.post('/notifications/:id/read', (req, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID thông báo không hợp lệ' });

    const row = findNotifById.get(id);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy thông báo' });
    if (row.user_id !== req.user.id) return res.status(403).json({ error: 'Bạn không có quyền truy cập thông báo này' });

    if (!row.read_at) markOneNotifRead.run(Date.now(), id, req.user.id);
    res.json({ ok: true, unreadCount: countUnreadNotifs.get(req.user.id).n });
  });

  return r;
}
