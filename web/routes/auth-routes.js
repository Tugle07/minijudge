import { Router } from 'express';

import { hashPassword, verifyPassword } from '../lib/auth.js';

const USERNAME_RE = /^[A-Za-z0-9_]{3,24}$/;

export function authRoutes({ db, auth, authLimit, settings, adminUsers }) {
  const r = Router();
  const isBootstrapAdmin = (name) => adminUsers.has(name.toLowerCase());
  /* Lớp trợ giảng còn hiệu lực (không tính lớp mà người này đang là sinh viên). */
  const countTaClasses = db.prepare(`SELECT COUNT(*) AS n FROM classroom_teachers ct WHERE ct.user_id = ?1 AND ct.kind = 'ta'
    AND NOT EXISTS (SELECT 1 FROM classroom_students cs WHERE cs.classroom_id = ct.classroom_id AND cs.user_id = ?1 AND cs.status IN ('approved', 'pending'))`);

  r.get('/config', (_req, res) => {
    res.json({
      registerCodeRequired: false,
      allowRegister: settings.allowRegister,
      banner: settings.banner,
      allowedLangs: settings.allowedLangs,
    });
  });

  r.post('/register', authLimit, (req, res) => {
    if (!settings.allowRegister) return res.status(403).json({ error: 'Lớp đang tạm khóa đăng ký mới' });
    const { username, password, code } = req.body ?? {};
    const errors = {};
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
      errors.user = 'Tên đăng nhập gồm 3–24 ký tự: chữ, số hoặc _';
    } else if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
      errors.user = 'Tên đăng nhập đã tồn tại';
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      errors.pw = 'Mật khẩu cần từ 6 đến 128 ký tự';
    }
    const expected = settings.registerCode;
    const entered = String(code ?? '').trim();
    if (entered && expected && entered.toUpperCase() !== expected.toUpperCase()) {
      errors.code = 'Mã giới thiệu không đúng';
    }
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Thông tin chưa hợp lệ', fields: errors });

    const { hash, salt } = hashPassword(password);
    const role = isBootstrapAdmin(username) ? 'admin' : 'student';
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (username, pass_hash, salt, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(username, hash, salt, role, Date.now());
    auth.startSession(res, Number(lastInsertRowid));
    res.status(201).json({ username, fullName: '', role, avatar: '' });
  });

  r.post('/login', authLimit, (req, res) => {
    const { username, password } = req.body ?? {};
    const user =
      typeof username === 'string' &&
      db.prepare('SELECT id, username, pass_hash, salt, role, locked, full_name, avatar FROM users WHERE username = ?').get(username);
    if (!user || typeof password !== 'string' || !verifyPassword(password, user.salt, user.pass_hash)) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu', fields: { pw: 'Sai tên đăng nhập hoặc mật khẩu' } });
    }
    if (user.locked) return res.status(403).json({ error: 'Tài khoản đã bị khóa. Liên hệ lớp trưởng để mở lại.' });
    auth.startSession(res, user.id);
    res.json({ username: user.username, fullName: user.full_name || '', role: user.role, avatar: user.avatar || '' });
  });

  r.post('/logout', (req, res) => {
    auth.endSession(req, res);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => {
    res.json({
      user: req.user
        ? {
            username: req.user.username,
            fullName: req.user.full_name || '',
            role: req.user.role,
            avatar: req.user.avatar || '',
            /* Số lớp đang trợ giảng — sinh viên trợ giảng được vào trang Quản lý lớp. */
            taClasses: req.user.role === 'student' ? countTaClasses.get(req.user.id).n : 0,
          }
        : null,
    });
  });

  return r;
}
