import express from 'express';
import crypto from 'node:crypto';
import { hashPassword } from '../lib/auth.js';
import { createZipBuffer } from '../lib/zip-stream.js';

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LANG_EXT = { c: 'c', py: 'py', pypy3: 'py', cpp: 'cpp', cpp14: 'cpp' };
const extOfLang = (lang) => LANG_EXT[String(lang || '').toLowerCase()] || 'cpp';

/* Chống giả mạo OAuth: state ngẫu nhiên lưu trong cookie, callback phải khớp đúng cookie đó. */
const STATE_COOKIE = 'g_oauth';
const STATE_TTL_SEC = 600;
const secureCookie = process.env.COOKIE_SECURE === '1';

function setOAuthState(res, kind) {
  const state = `${kind}_${crypto.randomBytes(24).toString('hex')}`;
  res.append(
    'Set-Cookie',
    `${STATE_COOKIE}=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=${STATE_TTL_SEC}${secureCookie ? '; Secure' : ''}`,
  );
  return state;
}

function takeOAuthState(req, res) {
  const raw = (req.headers.cookie || '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${STATE_COOKIE}=`));
  res.append('Set-Cookie', `${STATE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0${secureCookie ? '; Secure' : ''}`);
  const expected = raw ? raw.slice(STATE_COOKIE.length + 1) : '';
  const got = typeof req.query.state === 'string' ? req.query.state : '';
  if (!expected || expected.length !== got.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got))) return null;
  return expected.split('_')[0];
}

