import express from 'express';
import crypto from 'node:crypto';
import { hashPassword } from '../lib/auth.js';
import { createZipBuffer } from '../lib/zip-stream.js';

export function createClassroomRouter(db, auth, classroomService, catalog) {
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

  // 1. Lấy Auth URL để Giảng viên/Sinh viên bấm kết nối
  router.get('/classroom/auth-url', requireUser, (req, res) => {
    try {
      const redirectUri = req.query.redirectUri || '';
      const state = `uid_${req.user.id}_${Date.now()}`;
      const url = classroomService.getAuthUrl(state, redirectUri);
      res.json({ url });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 1.5. Khởi tạo đăng nhập Google
  router.get('/auth/google/login', (req, res) => {
    try {
      const host = req.get('host');
      const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
      const redirectUri = `${protocol}://${host}/api/auth/google/callback`;
      const state = `login_${Date.now()}`;
      const url = classroomService.getAuthUrl(state, redirectUri);
      res.redirect(url);
    } catch (err) {
      res.status(500).send(`<h2>Lỗi kết nối Google:</h2><pre>${err.message}</pre><p><a href="/">Quay lại trang chủ</a></p>`);
    }
  });

  // 2. Callback OAuth2 từ Google
  router.get('/auth/google/callback', async (req, res) => {
    const { code, state, error } = req.query;
    if (error) {
      return res.redirect('/#/login?error=' + encodeURIComponent(error));
    }
    if (!code) {
      return res.status(400).send('Thiếu mã xác thực (code)');
    }

    try {
      const host = req.get('host');
      const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
      const redirectUri = `${protocol}://${host}/api/auth/google/callback`;

      const tokenData = await classroomService.exchangeCode(code, redirectUri);
      const userInfo = await classroomService.getUserInfo(tokenData.access_token);
      const expiresAt = Date.now() + (tokenData.expires_in * 1000);

      // Luồng ĐĂNG NHẬP / ĐĂNG KÝ BẰNG GOOGLE (khi chưa đăng nhập)
      if (state && state.startsWith('login_')) {
        let user = null;
        if (userInfo.email) {
          const linked = db.prepare('SELECT user_id FROM google_tokens WHERE email = ?').get(userInfo.email);
          if (linked) {
            user = db.prepare('SELECT id, username, role, locked FROM users WHERE id = ?').get(linked.user_id);
          }
        }
        if (!user && userInfo.email) {
          const prefix = userInfo.email.split('@')[0].replace(/[^A-Za-z0-9_]/g, '');
          user = db.prepare('SELECT id, username, role, locked FROM users WHERE username = ? COLLATE NOCASE').get(prefix);
        }
        if (!user) {
          const rawPrefix = (userInfo.email ? userInfo.email.split('@')[0] : 'user').replace(/[^A-Za-z0-9_]/g, '');
          let finalUsername = rawPrefix.slice(0, 20) || 'student';
          let count = 1;
          while (db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE').get(finalUsername)) {
            finalUsername = `${rawPrefix.slice(0, 16)}_${count++}`;
          }
          const { hash, salt } = hashPassword(Math.random().toString(36) + Date.now());
          const role = 'student';
          const insertInfo = db.prepare(`
            INSERT INTO users (username, pass_hash, salt, role, full_name, avatar, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(finalUsername, hash, salt, role, userInfo.name || '', userInfo.picture || '', Date.now());
          user = { id: Number(insertInfo.lastInsertRowid), username: finalUsername, role, locked: 0 };
        }

        if (user.locked) {
          return res.redirect('/#/login?error=' + encodeURIComponent('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.'));
        }

        const existing = db.prepare('SELECT user_id FROM google_tokens WHERE user_id = ?').get(user.id);
        if (existing) {
          db.prepare(`
            UPDATE google_tokens 
            SET email = ?, access_token = ?, refresh_token = COALESCE(?, refresh_token), expires_at = ?, scope = ?, updated_at = ?
            WHERE user_id = ?
          `).run(userInfo.email || '', tokenData.access_token, tokenData.refresh_token || null, expiresAt, tokenData.scope || '', Date.now(), user.id);
        } else {
          db.prepare(`
            INSERT INTO google_tokens (user_id, email, access_token, refresh_token, expires_at, scope, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).run(user.id, userInfo.email || '', tokenData.access_token, tokenData.refresh_token || null, expiresAt, tokenData.scope || '', Date.now());
        }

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

      // Xác định user từ session hoặc state kết nối Classroom
      let userId = req.user?.id;
      if (!userId && state && state.startsWith('uid_')) {
        const parts = state.split('_');
        userId = Number(parts[1]);
      }

      if (!userId) {
        return res.redirect('/#/login?error=' + encodeURIComponent('Vui lòng đăng nhập trước khi kết nối Google'));
      }

      // Lưu vào database
      const existing = db.prepare('SELECT user_id FROM google_tokens WHERE user_id = ?').get(userId);
      if (existing) {
        db.prepare(`
          UPDATE google_tokens 
          SET email = ?, access_token = ?, refresh_token = COALESCE(?, refresh_token), expires_at = ?, scope = ?, updated_at = ?
          WHERE user_id = ?
        `).run(userInfo.email || '', tokenData.access_token, tokenData.refresh_token || null, expiresAt, tokenData.scope || '', Date.now(), userId);
      } else {
        db.prepare(`
          INSERT INTO google_tokens (user_id, email, access_token, refresh_token, expires_at, scope, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(userId, userInfo.email || '', tokenData.access_token, tokenData.refresh_token || null, expiresAt, tokenData.scope || '', Date.now());
      }

      // Chuyển hướng: nếu là giáo viên/admin về admin, sinh viên về trang hồ sơ
      const user = db.prepare('SELECT role FROM users WHERE id = ?').get(userId);
      if (user && (user.role === 'admin' || user.role === 'teacher')) {
        res.redirect('/admin.html#/classes?connected=1');
      } else {
        res.redirect('/#/profile?connected=1');
      }
    } catch (err) {
      res.status(500).send(`<h2>Lỗi kết nối Google Classroom:</h2><pre>${err.message}</pre><p><a href="/">Quay lại trang chủ</a></p>`);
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

  // Lấy danh sách các lớp của Giảng viên (Admin thấy tất cả)
  router.get('/classes', requireTeacher, (req, res) => {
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
          WHERE c.teacher_id = ?
          ORDER BY c.created_at DESC
        `).all(req.user.id);

    res.json(rows);
  });

  // Tạo lớp học mới (hoặc nhập từ Google Classroom)
  router.post('/classes', requireTeacher, (req, res) => {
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
  router.get('/classes/:id', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });

    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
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
      assignments
    });
  });

  // Xóa lớp học
  router.delete('/classes/:id', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
      return res.status(403).json({ error: 'Bạn không có quyền xóa lớp này' });
    }

    db.prepare('DELETE FROM classrooms WHERE id = ?').run(classId);
    res.json({ ok: true });
  });

  // Nhập danh sách sinh viên hàng loạt & Tự sinh mật khẩu
  router.post('/classes/:id/students/import', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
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
      INSERT INTO users (username, pass_hash, salt, created_at, role, full_name, locked, avatar)
      VALUES (?, ?, ?, ?, 'student', ?, 0, '')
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

  // Giao bài tập hoặc Bài kiểm tra tính giờ cho Lớp
  router.post('/classes/:id/assignments', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp học' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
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
      return res.json(rows.filter((r) => !r.is_community));
    }

    res.json(rows);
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

    const isTeacher = req.user.role === 'admin' || cls.teacher_id === req.user.id;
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
  router.get('/classes/:id/requests', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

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
  router.post('/classes/:id/requests/:userId/approve', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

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
  router.post('/classes/:id/requests/approve-all', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

    const updated = db.prepare(`
      UPDATE classroom_students SET status = 'approved', approved_at = ?
      WHERE classroom_id = ? AND status = 'pending'
    `).run(Date.now(), classId);

    res.json({ ok: true, count: updated.changes });
  });

  // Từ chối 1 yêu cầu
  router.post('/classes/:id/requests/:userId/reject', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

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
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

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
    db.prepare('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?').run(hash, salt, targetUserId);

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
  router.get('/classes/:id/dashboard', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).json({ error: 'Không tìm thấy lớp' });
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Quyền bị từ chối' });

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
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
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

        let user = db.prepare('SELECT id, username FROM users WHERE lower(email) = ?').get(email);
        if (!user) {
          let baseUsername = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'student';
          let username = baseUsername;
          let attempt = 1;
          while (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username.toLowerCase())) {
            username = `${baseUsername}_${attempt++}`;
          }
          const { hash, salt } = hashPassword(crypto.randomBytes(18).toString('base64url'));
          const ins = db.prepare(`
            INSERT INTO users (username, full_name, pass_hash, salt, role, created_at)
            VALUES (?, ?, ?, ?, 'student', ?)
          `).run(username, fullName, hash, salt, Date.now());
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
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
      return res.status(403).json({ error: 'Bạn không có quyền quản lý lớp này' });
    }
    const { googleCourseId } = req.body || {};
    db.prepare('UPDATE classrooms SET google_course_id = ? WHERE id = ?').run(googleCourseId || null, classId);
    res.json({ ok: true });
  });

  // Xuất Bảng Điểm Lớp học (CSV chuẩn UTF-8 BOM cho Excel mở không lỗi font)
  router.get('/classes/:id/export-gradebook', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).send('Không tìm thấy lớp học');
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
      return res.status(403).send('Bạn không có quyền xuất bảng điểm lớp này');
    }

    const students = db.prepare(`
      SELECT u.username as mssv, u.full_name,
             (SELECT count(distinct problem_id) FROM submissions WHERE user_id = u.id AND verdict = 'AC') as solved_count,
             (SELECT count(1) FROM submissions WHERE user_id = u.id) as total_subs,
             u.last_seen
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ?
      ORDER BY u.username ASC
    `).all(classId);

    let csv = '\uFEFFSTT,MSSV,Họ và Tên,Số Bài Đã Giải (AC),Tổng Lượt Nộp,Hoạt Động Cuối,Trạng Thái\r\n';
    students.forEach((s, idx) => {
      const lastSeenStr = s.last_seen ? new Date(s.last_seen).toLocaleDateString('vi-VN') : 'Chưa đăng nhập';
      const status = s.solved_count > 0 ? 'Đã làm bài' : 'Chưa làm bài';
      csv += `${idx + 1},"${s.mssv}","${s.full_name || ''}",${s.solved_count},${s.total_subs},"${lastSeenStr}","${status}"\r\n`;
    });

    const safeName = (cls.class_code || 'Lop').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Bang_Diem_${safeName}.csv"`);
    res.send(csv);
  });

  // Xuất Hồ Sơ Minh Chứng Nộp Bài (Toàn bộ code sinh viên + Bảng điểm thành file ZIP)
  router.get('/classes/:id/export-dossier', requireTeacher, (req, res) => {
    const classId = Number(req.params.id);
    const cls = db.prepare('SELECT * FROM classrooms WHERE id = ?').get(classId);
    if (!cls) return res.status(404).send('Không tìm thấy lớp học');
    if (req.user.role !== 'admin' && cls.teacher_id !== req.user.id) {
      return res.status(403).send('Bạn không có quyền tải hồ sơ lớp này');
    }

    const students = db.prepare(`
      SELECT u.id, u.username as mssv, u.full_name,
             (SELECT count(distinct problem_id) FROM submissions WHERE user_id = u.id AND verdict = 'AC') as solved_count,
             (SELECT count(1) FROM submissions WHERE user_id = u.id) as total_subs,
             u.last_seen
      FROM classroom_students cs
      JOIN users u ON u.id = cs.user_id
      WHERE cs.classroom_id = ?
      ORDER BY u.username ASC
    `).all(classId);

    // 1. Tạo CSV bảng điểm
    let csv = '\uFEFFSTT,MSSV,Họ và Tên,Số Bài Đã Giải (AC),Tổng Lượt Nộp,Hoạt Động Cuối,Trạng Thái\r\n';
    students.forEach((s, idx) => {
      const lastSeenStr = s.last_seen ? new Date(s.last_seen).toLocaleDateString('vi-VN') : 'Chưa đăng nhập';
      const status = s.solved_count > 0 ? 'Đã làm bài' : 'Chưa làm bài';
      csv += `${idx + 1},"${s.mssv}","${s.full_name || ''}",${s.solved_count},${s.total_subs},"${lastSeenStr}","${status}"\r\n`;
    });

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
        const ext = sub.lang === 'c' ? 'c' : 'cpp';
        const dateStr = new Date(sub.created_at).toLocaleString('vi-VN');
        const header = `/**\n * MiniJudge Submission Backup - Hồ sơ minh chứng học phần\n * Sinh viên: ${student.full_name || ''} (${student.mssv})\n * Lớp: ${cls.name} (${cls.class_code})\n * Bài tập: ${sub.problem_id}\n * Kết quả: ${sub.verdict} (${sub.tests_passed}/${sub.test_count} tests)\n * Thời gian nộp: ${dateStr}\n */\n\n`;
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
