import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../lib/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DATA_DIR 
  ? path.join(process.env.DATA_DIR, 'minijudge.db') 
  : '/data/dev/minijudge.db';

/* Mật khẩu lấy từ biến môi trường, không ghi trong mã nguồn. */
function need(name) {
  const v = process.env[name];
  if (!v || v.length < 8) {
    console.error(`Thiếu biến môi trường ${name} (ít nhất 8 ký tự).`);
    process.exit(1);
  }
  return v;
}

const db = new DatabaseSync(dbPath);

// 1. Admin
const adminPwd = hashPassword(need('SETUP_ADMIN_PASSWORD'));
db.prepare(`
  INSERT INTO users (id, username, full_name, pass_hash, salt, role, created_at)
  VALUES (113, 'admin', 'Quản Trị Viên Hệ Thống (Root Admin)', ?, ?, 'admin', ?)
  ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, role = 'admin', full_name = excluded.full_name
`).run(adminPwd.hash, adminPwd.salt, Date.now());

// 2. Teacher 1 (Tugle07)
const t1Pwd = hashPassword(need('SETUP_TEACHER1_PASSWORD'));
db.prepare(`
  INSERT INTO users (username, full_name, pass_hash, salt, role, created_at)
  VALUES ('Tugle07', 'Thầy Công Tuấn (Tugle07)', ?, ?, 'teacher', ?)
  ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, role = 'teacher', full_name = excluded.full_name
`).run(t1Pwd.hash, t1Pwd.salt, Date.now());
const t1 = db.prepare("SELECT id FROM users WHERE username = 'Tugle07'").get();

// 3. Teacher 2 (teacher_lan)
const t2Pwd = hashPassword(need('SETUP_TEACHER2_PASSWORD'));
db.prepare(`
  INSERT INTO users (username, full_name, pass_hash, salt, role, created_at)
  VALUES ('teacher_lan', 'Cô Hoàng Lan (teacher_lan)', ?, ?, 'teacher', ?)
  ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, role = 'teacher', full_name = excluded.full_name
`).run(t2Pwd.hash, t2Pwd.salt, Date.now());
const t2 = db.prepare("SELECT id FROM users WHERE username = 'teacher_lan'").get();

// 4. Class 1 (Lớp Thầy Tuấn: Kỹ Thuật Lập Trình - K67)
let c1 = db.prepare("SELECT id FROM classrooms WHERE class_code = 'KTLT-K67'").get();
if (!c1) {
  const ins = db.prepare(`
    INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, created_at)
    VALUES ('Kỹ Thuật Lập Trình - K67', ?, 'KTLT-K67', 'HK1 2026-2027', 'KTLT', ?)
  `).run(t1.id, Date.now());
  c1 = { id: Number(ins.lastInsertRowid) };
} else {
  db.prepare("UPDATE classrooms SET teacher_id = ? WHERE id = ?").run(t1.id, c1.id);
}

// 5. Class 2 (Lớp Cô Lan: Lập Trình Cơ Bản - K68)
let c2 = db.prepare("SELECT id FROM classrooms WHERE class_code = 'LTCB-K68'").get();
if (!c2) {
  const ins = db.prepare(`
    INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, created_at)
    VALUES ('Lập Trình Cơ Bản - K68', ?, 'LTCB-K68', 'HK1 2026-2027', 'LTCB', ?)
  `).run(t2.id, Date.now());
  c2 = { id: Number(ins.lastInsertRowid) };
} else {
  db.prepare("UPDATE classrooms SET teacher_id = ? WHERE id = ?").run(t2.id, c2.id);
}

// 6. Student 1 (sv_tuan_k67 - Lớp Thầy Tuấn)
const s1Pwd = hashPassword(need('SETUP_STUDENT_PASSWORD'));
db.prepare(`
  INSERT INTO users (username, full_name, pass_hash, salt, role, created_at)
  VALUES ('sv_tuan_k67', 'Nguyễn Văn An (Lớp Thầy Tuấn)', ?, ?, 'student', ?)
  ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, role = 'student', full_name = excluded.full_name
`).run(s1Pwd.hash, s1Pwd.salt, Date.now());
const s1 = db.prepare("SELECT id FROM users WHERE username = 'sv_tuan_k67'").get();

// Enroll s1 into c1 only
db.prepare("DELETE FROM classroom_students WHERE user_id = ?").run(s1.id);
db.prepare(`
  INSERT INTO classroom_students (classroom_id, user_id, joined_at, status, approved_at)
  VALUES (?, ?, ?, 'approved', ?)
`).run(c1.id, s1.id, Date.now(), Date.now());

// 7. Student 2 (sv_lan_k68 - Lớp Cô Lan)
const s2Pwd = hashPassword(need('SETUP_STUDENT_PASSWORD'));
db.prepare(`
  INSERT INTO users (username, full_name, pass_hash, salt, role, created_at)
  VALUES ('sv_lan_k68', 'Trần Thị Bình (Lớp Cô Lan)', ?, ?, 'student', ?)
  ON CONFLICT(username) DO UPDATE SET pass_hash = excluded.pass_hash, salt = excluded.salt, role = 'student', full_name = excluded.full_name
`).run(s2Pwd.hash, s2Pwd.salt, Date.now());
const s2 = db.prepare("SELECT id FROM users WHERE username = 'sv_lan_k68'").get();

// Enroll s2 into c2 only
db.prepare("DELETE FROM classroom_students WHERE user_id = ?").run(s2.id);
db.prepare(`
  INSERT INTO classroom_students (classroom_id, user_id, joined_at, status, approved_at)
  VALUES (?, ?, ?, 'approved', ?)
`).run(c2.id, s2.id, Date.now(), Date.now());

// 7. Gán toàn bộ cuộc thi ban đầu cho Thầy Tuấn (Tugle07)
db.prepare("UPDATE contests SET created_by = ? WHERE created_by IS NULL").run(t1.id);

console.log('=== SETUP COMPLETE ===');
console.log('Tài khoản: admin, Tugle07, teacher_lan, sv_tuan_k67, sv_lan_k68 (mật khẩu theo biến SETUP_*_PASSWORD).');