export function createClassroomRouter(db, auth, classroomService, catalog, settings) {
  /* ---------- Phân quyền trong lớp ----------
   * Vai trò (classRole):
   *   'admin' — tổng quản trị web: CHỈ XEM lớp và thống kê, không thay đổi gì trong lớp
   *             (khóa / đặt lại mật khẩu tài khoản làm ở trang Người dùng, không qua lớp).
   *   'owner' — giảng viên chính: toàn quyền với lớp mình.
   *   'co'    — đồng quản trị (giảng viên, đã đồng ý lời mời): như giảng viên chính, trừ xóa lớp và
   *             mời/gỡ đồng quản trị.
   *   'ta'    — trợ giảng (giảng viên hoặc sinh viên, kể cả sinh viên của chính lớp đó — vd. lớp trưởng):
   *             xem lớp, bài nộp và kết quả, duyệt sinh viên, giao bài; KHÔNG xem điểm số.
   * Giảng viên chính / đồng quản trị chỉ có hiệu lực khi tài khoản còn là Giảng viên. */
  const staffRow = db.prepare('SELECT kind, status FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?');
  const classRole = (cls, user) => {
    if (!user) return null;
    if (user.role === 'admin') return 'admin';
    if (cls.teacher_id === user.id) return user.role === 'teacher' ? 'owner' : null;
    const row = staffRow.get(cls.id, user.id);
    if (!row || row.status !== 'active') return null;
    if (row.kind === 'co') return user.role === 'teacher' ? 'co' : null;
    if (row.kind === 'ta') return 'ta';
    return null;
  };
  const CAN = {
    view: ['admin', 'owner', 'co', 'ta'], // xem lớp, danh sách, thống kê, bài nộp & kết quả
    grades: ['admin', 'owner', 'co'], // bảng điểm, file điểm, hồ sơ ZIP
    assist: ['owner', 'co', 'ta'], // duyệt / từ chối sinh viên, giao bài
    manage: ['owner', 'co'], // nhập danh sách, đặt lại mật khẩu SV, Google Classroom
    deleteClass: ['owner'],
    editCo: ['owner'], // mời / gỡ đồng quản trị
    editTa: ['owner', 'co'], // giao / gỡ trợ giảng
  };
  const can = (cap, cls, user) => CAN[cap].includes(classRole(cls, user));
  const permsOf = (cls, user) => Object.fromEntries(Object.keys(CAN).map((k) => [k, can(k, cls, user)]));
  const managersOf = db.prepare(`
    SELECT u.id, u.username, u.full_name, u.avatar, u.last_seen, u.role,
           (u.id = c.teacher_id) AS is_owner, ct.added_at, COALESCE(ct.kind, 'owner') AS kind,
           COALESCE(ct.status, 'active') AS status
    FROM classrooms c
    JOIN users u ON u.id = c.teacher_id OR u.id IN (SELECT user_id FROM classroom_teachers WHERE classroom_id = c.id)
    LEFT JOIN classroom_teachers ct ON ct.classroom_id = c.id AND ct.user_id = u.id
    WHERE c.id = ?
    ORDER BY is_owner DESC, kind, u.username COLLATE NOCASE`);
  const listManagers = (cls) => managersOf.all(cls.id).map((m) => ({ ...m, is_owner: Boolean(m.is_owner) }));

  const router = express.Router();
  const { requireUser, requireAdmin } = auth;

  // Middleware cho Giảng viên hoặc Admin
  function requireTeacher(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Bạn cần đăng nhập' });
    if (req.user.role !== 'teacher' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ Giảng viên hoặc Admin mới có quyền truy cập' });
    }
    next();
  }

  // ==========================================
  // GOOGLE CLASSROOM OAUTH & API ROUTES
  // ==========================================

  const callbackUri = (req) => {
    const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
    return `${protocol}://${req.get('host')}/api/auth/google/callback`;
  };
  const loginError = (res, msg) => res.redirect('/#/login?error=' + encodeURIComponent(msg));
  const errorPage = (res, title, err) =>
    res
      .status(500)
      .send(`<h2>${escapeHtml(title)}</h2><pre>${escapeHtml(err?.message ?? err)}</pre><p><a href="/">Quay lại trang chủ</a></p>`);

  /* Chỉ tin email Google đã xác minh; nếu email đó khớp nhiều tài khoản thì không đoán. */
  const usersByEmail = db.prepare("SELECT id, username, role, locked FROM users WHERE email = ? AND email <> ''");
  function saveGoogleTokens(userId, email, tokenData) {
    const expiresAt = Date.now() + Number(tokenData.expires_in || 0) * 1000;
    db.prepare(`
      INSERT INTO google_tokens (user_id, email, access_token, refresh_token, expires_at, scope, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, access_token = excluded.access_token,
        refresh_token = COALESCE(excluded.refresh_token, google_tokens.refresh_token),
        expires_at = excluded.expires_at, scope = excluded.scope, updated_at = excluded.updated_at
    `).run(userId, email, tokenData.access_token, tokenData.refresh_token || null, expiresAt, tokenData.scope || '', Date.now());
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, userId);
  }

  // 1. Lấy Auth URL để Giảng viên/Sinh viên bấm kết nối (tài khoản đang đăng nhập)
  router.get('/classroom/auth-url', requireUser, (req, res) => {
    try {
      const url = classroomService.getAuthUrl(setOAuthState(res, 'link'), callbackUri(req));
      res.json({ url });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 1.5. Khởi tạo đăng nhập Google (chỉ xin quyền cơ bản openid, email, profile để tránh bị Google chặn xác minh)
  router.get('/auth/google/login', (req, res) => {
    try {
      res.redirect(classroomService.getAuthUrl(setOAuthState(res, 'login'), callbackUri(req), ['openid', 'email', 'profile']));
    } catch (err) {
      errorPage(res, 'Lỗi kết nối Google:', err);
    }
  });

  // 2. Callback OAuth2 từ Google
  router.get('/auth/google/callback', async (req, res) => {
    const kind = takeOAuthState(req, res);
    const { code, error } = req.query;
    if (error) return loginError(res, String(error));
    if (!kind) return loginError(res, 'Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ, vui lòng thử lại.');
    if (typeof code !== 'string' || !code) return res.status(400).send('Thiếu mã xác thực (code)');

    try {
      const tokenData = await classroomService.exchangeCode(code, callbackUri(req));
      const userInfo = await classroomService.getUserInfo(tokenData.access_token);
      const email = String(userInfo.email || '').trim().toLowerCase();
      if (!email || userInfo.verified_email === false) {
        return loginError(res, 'Tài khoản Google chưa có email đã xác minh.');
      }
      const matches = usersByEmail.all(email);
      if (matches.length > 1) {
        return loginError(res, 'Email Google này gắn với nhiều tài khoản, liên hệ quản trị viên.');
      }

      // Luồng ĐĂNG NHẬP / ĐĂNG KÝ BẰNG GOOGLE
      if (kind === 'login') {
        let user = matches[0] ?? null;
        if (!user) {
          if (settings && !settings.allowRegister) return loginError(res, 'Lớp đang tạm khóa đăng ký mới');
          const rawPrefix = email.split('@')[0].replace(/[^A-Za-z0-9_]/g, '');
          let finalUsername = rawPrefix.slice(0, 20) || 'student';
          let count = 1;
          while (db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(finalUsername)) {
            finalUsername = `${rawPrefix.slice(0, 16) || 'student'}_${count++}`;
          }
          const { hash, salt } = hashPassword(crypto.randomBytes(18).toString('base64url'));
          const insertInfo = db.prepare(`
            INSERT INTO users (username, pass_hash, salt, role, full_name, avatar, email, created_at)
            VALUES (?, ?, ?, 'student', ?, ?, ?, ?)
          `).run(finalUsername, hash, salt, userInfo.name || '', userInfo.picture || '', email, Date.now());
          user = { id: Number(insertInfo.lastInsertRowid), username: finalUsername, role: 'student', locked: 0 };
        }
        if (user.locked) return loginError(res, 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.');

        saveGoogleTokens(user.id, email, tokenData);
        if (userInfo.name || userInfo.picture) {
          db.prepare(`
            UPDATE users
            SET full_name = CASE WHEN full_name = '' THEN ? ELSE full_name END,
                avatar = CASE WHEN avatar = '' THEN ? ELSE avatar END
            WHERE id = ?
          `).run(userInfo.name || '', userInfo.picture || '', user.id);
        }
        auth.startSession(res, user.id);
        return res.redirect('/#/home');
      }

      // Luồng KẾT NỐI Google Classroom: chỉ cho tài khoản đang đăng nhập (cookie phiên), không tin tham số URL
      const userId = req.user?.id;
      if (!userId) return loginError(res, 'Vui lòng đăng nhập trước khi kết nối Google');
      if (matches[0] && matches[0].id !== userId) {
        return res.redirect('/#/profile?error=' + encodeURIComponent('Email Google này đã gắn với tài khoản khác.'));
      }
      saveGoogleTokens(userId, email, tokenData);

      // Đồng bộ email Google vào bảng users (nếu tài khoản chưa có email hoặc email rỗng)
      // Đồng thời cập nhật họ tên và avatar từ Google nếu tài khoản chưa có
      db.prepare(`
        UPDATE users
        SET email = CASE WHEN (email IS NULL OR email = '') THEN ? ELSE email END,
            full_name = CASE WHEN (full_name IS NULL OR full_name = '') THEN ? ELSE full_name END,
            avatar = CASE WHEN (avatar IS NULL OR avatar = '') THEN ? ELSE avatar END
        WHERE id = ?
      `).run(email, userInfo.name || '', userInfo.picture || '', userId);

      if (req.user.role === 'admin' || req.user.role === 'teacher') {
        res.redirect('/admin.html#/classes?connected=1');
      } else {
        res.redirect('/#/profile?connected=1');
      }
    } catch (err) {
      errorPage(res, 'Lỗi kết nối Google Classroom:', err);
    }
  });

  // 3. Trạng thái kết nối Google
  router.get('/classroom/status', requireUser, (req, res) => {
    const row = db.prepare('SELECT email, updated_at, expires_at FROM google_tokens WHERE user_id = ?').get(req.user.id);
    
    // Kiểm tra xem sinh viên có học lớp chính quy nào liên kết với Google Classroom không
    const requiresGoogle = req.user.role === 'teacher' || req.user.role === 'admin'
      ? true
      : Boolean(db.prepare(`
          SELECT 1 FROM classroom_students cs
          JOIN classrooms c ON c.id = cs.classroom_id
          WHERE cs.user_id = ?
            AND (c.is_community = 0 OR c.is_community IS NULL)
            AND (cs.status = 'approved' OR cs.status IS NULL)
            AND c.google_course_id IS NOT NULL AND c.google_course_id != ''
          LIMIT 1
        `).get(req.user.id));

    if (!row) {
      return res.json({ connected: false, requiresGoogle });
    }
    res.json({
      connected: true,
      email: row.email,
      updatedAt: row.updated_at,
      expired: row.expires_at < Date.now(),
      requiresGoogle,
    });
  });

  // 4. Ngắt kết nối Google
  router.delete('/classroom/disconnect', requireUser, (req, res) => {
    db.prepare('DELETE FROM google_tokens WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });

  // 5. Lấy danh sách Lớp học từ Google Classroom
  router.get('/classroom/google-courses', requireTeacher, async (req, res) => {
    try {
      const courses = await classroomService.listCourses(req.user.id);
      res.json(courses);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 6. Lấy danh sách Bài tập từ Google Classroom
  router.get('/classroom/google-courses/:courseId/coursework', requireTeacher, async (req, res) => {
    try {
      const coursework = await classroomService.listCourseWork(req.user.id, req.params.courseId);
      res.json(coursework);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // QUẢN LÝ LỚP HỌC (MINIJUDGE CLASSROOMS)
  // ==========================================

  // Lấy danh sách các lớp mình phụ trách: giảng viên chính, đồng quản trị, trợ giảng (Admin thấy tất cả).
  // Sinh viên không trợ giảng lớp nào nhận danh sách rỗng.
  router.get('/classes', requireUser, (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const rows = isAdmin
      ? db.prepare(`
          SELECT c.*, u.full_name as teacher_name, u.username as teacher_username,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND (status = 'approved' OR status IS NULL)) as student_count,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND status = 'pending') as pending_count,
                 (SELECT count(1) FROM classroom_assignments WHERE classroom_id = c.id) as assignment_count
          FROM classrooms c
          JOIN users u ON u.id = c.teacher_id
          ORDER BY c.created_at DESC
        `).all()
      : db.prepare(`
          SELECT c.*, u.full_name as teacher_name, u.username as teacher_username,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND (status = 'approved' OR status IS NULL)) as student_count,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND status = 'pending') as pending_count,
                 (SELECT count(1) FROM classroom_assignments WHERE classroom_id = c.id) as assignment_count
          FROM classrooms c
          JOIN users u ON u.id = c.teacher_id
          WHERE c.id IN (SELECT classroom_id FROM class_staff WHERE user_id = ?)
          ORDER BY c.created_at DESC
        `).all(req.user.id);

    /* Bỏ lớp mà quyền đã mất hiệu lực (vd. bị hạ xuống Sinh viên, hoặc trợ giảng mà đang là SV của lớp). */
    res.json(
      rows
        .map((c) => {
          const role = classRole(c, req.user);
          if (!role) return null;
          const myKind = role === 'admin' ? 'admin_readonly' : role;
          const pendingRequests = Number(c.pending_count || 0);
          const stuckCount = computeSupportQueue(c.id, role).length;
          return {
            ...c,
            my_role: role,
            myKind,
            teacherName: c.teacher_name || c.teacher_username || '',
            pendingRequests,
            stuckCount,
          };
        })
        .filter(Boolean),
    );
  });

  // Tạo lớp học mới (hoặc nhập từ Google Classroom)
  router.post('/classes', requireTeacher, (req, res) => {
    if (req.user.role !== 'teacher') return res.status(403).json({ error: 'Chỉ Giảng viên mới tạo được lớp' });
    const { name, semester, subject, googleCourseId } = req.body || {};
    if (!name || !name.trim()) return res.status(400).json({ error: 'Tên lớp học không được để trống' });

    // Tạo mã lớp ngẫu nhiên ngắn gọn (VD: KTLT-7A9B)
    const codePrefix = (subject ? subject.slice(0, 4).toUpperCase().replace(/[^A-Z0-9]/g, '') : 'LOP') || 'LOP';
    const randomSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const classCode = `${codePrefix}-${randomSuffix}`;
    const isCommunity = req.user.role === 'admin' && Boolean(req.body?.isCommunity) ? 1 : 0;

    try {
      const ins = db.prepare(`
        INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, google_course_id, is_community, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(name.trim(), req.user.id, classCode, (semester || '').trim(), (subject || '').trim(), googleCourseId || null, isCommunity, Date.now());

      const created = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(ins.lastInsertRowid);
      res.json({ ok: true, classroom: created });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Chi tiết 1 lớp học (Kèm danh sách sinh viên & bài tập)
  router.get('/classes/:id', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });

    if (!can('view', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }

    // Danh sách sinh viên (đã được duyệt)
    const students = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.avatar, u.last_seen, cs.joined_at, cs.status,
             (SELECT count(distinct problem_id) FROM submissions WHERE user_id = u.id AND verdict = 'AC') as solved_count,
             (SELECT count(1) FROM submissions WHERE user_id = u.id) as total_subs
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      ORDER BY u.username ASC
    `).all(classId);

    // Danh sách yêu cầu chờ duyệt
    const pendingRequests = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.avatar, cs.requested_at
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ? AND cs.status = 'pending'
      ORDER BY cs.requested_at ASC
    `).all(classId);

    // Danh sách bài tập được giao
    const assignments = db.prepare(`
      SELECT ca.*
      FROM classroom_assignments ca
      WHERE ca.classroom_id = ?
      ORDER BY ca.created_at ASC
    `).all(classId);

    res.json({
      classroom: cls,
      students,
      pendingRequests,
      assignments,
      managers: listManagers(cls),
      perms: permsOf(cls, req.user),
      myRole: classRole(cls, req.user)
    });
  });

  /* Thêm người phụ trách lớp:
   *   kind 'co' — MỜI đồng quản trị (chỉ giảng viên chính), người được mời phải là Giảng viên; lời mời ở trạng
   *               thái 'pending' và chỉ có hiệu lực khi người đó bấm Đồng ý.
   *   kind 'ta' — giao trợ giảng (giảng viên chính hoặc đồng quản trị), Giảng viên hoặc Sinh viên — kể cả sinh viên
   *               của chính lớp này; có hiệu lực ngay, vai trò tài khoản không đổi. */
  router.post('/classes/:id/co-managers', requireTeacher, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const kind = req.body?.kind === 'ta' ? 'ta' : 'co';
    if (!can(kind === 'co' ? 'editCo' : 'editTa', cls, req.user)) {
      return res.status(403).json({ error: kind === 'co' ? 'Chỉ giảng viên chính mới mời được đồng quản trị' : 'Chỉ giảng viên chính hoặc đồng quản trị mới giao được trợ giảng' });
    }
    const username = String(req.body?.username ?? '').trim();
    if (!username) return res.status(400).json({ error: 'Nhập tên đăng nhập' });
    const user = db.prepare('SELECT id, username, role, locked FROM users WHERE username = ? COLLATE NOCASE').get(username);
    if (!user) return res.status(404).json({ error: `Không có tài khoản "${username}"` });
    if (user.locked) return res.status(400).json({ error: 'Tài khoản này đang bị khóa' });
    if (user.id === cls.teacher_id) return res.status(400).json({ error: 'Đây là giảng viên chính của lớp' });
    if (user.role === 'admin') return res.status(400).json({ error: 'Không giao quyền trong lớp cho tài khoản Admin' });
    if (kind === 'co' && user.role !== 'teacher') return res.status(400).json({ error: 'Đồng quản trị phải là tài khoản Giảng viên — sinh viên chỉ làm trợ giảng được' });
    const existing = staffRow.get(cls.id, user.id);
    /* Đồng quản trị đã nhận lời thì chỉ giảng viên chính đổi được loại. */
    if (existing?.kind === 'co' && existing.status === 'active' && !can('editCo', cls, req.user)) {
      return res.status(403).json({ error: 'Người này là đồng quản trị — chỉ giảng viên chính đổi được' });
    }
    const status = kind === 'co' ? (existing?.kind === 'co' && existing.status === 'active' ? 'active' : 'pending') : 'active';
    db.prepare(`INSERT INTO classroom_teachers (classroom_id, user_id, added_at, kind, status) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(classroom_id, user_id) DO UPDATE SET kind = excluded.kind, status = excluded.status`).run(cls.id, user.id, Date.now(), kind, status);

    if (user.id !== req.user.id) {
      const now = Date.now();
      const actorName = req.user.fullName || req.user.username;
      const notifTitle =
        kind === 'co'
          ? `${actorName} mời bạn đồng quản lý lớp ${cls.name}`
          : `${actorName} đã giao bạn làm Trợ giảng lớp ${cls.name}`;
      const notifBody =
        kind === 'co'
          ? `Vào Quản trị → Lớp học của tôi để chấp nhận hoặc từ chối lời mời (${cls.class_code}).`
          : `Mở Quản trị → Lớp trợ giảng để hỗ trợ Hàng đợi code và duyệt sinh viên (${cls.class_code}).`;
      db.prepare(`
        INSERT INTO notifications (user_id, type, actor_id, ref_id, title, body, link_hash, read_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, '#/classes', NULL, ?)
      `).run(user.id, kind === 'co' ? 'class_co_invite' : 'class_ta_assign', req.user.id, String(cls.id), notifTitle, notifBody, now);
    }

    res.json({ ok: true, invited: status === 'pending', managers: listManagers(cls) });
  });

  /* Lời mời làm đồng quản trị đang chờ mình trả lời. */
  router.get('/my-class-invites', requireUser, (req, res) => {
    res.json(db.prepare(`
      SELECT c.id, c.name, c.class_code, u.full_name AS owner_name, u.username AS owner_username, ct.added_at
      FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id JOIN users u ON u.id = c.teacher_id
      WHERE ct.user_id = ? AND ct.kind = 'co' AND ct.status = 'pending'
      ORDER BY ct.added_at DESC`).all(req.user.id));
  });

  router.post('/classes/:id/invite/:answer', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const row = staffRow.get(cls.id, req.user.id);
    if (!row || row.kind !== 'co' || row.status !== 'pending') return res.status(404).json({ error: 'Không có lời mời nào cho bạn ở lớp này' });
    if (req.params.answer === 'accept') {
      if (req.user.role !== 'teacher') return res.status(403).json({ error: 'Chỉ tài khoản Giảng viên mới nhận làm đồng quản trị' });
      db.prepare("UPDATE classroom_teachers SET status = 'active' WHERE classroom_id = ? AND user_id = ?").run(cls.id, req.user.id);
      return res.json({ ok: true, accepted: true });
    }
    if (req.params.answer === 'decline') {
      db.prepare('DELETE FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?').run(cls.id, req.user.id);
      return res.json({ ok: true, accepted: false });
    }
    res.status(400).json({ error: 'Trả lời không hợp lệ' });
  });

  /* Bài nộp của sinh viên trong lớp — cho người được xem lớp (Admin, GV chính, đồng quản trị, trợ giảng).
   * Chỉ có kết quả chấm (verdict, số test qua, thời gian), KHÔNG có điểm số. */
  const classSubmissionCols = `s.id, s.user_id, u.username, u.full_name, s.problem_id, s.verdict, s.time_ms, s.memory_kb,
    s.tests_passed, s.test_count, COALESCE(s.lang, 'c') AS lang, s.created_at`;
  const inClass = `s.user_id IN (SELECT user_id FROM classroom_students WHERE classroom_id = ? AND (status = 'approved' OR status IS NULL))`;
  function hiddenProblemIdsForTa(classId) {
    const pids = new Set();
    const timedRows = db.prepare(`
      SELECT problem_set_id FROM classroom_assignments
      WHERE classroom_id = ? AND is_timed = 1
    `).all(classId);
    for (const r of timedRows) {
      if (!r.problem_set_id) continue;
      if (catalog?.problemMap?.has(r.problem_set_id)) pids.add(r.problem_set_id);
      try {
        const pset = db.prepare('SELECT data FROM problem_sets WHERE id = ?').get(r.problem_set_id);
        if (pset) {
          const d = JSON.parse(pset.data);
          for (const p of d.problems || []) pids.add(p);
        }
      } catch {}
    }
    try {
      const contestRows = db.prepare('SELECT id, settings FROM contests').all();
      for (const c of contestRows) {
        const st = JSON.parse(c.settings || '{}');
        if (Array.isArray(st.classIds) && st.classIds.some((id) => Number(id) === Number(classId))) {
          for (const cp of db.prepare('SELECT problem_id FROM contest_problems WHERE contest_id = ?').all(c.id)) {
            pids.add(cp.problem_id);
          }
        }
      }
    } catch {}
    return pids;
  }

  function activeAssignmentProblemIds(classId) {
    const now = Date.now();
    const rows = db.prepare(`
      SELECT problem_set_id FROM classroom_assignments
      WHERE classroom_id = ?
        AND (end_at IS NULL OR end_at > ?)
    `).all(classId, now);
    const pids = new Set();
    for (const r of rows) {
      if (!r.problem_set_id) continue;
      if (catalog?.problemMap?.has(r.problem_set_id)) pids.add(r.problem_set_id);
      try {
        const pset = db.prepare('SELECT data FROM problem_sets WHERE id = ?').get(r.problem_set_id);
        if (pset) {
          const d = JSON.parse(pset.data);
          for (const p of d.problems || []) pids.add(p);
        } else {
          pids.add(r.problem_set_id);
        }
      } catch {}
    }
    return pids;
  }

  function computeSupportQueue(classId, viewerRole = 'owner') {
    const activePids = activeAssignmentProblemIds(classId);
    if (!activePids.size) return [];
    const lockedPids = viewerRole === 'ta' ? hiddenProblemIdsForTa(classId) : new Set();
    const allowedPids = [...activePids].filter((p) => !lockedPids.has(p));
    if (!allowedPids.length) return [];

    const since = Date.now() - 14 * 86_400_000;
    const placeholders = allowedPids.map(() => '?').join(',');
    const subs = db.prepare(`
      SELECT s.id, s.user_id, u.username, u.full_name, s.problem_id, s.verdict, s.created_at
      FROM submissions s
      JOIN users u ON u.id = s.user_id
      JOIN classroom_students cs ON cs.user_id = s.user_id AND cs.classroom_id = ?
      WHERE (cs.status = 'approved' OR cs.status IS NULL)
        AND s.problem_id IN (${placeholders})
        AND s.verdict NOT IN ('PENDING', 'IE')
        ${viewerRole === 'ta' ? 'AND s.contest_id IS NULL' : ''}
        AND NOT EXISTS (
          SELECT 1 FROM submissions s2
          WHERE s2.user_id = s.user_id AND s2.problem_id = s.problem_id AND s2.verdict = 'AC'
        )
      ORDER BY s.created_at DESC, s.id DESC
    `).all(classId, ...allowedPids);

    const groups = new Map();
    for (const s of subs) {
      const key = `${s.user_id}:${s.problem_id}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          userId: s.user_id,
          username: s.username,
          fullName: s.full_name || '',
          problemId: s.problem_id,
          problemTitle: catalog?.problemMap?.get(s.problem_id)?.title || s.problem_id,
          failCount: 0,
          consecutiveNonAc: 0,
          recentUnresolved: 0,
          streakBroken: false,
          lastVerdict: s.verdict,
          lastSubId: s.id,
          lastAt: s.created_at,
        };
        groups.set(key, g);
      }
      g.failCount += 1;
      if (s.created_at >= since) {
        g.recentUnresolved += 1;
        if (!g.streakBroken && s.verdict !== 'AC') {
          g.consecutiveNonAc += 1;
        } else {
          g.streakBroken = true;
        }
      }
    }

    return [...groups.values()]
      .filter((g) => g.consecutiveNonAc >= 2 || g.recentUnresolved >= 3)
      .map(({ consecutiveNonAc, recentUnresolved, streakBroken, ...item }) => item)
      .sort((a, b) => b.lastAt - a.lastAt || b.lastSubId - a.lastSubId);
  }

  router.get('/classes/:id/support-queue', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const role = classRole(cls, req.user);
    if (!role || !CAN.view.includes(role)) {
      return res.status(403).json({ error: 'Bạn không phụ trách lớp này' });
    }
    res.json({ items: computeSupportQueue(cls.id, role) });
  });

  router.get('/classes/:id/submissions', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const role = classRole(cls, req.user);
    if (!role || !CAN.view.includes(role)) return res.status(403).json({ error: 'Bạn không phụ trách lớp này' });
    const where = [inClass];
    const args = [cls.id];
    if (role === 'ta') where.push('s.contest_id IS NULL');
    const student = String(req.query.student ?? '').trim().slice(0, 40);
    const problem = String(req.query.problem ?? '').trim().slice(0, 40);
    if (student) where.push('(u.username LIKE ? OR u.full_name LIKE ?)') && args.push(`%${student}%`, `%${student}%`);
    if (problem) where.push('s.problem_id LIKE ?') && args.push(`%${problem}%`);
    if (['AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'IE'].includes(req.query.verdict)) where.push('s.verdict = ?') && args.push(req.query.verdict);
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
    let subs = db.prepare(`SELECT ${classSubmissionCols}, s.contest_id FROM submissions s JOIN users u ON u.id = s.user_id
      WHERE ${where.join(' AND ')} ORDER BY s.id DESC LIMIT ${limit}`).all(...args);
    if (role === 'ta') {
      const lockedPids = hiddenProblemIdsForTa(cls.id);
      if (lockedPids.size) subs = subs.filter((s) => !lockedPids.has(s.problem_id));
    }
    res.json(subs);
  });

  router.get('/classes/:id/submissions/:subId', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const role = classRole(cls, req.user);
    if (!role || !CAN.view.includes(role)) return res.status(403).json({ error: 'Bạn không phụ trách lớp này' });
    const sub = db.prepare(`SELECT ${classSubmissionCols}, s.contest_id, s.source, s.compile_log, s.tests_json, s.fail_output
      FROM submissions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND ${inClass}`).get(Number(req.params.subId), cls.id);
    if (!sub) return res.status(404).json({ error: 'Không tìm thấy bài nộp của sinh viên lớp này' });
    if (role === 'ta') {
      const lockedPids = hiddenProblemIdsForTa(cls.id);
      if (sub.contest_id != null || lockedPids.has(sub.problem_id)) {
        return res.status(403).json({ error: 'Bài kiểm tra / kỳ thi được bảo mật, trợ giảng không có quyền xem bài nộp này' });
      }
    }
    let tests = [];
    try { tests = JSON.parse(sub.tests_json || '[]'); } catch {}
    delete sub.tests_json;
    res.json({ ...sub, tests });
  });

  router.get('/classes/:id/contests', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('grades', cls, req.user)) return res.status(403).json({ error: 'Bạn không có quyền xem kỳ thi của lớp này' });
    const now = Date.now();
    const rows = db.prepare('SELECT * FROM contests ORDER BY start_at DESC, id DESC').all();
    const matched = [];
    for (const row of rows) {
      let st = {};
      try { st = JSON.parse(row.settings || '{}'); } catch {}
      const cids = Array.isArray(st.classIds) ? st.classIds.map(Number) : [];
      if (!cids.includes(cls.id)) continue;
      const phase = row.status !== 'published' ? 'draft' : now < row.start_at ? 'upcoming' : now < row.end_at ? 'running' : 'ended';
      const problemCount = db.prepare('SELECT COUNT(*) AS n FROM contest_problems WHERE contest_id = ?').get(row.id).n;
      const participants = db.prepare('SELECT COUNT(*) AS n FROM contest_participants WHERE contest_id = ?').get(row.id).n;
      const subsCount = db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE contest_id = ?').get(row.id).n;
      matched.push({
        id: row.id,
        title: row.title,
        startAt: row.start_at,
        endAt: row.end_at,
        status: row.status,
        visibility: row.visibility || (row.status === 'published' ? 'public' : 'draft'),
        phase,
        problemCount,
        participants,
        submissions: subsCount,
      });
    }
    res.json(matched);
  });

  /* Khối bài để giao cho lớp: khối của giảng viên chính, hoặc khối/khóa đã gắn vào lớp này. */
  router.get('/classes/:id/assignable-sets', requireUser, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('assist', cls, req.user)) return res.status(403).json({ error: 'Bạn không phụ trách lớp này' });
    let meta = {};
    try {
      meta = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'course_meta'").get()?.value || '{}');
    } catch {}
    const owner = db.prepare('SELECT username, role FROM users WHERE id = ?').get(cls.teacher_id);
    const sets = db.prepare('SELECT data FROM problem_sets ORDER BY position, id').all().map((r) => JSON.parse(r.data));
    const mine = (s) => {
      if (req.user.role === 'admin' || owner?.role === 'admin') return true;
      if (Array.isArray(s.classIds) && s.classIds.map(Number).includes(cls.id)) return true;
      const courseCids = s.group && meta[s.group]?.classIds;
      if (Array.isArray(courseCids) && courseCids.map(Number).includes(cls.id)) return true;
      const by = (s.group && meta[s.group]?.ownerUsername) || s.ownerUsername || 'tugle07';
      return by.toLowerCase() === String(owner?.username || '').toLowerCase();
    };
    res.json(sets.filter(mine).map((s) => ({ id: s.id, title: s.title, problems: s.problems || [], group: s.group || '' })));
  });

  router.delete('/classes/:id/co-managers/:userId', requireTeacher, (req, res) => {
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(Number(req.params.id));
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    const targetId = Number(req.params.userId);
    const row = staffRow.get(cls.id, targetId);
    /* Kiểm tra quyền trước, để người ngoài không dò được ai đang phụ trách lớp. */
    if (!row) return can('editTa', cls, req.user) ? res.status(404).json({ error: 'Người này không phụ trách lớp' }) : res.status(403).json({ error: 'Bạn không phân quyền được trong lớp này' });
    /* Gỡ đồng quản trị (kể cả lời mời đang chờ): chỉ giảng viên chính, hoặc đồng quản trị tự rời lớp.
     * Gỡ trợ giảng: giảng viên chính hoặc đồng quản trị. */
    const selfLeave = targetId === req.user.id;
    const allowed = row.kind === 'co' ? can('editCo', cls, req.user) || selfLeave : can('editTa', cls, req.user) || selfLeave;
    if (!allowed) return res.status(403).json({ error: row.kind === 'co' ? 'Chỉ giảng viên chính mới gỡ được đồng quản trị' : 'Chỉ giảng viên chính hoặc đồng quản trị mới gỡ được trợ giảng' });
    db.prepare('DELETE FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?').run(cls.id, targetId);
    res.json({ ok: true, managers: listManagers(cls) });
  });

  // Xóa lớp học
  router.delete('/classes/:id', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('deleteClass', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền xóa lớp này' });
    }

    db.prepare('DELETE FROM classrooms WHERE id = ?').run(classId);
    res.json({ ok: true });
  });

  // Chuyển giao quyền sở hữu lớp (GV chính → đồng quản trị đang hoạt động)
  router.post('/classes/:id/transfer', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (classRole(cls, req.user) !== 'owner') {
      return res.status(403).json({ error: 'Chỉ giảng viên chính mới chuyển giao được quyền sở hữu lớp' });
    }
    const targetUserId = Number(req.body?.targetUserId);
    if (!targetUserId) return res.status(400).json({ error: 'Chưa chọn người nhận chuyển giao' });
    if (targetUserId === req.user.id) return res.status(400).json({ error: 'Bạn đã là giảng viên chính của lớp' });

    const targetUser = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetUserId);
    if (!targetUser || targetUser.role !== 'teacher') {
      return res.status(400).json({ error: 'Người nhận phải là tài khoản Giảng viên' });
    }

    const coStaff = db.prepare("SELECT 1 FROM classroom_teachers WHERE classroom_id = ? AND user_id = ? AND kind = 'co' AND status = 'active'").get(classId, targetUserId);
    if (!coStaff) {
      return res.status(400).json({ error: 'Người nhận phải là đồng quản trị đang hoạt động trong lớp' });
    }

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE classrooms SET teacher_id = ? WHERE id = ?').run(targetUserId, classId);
      db.prepare('DELETE FROM classroom_teachers WHERE classroom_id = ? AND user_id = ?').run(classId, targetUserId);
      db.prepare("INSERT OR REPLACE INTO classroom_teachers (classroom_id, user_id, kind, status, added_at) VALUES (?, ?, 'co', 'active', ?)").run(classId, req.user.id, Date.now());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true, newOwner: targetUser.username, managers: listManagers(cls) });
  });

  // Nhập danh sách sinh viên hàng loạt & Tự sinh mật khẩu
  router.post('/classes/:id/students/import', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('manage', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }

    const { students = [], passwordPattern = 'dob', customPassword = '' } = req.body || {};
    if (!Array.isArray(students) || !students.length) {
      return res.status(400).json({ error: 'Danh sách sinh viên rỗng' });
    }

    let createdCount = 0;
    let existingCount = 0;
    const accountList = [];

    const insertUser = db.prepare(`
      INSERT INTO users (username, pass_hash, salt, created_at, role, full_name, locked, avatar, must_change_pw)
      VALUES (?, ?, ?, ?, 'student', ?, 0, '', 1)
    `);
    const linkStudent = db.prepare(`
      INSERT OR IGNORE INTO classroom_students (classroom_id, user_id, joined_at)
      VALUES (?, ?, ?)
    `);

    for (const s of students) {
      const mssv = (s.mssv || s.username || '').toString().trim().toLowerCase();
      const fullName = (s.fullName || s.name || '').toString().trim();
      const dob = (s.dob || s.birthday || '').toString().trim(); // Ngày sinh dạng dd/mm/yyyy hoặc ddmmyyyy

      if (!mssv) continue;

      // Xác định mật khẩu mặc định theo chuẩn chọn của Giảng viên
      let defaultPassword = '';
      if (passwordPattern === 'mssv') {
        defaultPassword = mssv;
      } else if (passwordPattern === 'custom') {
        defaultPassword = customPassword || '123456';
      } else {
        // Chuẩn ngày sinh ddmmyyyy: làm sạch dấu / - .
        const cleanDob = dob.replace(/[^0-9]/g, '');
        defaultPassword = cleanDob.length === 8 ? cleanDob : `${mssv}@utc2`;
      }

      // Kiểm tra user đã tồn tại chưa
      let user = db.prepare('SELECT id, username, full_name FROM users WHERE username = ? COLLATE NOCASE').get(mssv);
      if (!user) {
        const { hash, salt } = hashPassword(defaultPassword);
        const ins = insertUser.run(mssv, hash, salt, Date.now(), fullName);
        user = { id: ins.lastInsertRowid, username: mssv, full_name: fullName };
        createdCount++;
      } else {
        existingCount++;
      }

      // Gán vào lớp
      linkStudent.run(classId, user.id, Date.now());

      accountList.push({
        mssv: user.username,
        fullName: user.full_name || fullName,
        password: defaultPassword
      });
    }

    res.json({
      ok: true,
      createdCount,
      existingCount,
      totalClassStudents: db.prepare('SELECT count(1) as c FROM classroom_students WHERE classroom_id = ?').get(classId).c,
      accountList
    });
  });

  // Gỡ sinh viên khỏi lớp (Giảng viên chính hoặc Đồng quản trị)
  router.delete('/classes/:id/students/:userId', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('manage', cls, req.user)) {
      return res.status(403).json({ error: 'Chỉ giảng viên chính hoặc đồng quản trị mới gỡ được sinh viên' });
    }
    const member = db.prepare('SELECT 1 FROM classroom_students WHERE classroom_id = ? AND user_id = ?').get(classId, targetUserId);
    if (!member) return res.status(404).json({ error: 'Sinh viên không thuộc lớp này' });

    db.prepare('DELETE FROM classroom_students WHERE classroom_id = ? AND user_id = ?').run(classId, targetUserId);
    db.prepare("DELETE FROM classroom_teachers WHERE classroom_id = ? AND user_id = ? AND kind = 'ta'").run(classId, targetUserId);
    res.json({ ok: true });
  });

  // Giao bài tập hoặc Bài kiểm tra tính giờ cho Lớp
  router.post('/classes/:id/assignments', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('assist', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }

    const {
      title,
      problemSetId,
      deadline,
      googleCourseworkId,
      isTimed,
      durationMinutes,
      startAt,
      endAt,
      hideSolutions
    } = req.body || {};
    if (!title || !problemSetId) return res.status(400).json({ error: 'Vui lòng nhập tên bài và chọn Khối bài tập' });

    try {
      const ins = db.prepare(`
        INSERT INTO classroom_assignments (
          classroom_id, title, problem_set_id, deadline,
          is_timed, duration_minutes, start_at, end_at, hide_solutions,
          google_coursework_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        classId,
        title.trim(),
        problemSetId,
        deadline ? Number(deadline) : null,
        isTimed ? 1 : 0,
        Number(durationMinutes) || 45,
        startAt ? Number(startAt) : null,
        endAt ? Number(endAt) : null,
        hideSolutions === false ? 0 : 1,
        googleCourseworkId || null,
        Date.now()
      );

      res.json({ ok: true, assignmentId: ins.lastInsertRowid });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Sửa bài đã giao (Giảng viên chính, đồng quản trị hoặc trợ giảng)
  router.put('/classes/:id/assignments/:assignId', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const assignId = Number(req.params.assignId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('assist', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền sửa bài tập lớp này' });
    }
    const assign = db.prepare('SELECT * FROM classroom_assignments WHERE id = ? AND classroom_id = ?').get(assignId, classId);
    if (!assign) return res.status(404).json({ error: 'Không tìm thấy bài tập đã giao' });

    const {
      title,
      problemSetId,
      deadline,
      isTimed,
      durationMinutes,
      startAt,
      endAt,
      hideSolutions
    } = req.body || {};

    const updates = [];
    const params = [];
    if (typeof title === 'string' && title.trim()) { updates.push('title = ?'); params.push(title.trim()); }
    if (problemSetId !== undefined) { updates.push('problem_set_id = ?'); params.push(problemSetId); }
    if (deadline !== undefined) { updates.push('deadline = ?'); params.push(deadline ? Number(deadline) : null); }
    if (isTimed !== undefined) { updates.push('is_timed = ?'); params.push(isTimed ? 1 : 0); }
    if (durationMinutes !== undefined) { updates.push('duration_minutes = ?'); params.push(Number(durationMinutes) || 45); }
    if (startAt !== undefined) { updates.push('start_at = ?'); params.push(startAt ? Number(startAt) : null); }
    if (endAt !== undefined) { updates.push('end_at = ?'); params.push(endAt ? Number(endAt) : null); }
    if (hideSolutions !== undefined) { updates.push('hide_solutions = ?'); params.push(hideSolutions ? 1 : 0); }

    if (!updates.length) return res.status(400).json({ error: 'Không có dữ liệu cần sửa' });
    params.push(assignId);
    db.prepare(`UPDATE classroom_assignments SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    const updated = db.prepare('SELECT * FROM classroom_assignments WHERE id = ?').get(assignId);
    res.json({ ok: true, assignment: updated });
  });

  // Xóa bài đã giao (Giảng viên chính hoặc đồng quản trị)
  router.delete('/classes/:id/assignments/:assignId', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const assignId = Number(req.params.assignId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('manage', cls, req.user)) {
      return res.status(403).json({ error: 'Chỉ giảng viên chính hoặc đồng quản trị mới xóa được bài đã giao' });
    }
    const assign = db.prepare('SELECT * FROM classroom_assignments WHERE id = ? AND classroom_id = ?').get(assignId, classId);
    if (!assign) return res.status(404).json({ error: 'Không tìm thấy bài tập đã giao' });

    db.prepare('DELETE FROM student_assignment_timers WHERE assignment_id = ?').run(assignId);
    db.prepare('DELETE FROM classroom_assignments WHERE id = ?').run(assignId);
    res.json({ ok: true });
  });

  // ==========================================
  // SINH VIÊN XIN VÀO LỚP & QUẢN LÝ LỚP HỌC
  // ==========================================

  // Sinh viên gửi yêu cầu tham gia lớp bằng mã lớp
  router.post('/classes/join', requireUser, (req, res) => {
    const { classCode } = req.body || {};
    if (!classCode || !classCode.trim()) return res.status(400).json({ error: 'Vui lòng nhập mã lớp' });

    const cls = db.prepare('SELECT * FROM classrooms WHERE class_code = ? COLLATE NOCASE').get(classCode.trim());
    if (!cls) return res.status(404).json({ error: 'Mã lớp không hợp lệ hoặc lớp không tồn tại' });

    if (cls.is_community) {
      return res.json({ ok: true, message: 'Lớp Cộng Đồng luôn mở tự do cho mọi thành viên luyện tập!' });
    }

    /* Giảng viên chính / đồng quản trị không xin vào làm sinh viên lớp mình. Trợ giảng thì được (vd. lớp trưởng). */
    if (cls.teacher_id === req.user.id || staffRow.get(cls.id, req.user.id)?.kind === 'co') {
      return res.status(400).json({ error: 'Bạn đang quản lý lớp này nên không xin vào làm sinh viên được' });
    }

    const existing = db.prepare('SELECT status FROM classroom_students WHERE classroom_id = ? AND user_id = ?').get(cls.id, req.user.id);
    if (existing) {
      if (existing.status === 'approved') return res.status(400).json({ error: 'Bạn đã là thành viên chính thức của lớp này' });
      if (existing.status === 'pending') return res.status(400).json({ error: 'Yêu cầu của bạn đang chờ Giảng viên phê duyệt' });
    }

    db.prepare(`
      INSERT INTO classroom_students (classroom_id, user_id, joined_at, status, requested_at)
      VALUES (?, ?, ?, 'pending', ?)
      ON CONFLICT(classroom_id, user_id) DO UPDATE SET status = 'pending', requested_at = ?
    `).run(cls.id, req.user.id, Date.now(), Date.now(), Date.now());

    res.json({ ok: true, message: `Đã gửi yêu cầu tham gia lớp "${cls.name}". Vui lòng chờ Giảng viên duyệt!` });
  });

  // Sinh viên lấy danh sách lớp của mình (cả đã duyệt & đang chờ)
  router.get('/my-classes', requireUser, (req, res) => {
    const rows = db.prepare(`
      SELECT c.id, c.name, c.class_code, c.subject, c.semester, c.is_community, cs.status, cs.joined_at, cs.requested_at,
             u.full_name as teacher_name, u.username as teacher_username,
             (SELECT count(1) FROM classroom_assignments WHERE classroom_id = c.id) as assignment_count
      FROM classroom_students cs
      JOIN classrooms c ON c.id = cs.classroom_id
      JOIN users u ON u.id = c.teacher_id
      WHERE cs.user_id = ?
      ORDER BY cs.joined_at DESC
    `).all(req.user.id);

    // Tiến độ mỗi lớp: số bài distinct đã AC / tổng bài distinct trong các khối được giao.
    const addProgress = (list) => {
      for (const r of list) {
        const sets = db.prepare('SELECT ps.data AS d FROM classroom_assignments ca LEFT JOIN problem_sets ps ON ps.id = ca.problem_set_id WHERE ca.classroom_id = ?').all(r.id);
        const ids = new Set();
        for (const s of sets) {
          try {
            const dd = typeof s.d === 'string' ? JSON.parse(s.d) : (s.d || {});
            (Array.isArray(dd.problems) ? dd.problems : []).forEach((p) => ids.add(p));
          } catch {}
        }
        r.totalCount = ids.size;
        r.solvedCount = 0;
        if (ids.size) {
          const arr = [...ids];
          const ph = arr.map(() => '?').join(',');
          r.solvedCount = db.prepare(`SELECT count(DISTINCT problem_id) AS c FROM submissions WHERE user_id = ? AND verdict = 'AC' AND problem_id IN (${ph})`).get(req.user.id, ...arr).c;
        }
      }
      return list;
    };

    const hasRegularApprovedClass = rows.some((r) => !r.is_community && (r.status === 'approved' || !r.status));

    // Nếu sinh viên CHƯA có lớp học chính quy: Tự động hiển thị Lớp Cộng Đồng
    if (!hasRegularApprovedClass) {
      const commClass = db.prepare(`
        SELECT c.id, c.name, c.class_code, c.subject, c.semester, 1 as is_community,
               'approved' as status, c.created_at as joined_at, null as requested_at,
               u.full_name as teacher_name, u.username as teacher_username,
               (SELECT count(1) FROM classroom_assignments WHERE classroom_id = c.id) as assignment_count
        FROM classrooms c
        JOIN users u ON u.id = c.teacher_id
        WHERE c.is_community = 1
        LIMIT 1
      `).get();

      if (commClass && !rows.some((r) => r.id === commClass.id)) {
        rows.push(commClass);
      }
    } else {
      // Đã có lớp chính quy: ẩn lớp cộng đồng để không bị lặp / rối
      return res.json(addProgress(rows.filter((r) => !r.is_community)));
    }

    res.json(addProgress(rows));
  });

  // Chi tiết lớp học cho học viên & giảng viên vào xem bài và làm bài
  router.get('/classes/:id/view', requireUser, (req, res) => {
    const rawId = req.params.id;
    const isNum = /^\d+$/.test(rawId);
    const cls = isNum
      ? db.prepare(`
          SELECT c.*, u.full_name as teacher_name, u.username as teacher_username,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND (status = 'approved' OR status IS NULL)) as student_count
          FROM classrooms c
          JOIN users u ON u.id = c.teacher_id
          WHERE c.id = ?
        `).get(Number(rawId))
      : db.prepare(`
          SELECT c.*, u.full_name as teacher_name, u.username as teacher_username,
                 (SELECT count(1) FROM classroom_students WHERE classroom_id = c.id AND (status = 'approved' OR status IS NULL)) as student_count
          FROM classrooms c
          JOIN users u ON u.id = c.teacher_id
          WHERE c.class_code = ? COLLATE NOCASE
        `).get(rawId);

    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });

    /* Người phụ trách lớp (kể cả trợ giảng) xem được trang lớp dù không phải sinh viên trong lớp. */
    const isTeacher = can('view', cls, req.user);
    let isStudent = false;

    if (!isTeacher) {
      if (cls.is_community) {
        isStudent = true;
      } else {
        const mem = db.prepare("SELECT * FROM classroom_students WHERE classroom_id = ? AND user_id = ? AND (status = 'approved' OR status IS NULL)").get(cls.id, req.user.id);
        if (!mem) {
          return res.status(403).json({ error: 'Bạn không có quyền truy cập lớp học này hoặc chưa được duyệt vào lớp' });
        }
        isStudent = true;
      }
    }

    const assignments = db.prepare(`
      SELECT ca.*, ps.data as problem_set_data
      FROM classroom_assignments ca
      LEFT JOIN problem_sets ps ON ps.id = ca.problem_set_id
      WHERE ca.classroom_id = ?
      ORDER BY ca.id ASC
    `).all(cls.id);

    const assignDetails = assignments.map(a => {
      let setData = {};
      try {
        setData = typeof a.problem_set_data === 'string' ? JSON.parse(a.problem_set_data) : (a.problem_set_data || {});
      } catch {}

      const rawProblems = Array.isArray(setData.problems) ? setData.problems : [];
      let solvedList = [];
      if (rawProblems.length) {
        const placeholders = rawProblems.map(() => '?').join(',');
        const rows = db.prepare(`
          SELECT distinct problem_id 
          FROM submissions 
          WHERE user_id = ? AND verdict = 'AC' AND problem_id IN (${placeholders})
        `).all(req.user.id, ...rawProblems);
        solvedList = rows.map(r => r.problem_id);
      }

      // Thông tin chi tiết từng bài
      const problemDetails = rawProblems.map(pId => {
        const pObj = catalog?.problemMap?.get ? catalog.problemMap.get(pId) : null;
        return {
          id: pId,
          title: pObj?.title || pId,
          difficulty: pObj?.difficulty || 'easy',
          isSolved: solvedList.includes(pId)
        };
      });

      let timer = null;
      if (a.is_timed) {
        const t = db.prepare('SELECT * FROM student_assignment_timers WHERE assignment_id = ? AND user_id = ?').get(a.id, req.user.id);
        if (t) {
          const now = Date.now();
          const durationMs = (a.duration_minutes || 45) * 60 * 1000;
          const expiresAt = t.started_at + durationMs;
          const remainingMs = Math.max(0, expiresAt - now);
          timer = {
            hasStarted: true,
            startedAt: t.started_at,
            remainingSeconds: Math.floor(remainingMs / 1000),
            isExpired: remainingMs <= 0
          };
        } else {
          timer = { hasStarted: false, durationMinutes: a.duration_minutes || 45 };
        }
      }

      return {
        id: a.id,
        title: a.title,
        problem_set_id: a.problem_set_id,
        deadline: a.deadline,
        is_timed: Boolean(a.is_timed),
        duration_minutes: a.duration_minutes,
        start_at: a.start_at,
        end_at: a.end_at,
        hide_solutions: Boolean(a.hide_solutions),
        setTitle: setData.title || a.problem_set_id,
        setDescription: setData.description || '',
        problems: problemDetails,
        solvedCount: solvedList.length,
        totalCount: rawProblems.length,
        timer
      };
    });

    res.json({
      classroom: cls,
      isTeacher,
      isStudent,
      assignments: assignDetails
    });
  });

  // Danh sách yêu cầu chờ duyệt của 1 lớp
  router.get('/classes/:id/requests', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('view', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    const requests = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.avatar, cs.requested_at
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ? AND cs.status = 'pending'
      ORDER BY cs.requested_at ASC
    `).all(classId);
    res.json(requests);
  });

  // Duyệt 1 sinh viên vào lớp
  router.post('/classes/:id/requests/:userId/approve', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('assist', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    db.prepare(`
      UPDATE classroom_students SET status = 'approved', approved_at = ?
      WHERE classroom_id = ? AND user_id = ?
    `).run(Date.now(), classId, targetUserId);

    db.prepare(`
      INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
      VALUES (?, 'approve_student', ?, ?, ?)
    `).run(req.user.id, String(targetUserId), `Duyệt sinh viên vào lớp ${cls.name}`, Date.now());

    res.json({ ok: true });
  });

  // Duyệt tất cả yêu cầu chờ duyệt
  router.post('/classes/:id/requests/approve-all', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('assist', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    const updated = db.prepare(`
      UPDATE classroom_students SET status = 'approved', approved_at = ?
      WHERE classroom_id = ? AND status = 'pending'
    `).run(Date.now(), classId);

    res.json({ ok: true, count: updated.changes });
  });

  // Từ chối 1 yêu cầu
  router.post('/classes/:id/requests/:userId/reject', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('assist', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    db.prepare(`
      DELETE FROM classroom_students WHERE classroom_id = ? AND user_id = ? AND status = 'pending'
    `).run(classId, targetUserId);

    res.json({ ok: true });
  });

  // Reset mật khẩu sinh viên trong lớp
  router.post('/classes/:id/students/:userId/reset-password', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('manage', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    const member = db.prepare('SELECT * FROM classroom_students WHERE classroom_id = ? AND user_id = ?').get(classId, targetUserId);
    if (!member) return res.status(404).json({ error: 'Sinh viên không thuộc lớp này' });

    const targetUser = db.prepare('SELECT id, username, full_name FROM users WHERE id = ?').get(targetUserId);
    if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy tài khoản người dùng' });

    const { pattern = 'dob', customPassword = '', dob = '' } = req.body || {};
    let newPassword = '';
    if (pattern === 'mssv') {
      newPassword = targetUser.username;
    } else if (pattern === 'custom') {
      newPassword = customPassword || '123456';
    } else {
      const cleanDob = (dob || '').replace(/[^0-9]/g, '');
      newPassword = cleanDob.length === 8 ? cleanDob : `${targetUser.username}@utc2`;
    }

    const { hash, salt } = hashPassword(newPassword);
    db.prepare('UPDATE users SET pass_hash = ?, salt = ?, must_change_pw = 1 WHERE id = ?').run(hash, salt, targetUserId);

    // Thu hồi session cũ để bắt buộc đăng nhập lại
    auth.endAllSessions(targetUserId);

    // Audit log
    db.prepare(`
      INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
      VALUES (?, 'reset_password', ?, ?, ?)
    `).run(req.user.id, String(targetUserId), `Reset mật khẩu sinh viên ${targetUser.username} (${pattern})`, Date.now());

    res.json({ ok: true, newPassword, username: targetUser.username });
  });

  // Dashboard thống kê chi tiết cho 1 lớp
  router.get('/classes/:id/dashboard', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('view', cls, req.user)) return res.status(403).json({ error: 'Quyền bị từ chối' });

    const students = db.prepare(`
      SELECT cs.user_id, u.username, u.full_name,
             (SELECT count(distinct problem_id) FROM submissions WHERE user_id = u.id AND verdict = 'AC') as solved,
             (SELECT count(1) FROM submissions WHERE user_id = u.id) as total_subs
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
    `).all(classId);

    const totalStudents = students.length;
    const activeStudents = students.filter(s => s.solved > 0).length;
    const idleStudents = totalStudents - activeStudents;
    const totalSubs = students.reduce((acc, s) => acc + (s.total_subs || 0), 0);
    const totalSolved = students.reduce((acc, s) => acc + (s.solved || 0), 0);

    const assignments = db.prepare(`
      SELECT ca.*,
             (SELECT count(distinct s.user_id) FROM submissions s 
              JOIN classroom_students cs ON cs.user_id = s.user_id AND cs.classroom_id = ca.classroom_id AND (cs.status = 'approved' OR cs.status IS NULL)
              WHERE s.verdict = 'AC' AND (s.problem_id = ca.problem_set_id OR s.problem_id IN (
                SELECT value FROM json_each((SELECT data FROM problem_sets WHERE id = ca.problem_set_id), '$.problems')
              ))
             ) as ac_students
      FROM classroom_assignments ca
      WHERE ca.classroom_id = ?
    `).all(classId);

    // Bài tập rớt nhiều nhất trong lớp
    const hardest = db.prepare(`
      SELECT s.problem_id, 
             count(1) as tries,
             count(case when s.verdict = 'AC' then 1 end) as acs
      FROM submissions s
      JOIN classroom_students cs ON cs.user_id = s.user_id AND cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      GROUP BY s.problem_id
      HAVING tries >= 2
      ORDER BY (cast(acs as float) / tries) ASC, tries DESC
      LIMIT 6
    `).all(classId);

    // Biểu đồ nộp bài 7 ngày qua của lớp
    const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;
    const dailySubs = db.prepare(`
      SELECT date(created_at/1000, 'unixepoch', '+7 hours') as day, count(1) as subs,
             count(case when verdict = 'AC' then 1 end) as acs
      FROM submissions s
      JOIN classroom_students cs ON cs.user_id = s.user_id AND cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      WHERE s.created_at >= ?
      GROUP BY day
      ORDER BY day ASC
    `).all(classId, sevenDaysAgo);

    res.json({
      classroom: cls,
      stats: {
        totalStudents,
        activeStudents,
        idleStudents,
        activeRate: totalStudents > 0 ? Math.round((activeStudents / totalStudents) * 100) : 0,
        assignmentCount: assignments.length,
        totalSubs,
        totalSolved
      },
      assignments,
      hardest,
      dailySubs
    });
  });

  // Bắt đầu làm bài kiểm tra tính giờ
  router.post('/assignments/:id/start-timer', requireUser, (req, res) => {
    const assignId = Number(req.params.id);
    const assign = db.prepare('SELECT * FROM classroom_assignments WHERE id = ?').get(assignId);
    if (!assign) return res.status(404).json({ error: 'Không tìm thấy bài tập' });

    // Kiểm tra sinh viên có trong lớp không
    const member = db.prepare("SELECT * FROM classroom_students WHERE classroom_id = ? AND user_id = ? AND (status = 'approved' OR status IS NULL)").get(assign.classroom_id, req.user.id);
    if (!member && req.user.role !== 'admin' && req.user.role !== 'teacher') {
      return res.status(403).json({ error: 'Bạn không thuộc lớp này' });
    }

    const now = Date.now();
    if (assign.start_at && now < assign.start_at) {
      return res.status(400).json({ error: `Bài kiểm tra chưa mở. Giờ mở: ${new Date(assign.start_at).toLocaleString('vi-VN')}` });
    }
    if (assign.end_at && now > assign.end_at) {
      return res.status(400).json({ error: 'Bài kiểm tra đã kết thúc' });
    }

    let timer = db.prepare('SELECT * FROM student_assignment_timers WHERE assignment_id = ? AND user_id = ?').get(assignId, req.user.id);
    if (!timer) {
      db.prepare(`
        INSERT INTO student_assignment_timers (assignment_id, user_id, started_at)
        VALUES (?, ?, ?)
      `).run(assignId, req.user.id, now);
      timer = { assignment_id: assignId, user_id: req.user.id, started_at: now };
    }

    const durationMs = (assign.duration_minutes || 45) * 60 * 1000;
    const expiresAt = timer.started_at + durationMs;
    const remainingMs = Math.max(0, expiresAt - now);

    res.json({
      ok: true,
      startedAt: timer.started_at,
      durationMinutes: assign.duration_minutes,
      remainingSeconds: Math.floor(remainingMs / 1000),
      isExpired: remainingMs <= 0
    });
  });

  // Trạng thái timer
  router.get('/assignments/:id/timer-status', requireUser, (req, res) => {
    const assignId = Number(req.params.id);
    const assign = db.prepare('SELECT * FROM classroom_assignments WHERE id = ?').get(assignId);
    if (!assign || !assign.is_timed) return res.json({ isTimed: false });

    const timer = db.prepare('SELECT * FROM student_assignment_timers WHERE assignment_id = ? AND user_id = ?').get(assignId, req.user.id);
    if (!timer) {
      return res.json({ isTimed: true, hasStarted: false, durationMinutes: assign.duration_minutes });
    }

    const now = Date.now();
    const durationMs = (assign.duration_minutes || 45) * 60 * 1000;
    const expiresAt = timer.started_at + durationMs;
    const remainingMs = Math.max(0, expiresAt - now);

    res.json({
      isTimed: true,
      hasStarted: true,
      startedAt: timer.started_at,
      durationMinutes: assign.duration_minutes,
      remainingSeconds: Math.floor(remainingMs / 1000),
      isExpired: remainingMs <= 0
    });
  });

  // Trạng thái bài kiểm tra tính giờ của sinh viên với bài tập cụ thể
  router.get('/my-problem-assignment-status', requireUser, (req, res) => {
    const problemId = String(req.query.problemId || '').trim();
    const setId = String(req.query.setId || '').trim();
    if (!problemId && !setId) return res.json({ isTimed: false });

    // Tìm assignment tính giờ đang active cho sinh viên
    const assign = db.prepare(`
      SELECT ca.*, c.name as class_name, sat.started_at, sat.finished_at
      FROM classroom_assignments ca
      JOIN classrooms c ON c.id = ca.classroom_id
      JOIN classroom_students cs ON cs.classroom_id = ca.classroom_id
      LEFT JOIN student_assignment_timers sat ON sat.assignment_id = ca.id AND sat.user_id = ?
      WHERE cs.user_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
        AND ca.is_timed = 1
        AND (
          ca.problem_set_id = ?
          OR (? != '' AND ca.problem_set_id IN (SELECT id FROM problem_sets WHERE data LIKE ?))
        )
      ORDER BY ca.id DESC LIMIT 1
    `).get(req.user.id, req.user.id, setId || problemId, problemId, `%"${problemId}"%`);

    if (!assign) return res.json({ isTimed: false });

    const now = Date.now();
    let startedAt = assign.started_at;
    if (!startedAt) {
      db.prepare(`
        INSERT INTO student_assignment_timers (assignment_id, user_id, started_at)
        VALUES (?, ?, ?)
        ON CONFLICT(assignment_id, user_id) DO NOTHING
      `).run(assign.id, req.user.id, now);
      startedAt = now;
    }

    const durationSeconds = (assign.duration_minutes || 45) * 60;
    const elapsedSeconds = Math.floor((now - startedAt) / 1000);
    const remainingSeconds = Math.max(0, durationSeconds - elapsedSeconds);
    const isExpired = remainingSeconds <= 0 || (assign.end_at && now > assign.end_at);

    res.json({
      isTimed: true,
      assignmentId: assign.id,
      assignmentTitle: assign.title,
      className: assign.class_name,
      durationMinutes: assign.duration_minutes,
      startedAt,
      remainingSeconds,
      isExpired,
      hideSolutions: Boolean(assign.hide_solutions)
    });
  });

  // Đồng bộ danh sách sinh viên từ Google Classroom vào Lớp học
  router.post('/classes/:id/sync-google-students', requireTeacher, async (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (!can('manage', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }
    if (!cls.google_course_id) return res.status(400).json({ error: 'Lớp này chưa liên kết với Google Classroom' });

    try {
      const gStudents = await classroomService.listStudents(req.user.id, cls.google_course_id);
      let matchedCount = 0;
      let createdCount = 0;

      for (const st of gStudents) {
        const prof = st.profile || {};
        const email = (prof.emailAddress || '').trim().toLowerCase();
        const fullName = prof.name?.fullName || email.split('@')[0];
        if (!email) continue;

        let user = db.prepare('SELECT id, username FROM users WHERE email = ?').get(email);
        if (!user) {
          /* Tài khoản mới đăng nhập bằng Google theo email trong danh sách lớp; mật khẩu ngẫu nhiên. */
          let baseUsername = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'student';
          let username = baseUsername;
          let attempt = 1;
          while (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username.toLowerCase())) {
            username = `${baseUsername}_${attempt++}`;
          }
          const { hash, salt } = hashPassword(crypto.randomBytes(18).toString('base64url'));
          const ins = db.prepare(`
            INSERT INTO users (username, full_name, pass_hash, salt, role, email, created_at)
            VALUES (?, ?, ?, ?, 'student', ?, ?)
          `).run(username, fullName, hash, salt, email, Date.now());
          user = { id: Number(ins.lastInsertRowid), username };
          createdCount++;
        } else {
          matchedCount++;
        }

        const existingMember = db.prepare('SELECT id FROM classroom_students WHERE classroom_id = ? AND user_id = ?').get(classId, user.id);
        if (!existingMember) {
          db.prepare(`
            INSERT INTO classroom_students (classroom_id, user_id, joined_at, status, approved_at)
            VALUES (?, ?, ?, 'approved', ?)
          `).run(classId, user.id, Date.now(), Date.now());
        }
      }

      res.json({
        ok: true,
        totalGoogleStudents: gStudents.length,
        matchedCount,
        createdCount,
        message: `Đã đồng bộ ${gStudents.length} sinh viên (${matchedCount} tài khoản có sẵn, ${createdCount} tài khoản mới tạo).`
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Liên kết Lớp học với Google Classroom Course
  router.patch('/classes/:id/google-link', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('manage', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }
    const { googleCourseId } = req.body || {};
    db.prepare('UPDATE classrooms SET google_course_id = ? WHERE id = ?').run(googleCourseId || null, classId);
    res.json({ ok: true });
  });

  const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  function buildClassGradebook(classId) {
    const students = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.last_seen,
             (SELECT count(1) FROM submissions WHERE user_id = u.id) as total_subs
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      ORDER BY u.username ASC
    `).all(classId);

    const assignments = db.prepare(`
      SELECT ca.id, ca.title, ca.problem_set_id, ca.is_timed, ca.deadline, ps.data AS ps_data
      FROM classroom_assignments ca
      LEFT JOIN problem_sets ps ON ps.id = ca.problem_set_id
      WHERE ca.classroom_id = ?
      ORDER BY ca.created_at ASC, ca.id ASC
    `).all(classId);

    const allClassPids = new Set();
    const assignmentCols = assignments.map((a) => {
      let pids = [];
      const catSet = a.problem_set_id ? catalog?.setMap?.get(a.problem_set_id) : null;
      if (catSet && Array.isArray(catSet.problems)) {
        pids = catSet.problems.map(String);
      } else if (a.ps_data) {
        try {
          const parsed = typeof a.ps_data === 'string' ? JSON.parse(a.ps_data) : a.ps_data;
          if (Array.isArray(parsed?.problems)) pids = parsed.problems.map(String);
        } catch {}
      }
      pids = [...new Set(pids)];
      for (const pid of pids) allClassPids.add(pid);
      return {
        key: `a_${a.id}`,
        type: 'assignment',
        id: a.id,
        title: a.title || a.problem_set_id || `Bài giao #${a.id}`,
        isTimed: Boolean(a.is_timed),
        problemIds: pids,
        maxValue: pids.length,
      };
    });

    const contestCols = [];
    try {
      const contestRows = db.prepare('SELECT id, title, start_at, status, settings FROM contests ORDER BY start_at ASC, id ASC').all();
      for (const ct of contestRows) {
        let st = {};
        try { st = JSON.parse(ct.settings || '{}'); } catch {}
        if (!Array.isArray(st.classIds) || !st.classIds.some((cid) => Number(cid) === Number(classId))) continue;
        const cps = db.prepare('SELECT problem_id, subtasks FROM contest_problems WHERE contest_id = ?').all(ct.id);
        let maxScore = 0;
        for (const cp of cps) {
          let subs = [];
          try { subs = JSON.parse(cp.subtasks || '[]'); } catch {}
          if (Array.isArray(subs) && subs.length) {
            maxScore += subs.reduce((acc, s) => acc + (Number(s?.points) || 0), 0);
          } else {
            maxScore += 100;
          }
        }
        contestCols.push({
          key: `c_${ct.id}`,
          type: 'contest',
          id: ct.id,
          title: ct.title || `Kỳ thi #${ct.id}`,
          maxValue: maxScore,
        });
      }
    } catch {}

    const studentIds = students.map((s) => s.id);
    const acByUser = new Map();
    if (studentIds.length && allClassPids.size) {
      const uPh = studentIds.map(() => '?').join(',');
      const pArr = [...allClassPids];
      const pPh = pArr.map(() => '?').join(',');
      const acRows = db.prepare(`
        SELECT DISTINCT user_id, problem_id
        FROM submissions
        WHERE user_id IN (${uPh}) AND problem_id IN (${pPh}) AND verdict = 'AC' AND contest_id IS NULL
      `).all(...studentIds, ...pArr);
      for (const r of acRows) {
        if (!acByUser.has(r.user_id)) acByUser.set(r.user_id, new Set());
        acByUser.get(r.user_id).add(String(r.problem_id));
      }
    }

    const contestScoreByKey = new Map();
    if (studentIds.length && contestCols.length) {
      const uPh = studentIds.map(() => '?').join(',');
      const cIds = contestCols.map((c) => c.id);
      const cPh = cIds.map(() => '?').join(',');
      const bestRows = db.prepare(`
        SELECT contest_id, user_id, problem_id, MAX(COALESCE(score, 0)) AS best_score
        FROM submissions
        WHERE contest_id IN (${cPh}) AND user_id IN (${uPh}) AND verdict != 'PENDING'
        GROUP BY contest_id, user_id, problem_id
      `).all(...cIds, ...studentIds);
      for (const r of bestRows) {
        const k = `c_${r.contest_id}:${r.user_id}`;
        contestScoreByKey.set(k, (contestScoreByKey.get(k) || 0) + (Number(r.best_score) || 0));
      }
    }

    const columns = [
      ...assignmentCols.map(({ problemIds: _p, ...rest }) => rest),
      ...contestCols,
    ];

    const rows = students.map((s) => {
      const userAc = acByUser.get(s.id) || new Set();
      const cells = {};
      const scores10 = [];

      for (const col of assignmentCols) {
        let solved = 0;
        for (const pid of col.problemIds) {
          if (userAc.has(pid)) solved += 1;
        }
        const total = col.problemIds.length;
        const score10 = total > 0 ? Math.round((solved / total) * 100) / 10 : null;
        cells[col.key] = { solved, total, score10 };
        if (score10 !== null) scores10.push(score10);
      }

      for (const col of contestCols) {
        const earned = contestScoreByKey.get(`${col.key}:${s.id}`) || 0;
        const maxScore = col.maxValue;
        const score10 = maxScore > 0 ? Math.round((earned / maxScore) * 100) / 10 : null;
        cells[col.key] = { earned, maxScore, score10 };
        if (score10 !== null) scores10.push(score10);
      }

      const avgScore = scores10.length
        ? Math.round((scores10.reduce((a, b) => a + b, 0) / scores10.length) * 10) / 10
        : null;

      return {
        id: s.id,
        username: s.username,
        fullName: s.full_name || '',
        lastSeen: s.last_seen || null,
        totalSubs: Number(s.total_subs || 0),
        classSolved: userAc.size,
        classTotal: allClassPids.size,
        cells,
        avgScore,
      };
    });

    return {
      columns,
      totalClassProblems: allClassPids.size,
      rows,
    };
  }

  function gradebookToCsv(gb) {
    const header = [
      'STT',
      'Username',
      'Họ và Tên',
      ...gb.columns.map((col) => (col.type === 'contest' ? `${col.title} (/${col.maxValue})` : `${col.title} (/${col.maxValue} bài)`)),
      `Hoàn thành lớp (/${gb.totalClassProblems})`,
      'Điểm TB (thang 10)',
    ];
    let csv = `\uFEFF${header.map(csvEsc).join(',')}\r\n`;
    gb.rows.forEach((r, idx) => {
      const colVals = gb.columns.map((col) => {
        const cell = r.cells[col.key];
        if (!cell) return '';
        if (col.type === 'contest') return `${cell.earned}/${cell.maxScore} (${cell.score10 ?? 0})`;
        return `${cell.solved}/${cell.total} (${cell.score10 ?? 0})`;
      });
      const line = [
        idx + 1,
        r.username,
        r.fullName || '',
        ...colVals,
        `${r.classSolved}/${r.classTotal}`,
        r.avgScore !== null ? r.avgScore : '',
      ];
      csv += `${line.map(csvEsc).join(',')}\r\n`;
    });
    return csv;
  }

  // API Bảng điểm nhiều cột (JSON cho giao diện quản lý lớp)
  router.get('/classes/:id/gradebook', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (!can('grades', cls, req.user)) {
      return res.status(403).json({ error: 'Bạn không có quyền xem bảng điểm lớp này' });
    }
    res.json(buildClassGradebook(classId));
  });

  // Xuất Bảng Điểm Lớp học (CSV nhiều cột chuẩn UTF-8 BOM cho Excel mở không lỗi font)
  router.get('/classes/:id/export-gradebook', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).send('Không tìm thấy lớp học');
    if (!can('grades', cls, req.user)) {
      return res.status(403).send('Bạn không có quyền xuất bảng điểm lớp này');
    }

    const gb = buildClassGradebook(classId);
    const csv = gradebookToCsv(gb);
    const safeName = (cls.class_code || 'Lop').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Bang_Diem_${safeName}.csv"`);
    res.send(csv);
  });

  // Xuất Hồ Sơ Minh Chứng Nộp Bài (Toàn bộ code sinh viên + Bảng điểm thành file ZIP)
  router.get('/classes/:id/export-dossier', requireUser, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).send('Không tìm thấy lớp học');
    if (!can('manage', cls, req.user)) {
      return res.status(403).send('Chỉ giảng viên phụ trách lớp mới có quyền tải hồ sơ mã nguồn của sinh viên lớp này');
    }

    const gb = buildClassGradebook(classId);
    const students = gb.rows.map((r) => ({ id: r.id, mssv: r.username, full_name: r.fullName }));

    // 1. Tạo CSV bảng điểm nhiều cột
    const csv = gradebookToCsv(gb);

    const entries = [];
    const safeClassCode = (cls.class_code || 'Lop').replace(/[^a-zA-Z0-9_-]/g, '_');
    entries.push({
      name: `${safeClassCode}/Bang_Diem_${safeClassCode}.csv`,
      data: Buffer.from(csv, 'utf8')
    });

    // 2. Lấy mã nguồn bài giải AC của từng sinh viên
    for (const student of students) {
      const safeStudentName = `${student.mssv}_${(student.full_name || 'SV').replace(/[^a-zA-Z0-9_\u00C0-\u1EF9-]/g, '_')}`;
      const subs = db.prepare(`
        SELECT s.id, s.problem_id, s.source, s.verdict, s.lang, s.tests_passed, s.test_count, s.created_at
        FROM submissions s
        WHERE s.user_id = ? AND s.verdict = 'AC'
        ORDER BY s.created_at DESC
      `).all(student.id);

      const seenProblems = new Set();
      for (const sub of subs) {
        if (seenProblems.has(sub.problem_id)) continue;
        seenProblems.add(sub.problem_id);
        const ext = extOfLang(sub.lang);
        const dateStr = new Date(sub.created_at).toLocaleString('vi-VN');
        const headerLines = [
          'MiniJudge Submission Backup - Hồ sơ minh chứng học phần',
          `Sinh viên: ${student.full_name || ''} (${student.mssv})`,
          `Lớp: ${cls.name} (${cls.class_code})`,
          `Bài tập: ${sub.problem_id}`,
          `Kết quả: ${sub.verdict} (${sub.tests_passed}/${sub.test_count} tests)`,
          `Thời gian nộp: ${dateStr}`,
        ];
        const header =
          ext === 'py'
            ? `${headerLines.map((l) => `# ${l}`).join('\n')}\n\n`
            : `/**\n${headerLines.map((l) => ` * ${l}`).join('\n')}\n */\n\n`;
        entries.push({
          name: `${safeClassCode}/Ma_Nguon_Sinh_Vien/${safeStudentName}/${sub.problem_id}_AC.${ext}`,
          data: Buffer.from(header + (sub.source || ''), 'utf8')
        });
      }
    }

    const zipBuffer = createZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="Ho_So_Minh_Chung_${safeClassCode}.zip"`);
    res.send(zipBuffer);
  });

  return router;
}
