import { DatabaseSync } from 'node:sqlite';

export function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      username   TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash  TEXT NOT NULL,
      salt       TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      problem_id   TEXT NOT NULL,
      source       TEXT NOT NULL,
      verdict      TEXT NOT NULL DEFAULT 'PENDING',
      time_ms      INTEGER,
      memory_kb    INTEGER,
      tests_passed INTEGER,
      test_count   INTEGER,
      tests_json   TEXT,
      compile_log  TEXT,
      lang         TEXT NOT NULL DEFAULT 'c',
      created_at   INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_verdict ON submissions(verdict);
    CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at);
    CREATE INDEX IF NOT EXISTS idx_submissions_problem ON submissions(problem_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_prob_user ON submissions(problem_id, user_id, verdict);
    CREATE INDEX IF NOT EXISTS idx_submissions_user_prob ON submissions(user_id, problem_id);

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    /* Khối bài: lưu nguyên object JSON, position để sắp thứ tự trên trang chủ. */
    CREATE TABLE IF NOT EXISTS problem_sets (
      id       TEXT PRIMARY KEY,
      data     TEXT NOT NULL,
      position INTEGER NOT NULL
    );

    /* Thông tin quản trị của từng bài (cả bài trong repo lẫn bài tạo trên web). */
    CREATE TABLE IF NOT EXISTS problem_meta (
      id          TEXT PRIMARY KEY,
      status      TEXT NOT NULL DEFAULT 'pub',
      visibility  TEXT NOT NULL DEFAULT 'public',
      allow_users TEXT NOT NULL DEFAULT '[]',
      tags        TEXT NOT NULL DEFAULT '',
      solution    TEXT NOT NULL DEFAULT '',
      updated_at  INTEGER
    );

    /* Cuộc thi: settings là JSON (mã phòng, dải IP, danh sách thí sinh, công bố kết quả…). */
    CREATE TABLE IF NOT EXISTS contests (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      start_at    INTEGER NOT NULL,
      end_at      INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'draft',
      visibility  TEXT NOT NULL DEFAULT 'public',
      settings    TEXT NOT NULL DEFAULT '{}',
      created_at  INTEGER NOT NULL
    );

    /* Bài trong cuộc thi; subtasks là JSON [{name, tests: "1-5,8", points}]. */
    CREATE TABLE IF NOT EXISTS contest_problems (
      contest_id INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
      problem_id TEXT NOT NULL,
      label      TEXT NOT NULL,
      position   INTEGER NOT NULL,
      subtasks   TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (contest_id, problem_id)
    );

    /* Thí sinh đã vào phòng; session_hash gắn bài thi với đúng một phiên đăng nhập (một thiết bị/tab). */
    CREATE TABLE IF NOT EXISTS contest_participants (
      contest_id   INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at    INTEGER NOT NULL,
      finished_at  INTEGER,
      session_hash TEXT,
      ip           TEXT,
      last_seen    INTEGER,
      state        TEXT NOT NULL DEFAULT '{}',
      PRIMARY KEY (contest_id, user_id)
    );

    /* Nhật ký giám sát: thoát toàn màn hình, chuyển tab, dán code từ ngoài… */
    CREATE TABLE IF NOT EXISTS contest_events (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      contest_id INTEGER NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type       TEXT NOT NULL,
      detail     TEXT NOT NULL DEFAULT '',
      at         INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_contest_events ON contest_events(contest_id, user_id);

    /* Theo dõi thời gian làm bài: tính từ khi bấm vào đề đến khi nộp AC */
    CREATE TABLE IF NOT EXISTS problem_attempts (
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      problem_id   TEXT NOT NULL,
      started_at   INTEGER NOT NULL,
      ac_at        INTEGER,
      duration_ms  INTEGER,
      PRIMARY KEY (user_id, problem_id)
    );
    CREATE INDEX IF NOT EXISTS idx_problem_attempts_user ON problem_attempts(user_id);

    CREATE TABLE IF NOT EXISTS classrooms (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      name             TEXT NOT NULL,
      teacher_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      class_code       TEXT NOT NULL UNIQUE COLLATE NOCASE,
      semester         TEXT NOT NULL DEFAULT '',
      subject          TEXT NOT NULL DEFAULT '',
      google_course_id TEXT,
      created_at       INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classroom_students (
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at    INTEGER NOT NULL,
      status       TEXT NOT NULL DEFAULT 'approved',
      requested_at INTEGER,
      approved_at  INTEGER,
      PRIMARY KEY (classroom_id, user_id)
    );

    -- Người phụ trách lớp ngoài giảng viên chính (classrooms.teacher_id):
    --   kind 'co' = đồng quản trị (toàn quyền như giảng viên chính),
    --   kind 'ta' = trợ giảng (xem lớp/bảng điểm, duyệt sinh viên, giao bài; có thể là tài khoản sinh viên).
    -- View class_managers / class_staff được tạo lại trong migrate().
    CREATE TABLE IF NOT EXISTS classroom_teachers (
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_at     INTEGER NOT NULL,
      kind         TEXT NOT NULL DEFAULT 'co',
      status       TEXT NOT NULL DEFAULT 'active', -- 'pending' = đã mời làm đồng quản trị, chờ người đó đồng ý
      PRIMARY KEY (classroom_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS classroom_assignments (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      classroom_id          INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      title                 TEXT NOT NULL,
      problem_set_id        TEXT NOT NULL,
      deadline              INTEGER,
      is_timed              INTEGER NOT NULL DEFAULT 0,
      duration_minutes      INTEGER NOT NULL DEFAULT 45,
      start_at              INTEGER,
      end_at                INTEGER,
      hide_solutions        INTEGER NOT NULL DEFAULT 1,
      google_coursework_id  TEXT,
      created_at            INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_assignment_timers (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id  INTEGER NOT NULL REFERENCES classroom_assignments(id) ON DELETE CASCADE,
      user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      started_at     INTEGER NOT NULL,
      finished_at    INTEGER,
      UNIQUE(assignment_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id   INTEGER NOT NULL REFERENCES users(id),
      action     TEXT NOT NULL,
      target_id  TEXT,
      details    TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS google_tokens (
      user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email         TEXT NOT NULL,
      access_token  TEXT NOT NULL,
      refresh_token TEXT,
      expires_at    INTEGER NOT NULL,
      scope         TEXT NOT NULL,
      updated_at    INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classroom_mappings (
      id                      INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id                 INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      minijudge_type          TEXT NOT NULL,
      minijudge_id            TEXT NOT NULL,
      google_course_id        TEXT NOT NULL,
      google_course_name      TEXT NOT NULL,
      google_coursework_id    TEXT NOT NULL,
      google_coursework_title TEXT NOT NULL,
      created_at              INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status       TEXT NOT NULL CHECK(status IN ('pending','accepted')),
      created_at   INTEGER NOT NULL,
      updated_at   INTEGER NOT NULL,
      UNIQUE(requester_id, addressee_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships(addressee_id, status);
    CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships(requester_id, status);

    CREATE TABLE IF NOT EXISTS notifications (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type       TEXT NOT NULL,
      actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      ref_id     TEXT,
      title      TEXT NOT NULL,
      body       TEXT,
      link_hash  TEXT,
      read_at    INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at, created_at DESC);

    CREATE TABLE IF NOT EXISTS playground_shares (
      id          TEXT PRIMARY KEY,
      user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title       TEXT NOT NULL DEFAULT 'main.c',
      lang        TEXT NOT NULL DEFAULT 'c',
      source      TEXT NOT NULL,
      input       TEXT NOT NULL DEFAULT '',
      output_json TEXT,
      created_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_playground_shares_user ON playground_shares(user_id, created_at DESC);
  `);
  migrate(db);
  return db;
}

const columnsOf = (db, table) => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));

/* Thêm cột mới cho database đã tạo từ phiên bản trước (SQLite không có ADD COLUMN IF NOT EXISTS). */
function migrate(db) {
  const staffCols = columnsOf(db, 'classroom_teachers');
  if (!staffCols.has('kind')) db.exec("ALTER TABLE classroom_teachers ADD COLUMN kind TEXT NOT NULL DEFAULT 'co'");
  if (!staffCols.has('status')) db.exec("ALTER TABLE classroom_teachers ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  /* class_managers: giảng viên chính + đồng quản trị đã đồng ý. class_staff: thêm cả trợ giảng.
   * Lời mời đang chờ (status 'pending') chưa có quyền gì. */
  db.exec(`
    DROP VIEW IF EXISTS class_managers;
    CREATE VIEW class_managers AS
      SELECT id AS classroom_id, teacher_id AS user_id FROM classrooms
      UNION
      SELECT classroom_id, user_id FROM classroom_teachers WHERE kind = 'co' AND status = 'active';
    DROP VIEW IF EXISTS class_staff;
    CREATE VIEW class_staff AS
      SELECT classroom_id, user_id FROM class_managers
      UNION
      SELECT classroom_id, user_id FROM classroom_teachers WHERE kind = 'ta' AND status = 'active';
  `);
  const subs = columnsOf(db, 'submissions');
  if (!subs.has('fail_output')) db.exec('ALTER TABLE submissions ADD COLUMN fail_output TEXT');
  if (!subs.has('contest_id')) db.exec('ALTER TABLE submissions ADD COLUMN contest_id INTEGER');
  if (!subs.has('score')) db.exec('ALTER TABLE submissions ADD COLUMN score REAL');
  if (!subs.has('subtasks_json')) db.exec('ALTER TABLE submissions ADD COLUMN subtasks_json TEXT');
  if (!subs.has('lang')) db.exec("ALTER TABLE submissions ADD COLUMN lang TEXT NOT NULL DEFAULT 'c'");
  db.exec('CREATE INDEX IF NOT EXISTS idx_submissions_contest ON submissions(contest_id, user_id)');
  const users = columnsOf(db, 'users');
  if (!users.has('role')) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student'");
  if (!users.has('locked')) db.exec('ALTER TABLE users ADD COLUMN locked INTEGER NOT NULL DEFAULT 0');
  if (!users.has('last_seen')) db.exec('ALTER TABLE users ADD COLUMN last_seen INTEGER');
  if (!users.has('full_name')) db.exec("ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT ''");
  if (!users.has('avatar')) db.exec("ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT ''");
  /* Email Google đã xác minh: dùng để khớp đăng nhập Google và đồng bộ sinh viên từ Classroom. */
  if (!users.has('email')) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE users SET email = lower((SELECT g.email FROM google_tokens g WHERE g.user_id = users.id)) WHERE EXISTS (SELECT 1 FROM google_tokens g WHERE g.user_id = users.id AND g.email <> '')");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email <> ''");
  if (!users.has('must_change_pw')) db.exec('ALTER TABLE users ADD COLUMN must_change_pw INTEGER NOT NULL DEFAULT 0');
  const meta = columnsOf(db, 'problem_meta');
  if (meta.size && !meta.has('subtasks')) db.exec('ALTER TABLE problem_meta ADD COLUMN subtasks TEXT');
  if (meta.size && !meta.has('visibility')) db.exec("ALTER TABLE problem_meta ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'");
  if (meta.size && !meta.has('allow_users')) db.exec("ALTER TABLE problem_meta ADD COLUMN allow_users TEXT NOT NULL DEFAULT '[]'");
  if (meta.size) {
    db.exec("UPDATE problem_meta SET visibility = 'draft' WHERE status = 'draft' AND (visibility IS NULL OR visibility = 'public')");
  }
  const parts = columnsOf(db, 'contest_participants');
  if (parts.size && !parts.has('device')) db.exec("ALTER TABLE contest_participants ADD COLUMN device TEXT NOT NULL DEFAULT ''");

  const contestsCols = columnsOf(db, 'contests');
  if (contestsCols.size && !contestsCols.has('created_by')) {
    db.exec('ALTER TABLE contests ADD COLUMN created_by INTEGER');
  }
  if (contestsCols.size) {
    try {
      const tuanUser = db.prepare("SELECT id FROM users WHERE username = 'Tugle07' COLLATE NOCASE").get();
      if (tuanUser) {
        db.prepare('UPDATE contests SET created_by = ? WHERE created_by IS NULL').run(tuanUser.id);
        db.prepare("UPDATE users SET full_name = 'Thầy Tuấn' WHERE username = 'Tugle07' AND full_name LIKE '%(%'").run();
      }
    } catch {}
  }
  const csCols = columnsOf(db, 'classroom_students');
  if (csCols.size && !csCols.has('status')) {
    db.exec("ALTER TABLE classroom_students ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'");
  }
  if (csCols.size && !csCols.has('requested_at')) {
    db.exec('ALTER TABLE classroom_students ADD COLUMN requested_at INTEGER');
  }
  if (csCols.size && !csCols.has('approved_at')) {
    db.exec('ALTER TABLE classroom_students ADD COLUMN approved_at INTEGER');
  }
  const crCols = columnsOf(db, 'classrooms');
  if (crCols.size && !crCols.has('is_community')) {
    db.exec('ALTER TABLE classrooms ADD COLUMN is_community INTEGER NOT NULL DEFAULT 0');
  }
  if (crCols.size) {
    try {
      const commClass = db.prepare('SELECT id FROM classrooms WHERE is_community = 1').get();
      if (!commClass) {
        const tuanUser = db.prepare("SELECT id FROM users WHERE username = 'Tugle07' COLLATE NOCASE").get()
          || db.prepare("SELECT id FROM users WHERE role = 'admin'").get();
        if (tuanUser) {
          db.prepare(`
            INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, is_community, created_at)
            VALUES (?, ?, ?, ?, ?, 1, ?)
          `).run('Lớp Cộng Đồng - Luyện Tập Tự Do', tuanUser.id, 'CONGDONG', 'Thường trực', 'Luyện tập chung', Date.now());
        }
      }
    } catch {}
  }
  const caCols = columnsOf(db, 'classroom_assignments');
  if (caCols.size && !caCols.has('is_timed')) {
    db.exec('ALTER TABLE classroom_assignments ADD COLUMN is_timed INTEGER NOT NULL DEFAULT 0');
  }
  if (caCols.size && !caCols.has('duration_minutes')) {
    db.exec('ALTER TABLE classroom_assignments ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 45');
  }
  if (caCols.size && !caCols.has('start_at')) {
    db.exec('ALTER TABLE classroom_assignments ADD COLUMN start_at INTEGER');
  }
  if (caCols.size && !caCols.has('end_at')) {
    db.exec('ALTER TABLE classroom_assignments ADD COLUMN end_at INTEGER');
  }
  if (caCols.size && !caCols.has('hide_solutions')) {
    db.exec('ALTER TABLE classroom_assignments ADD COLUMN hide_solutions INTEGER NOT NULL DEFAULT 1');
  }
  const pmCols = columnsOf(db, 'problem_meta');
  if (pmCols.size && !pmCols.has('is_library')) {
    db.exec('ALTER TABLE problem_meta ADD COLUMN is_library INTEGER NOT NULL DEFAULT 0');
  }
  if (pmCols.size && !pmCols.has('created_by')) {
    db.exec('ALTER TABLE problem_meta ADD COLUMN created_by INTEGER');
  }
  if (contestsCols.size && !contestsCols.has('visibility')) {
    db.exec("ALTER TABLE contests ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'");
  }
  if (contestsCols.size) {
    db.exec("UPDATE contests SET visibility = 'draft' WHERE status = 'draft' AND (visibility IS NULL OR visibility = 'public')");
  }

/* Tự động chuyển đổi dữ liệu lịch sử nếu bảng problem_attempts chưa có */
  const attemptCount = db.prepare('SELECT COUNT(*) AS n FROM problem_attempts').get().n;
  if (attemptCount === 0) {
    const acs = db.prepare(`
      SELECT user_id, problem_id, MIN(created_at) AS first_at,
             MIN(CASE WHEN verdict = 'AC' THEN created_at ELSE NULL END) AS ac_at
      FROM submissions
      WHERE contest_id IS NULL AND verdict != 'PENDING'
      GROUP BY user_id, problem_id
      HAVING ac_at IS NOT NULL
    `).all();
    const insertAttempt = db.prepare(`
      INSERT OR IGNORE INTO problem_attempts (user_id, problem_id, started_at, ac_at, duration_ms)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const r of acs) {
      let dur = r.ac_at - r.first_at;
      if (dur < 30_000) dur = 60_000;
      else if (dur > 2 * 3600_000) dur = 30 * 60_000;
      const started = r.ac_at - dur;
      insertAttempt.run(r.user_id, r.problem_id, started, r.ac_at, dur);
    }
  }
}
