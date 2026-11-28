import fs from 'node:fs';
import path from 'node:path';

import { defaultSubtasks, normalizeSubtasks } from './contests.js';

export const ID_RE = /^[A-Za-z0-9_]{1,15}$/;
export const SET_STATUSES = ['draft', 'open', 'closed', 'hidden'];
export const VISIBILITY_MODES = ['public', 'unlisted', 'restricted', 'draft'];

export function normalizeAllowUsers(val) {
  if (!val) return [];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return normalizeAllowUsers(parsed);
    } catch {}
    return val.split(/[\r\n,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  }
  if (Array.isArray(val)) {
    return Array.from(new Set(val.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)));
  }
  return [];
}

export function isUserAllowed(allowList, user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const username = String(user.username || '').trim().toLowerCase();
  if (!username) return false;
  const list = normalizeAllowUsers(allowList);
  return list.includes(username);
}

export function parseVisibility(vis, fallbackStatus) {
  if (vis && VISIBILITY_MODES.includes(vis)) return vis;
  if (fallbackStatus === 'draft') return 'draft';
  if (fallbackStatus === 'hidden') return 'unlisted';
  return 'public';
}

function normalizeClassIds(val) {
  if (!Array.isArray(val)) return [];
  return [...new Set(val.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
}

function teacherManagesAnyClass(db, user, classIds) {
  if (!db || !user?.id || !Array.isArray(classIds) || !classIds.length) return false;
  try {
    const ph = classIds.map(() => '?').join(',');
    const row = db.prepare(`SELECT 1 FROM class_managers WHERE user_id = ? AND classroom_id IN (${ph}) LIMIT 1`).get(user.id, ...classIds);
    return Boolean(row);
  } catch {
    return false;
  }
}

export function canAccessCourse(courseMeta, user, db) {
  if (!courseMeta) return true;
  if (user?.role === 'admin') return true;

  // Khóa học mẫu của Admin: dành riêng cho Giảng viên nhân bản, ẩn khỏi học sinh
  if (courseMeta.isTemplate) return false;

  const owner = (courseMeta.ownerUsername || 'tugle07').toLowerCase();
  const classIds = normalizeClassIds(courseMeta.classIds);

  // Nếu là Giảng viên: Chỉ xem khóa học của chính mình hoặc khóa học được gắn với lớp mình đồng quản trị
  if (user?.role === 'teacher') {
    if (String(user.username || '').toLowerCase() === owner) return true;
    return teacherManagesAnyClass(db, user, classIds);
  }

  // Nếu là Sinh viên / Khách vãng lai:
  // 1. Kiểm tra allowUsers nếu có chỉ định cụ thể
  if (isUserAllowed(courseMeta.allowUsers, user)) return true;

  const isCommunityCourse = Boolean(courseMeta.isCommunity || owner === 'admin');

  // Kiểm tra xem sinh viên có đang theo học lớp chính quy nào không
  let enrolledInTeacher = false;
  let enrolledInCourseClass = false;
  let hasRegularClass = false;

  if (db && user?.id) {
    try {
      const regularClasses = db.prepare(`
        SELECT c.id, LOWER(u.username) as teacher_username
        FROM classroom_students cs
        JOIN classrooms c ON c.id = cs.classroom_id
        JOIN users u ON u.id = c.teacher_id
        WHERE cs.user_id = ?
          AND (c.is_community = 0 OR c.is_community IS NULL)
          AND (cs.status = 'approved' OR cs.status IS NULL)
      `).all(user.id);

      hasRegularClass = regularClasses.length > 0;
      enrolledInTeacher = regularClasses.some((rc) => rc.teacher_username === owner);
      if (classIds.length > 0) {
        enrolledInCourseClass = regularClasses.some((rc) => classIds.includes(rc.id));
      }
    } catch {}
  }

  // 2. Nếu sinh viên thuộc lớp gắn với khóa học hoặc lớp của Giảng viên sở hữu khóa: CHO PHÉP
  if (enrolledInCourseClass || enrolledInTeacher) return true;

  // 3. Nếu đây là Khóa học Cộng đồng (isCommunity = true hoặc owner = admin):
  // - Học sinh vãng lai / chưa có lớp chính quy: CHO PHÉP XEM để tự do luyện tập
  // - Sinh viên ĐÃ có lớp chính quy của giảng viên khác: ẨN để tránh bị lặp 2 khóa học!
  if (isCommunityCourse) {
    if (!hasRegularClass) {
      const vis = courseMeta.visibility || 'public';
      return vis !== 'draft' && vis !== 'restricted';
    }
    return false;
  }

  return false;
}

export function canListCourse(courseMeta, user, db) {
  if (!courseMeta) return true;
  if (user?.role === 'admin') return true;
  if (courseMeta.isTemplate) return false;
  const vis = courseMeta.visibility || 'public';
  if (vis === 'draft' || vis === 'unlisted') return false;
  return canAccessCourse(courseMeta, user, db);
}

export function canAccessSet(s, user, coursesMeta, db) {
  if (!s) return false;
  if (user?.role === 'admin') return true;

  // Kiểm tra nếu khối bài này được giao trực tiếp cho lớp mà sinh viên đang học hoặc giảng viên đang phụ trách (hoặc lớp cộng đồng)
  if (db && user?.id) {
    try {
      if (user.role === 'teacher') {
        const assignedManaged = db.prepare(`
          SELECT 1 FROM classroom_assignments ca
          JOIN class_managers cm ON cm.classroom_id = ca.classroom_id
          WHERE ca.problem_set_id = ? AND cm.user_id = ?
          LIMIT 1
        `).get(s.id, user.id);
        if (assignedManaged) return true;
      } else {
        const assignedToClass = db.prepare(`
          SELECT 1 FROM classroom_assignments ca
          JOIN classrooms c ON c.id = ca.classroom_id
          LEFT JOIN classroom_students cs ON cs.classroom_id = ca.classroom_id AND cs.user_id = ?
          WHERE ca.problem_set_id = ?
            AND ((c.is_community = 1) OR (cs.user_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)))
          LIMIT 1
        `).get(user.id, s.id, user.id);
        if (assignedToClass) return true;
      }
    } catch {}
  }

  if (user?.role === 'teacher' && teacherManagesAnyClass(db, user, s.classIds)) {
    // Co-teacher manages at least one class explicitly linked to this set
  } else if (s.group && coursesMeta && coursesMeta[s.group]) {
    if (!canAccessCourse(coursesMeta[s.group], user, db)) return false;
  } else {
    // Khối không thuộc khóa nào: mặc định thuộc về tugle07 hoặc ownerUsername
    const owner = (s.ownerUsername || 'tugle07').toLowerCase();
    if (user?.role === 'teacher') {
      if (String(user.username || '').toLowerCase() !== owner) return false;
    } else {
      if (isUserAllowed(s.allowUsers, user)) return true;
      if (owner === 'admin') {
        let hasRegularClass = false;
        if (db && user?.id) {
          try {
            hasRegularClass = Boolean(db.prepare(`
              SELECT 1 FROM classroom_students cs
              JOIN classrooms c ON c.id = cs.classroom_id
              WHERE cs.user_id = ? AND (c.is_community = 0 OR c.is_community IS NULL) AND (cs.status = 'approved' OR cs.status IS NULL)
              LIMIT 1
            `).get(user.id));
          } catch {}
        }
        if (!hasRegularClass) return true;
      }
      if (db && user?.id) {
        try {
          const enrolled = db.prepare(`
            SELECT 1 FROM classroom_students cs
            JOIN classrooms c ON c.id = cs.classroom_id
            JOIN users u ON u.id = c.teacher_id
            WHERE LOWER(u.username) = ? AND cs.user_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
            LIMIT 1
          `).get(owner, user.id);
          if (enrolled) return true;
        } catch {}
      }
      return false;
    }
  }
  const vis = s.visibility || (s.status === 'draft' ? 'draft' : s.status === 'hidden' ? 'unlisted' : 'public');
  if (vis === 'draft') return false;
  if (vis === 'restricted') return isUserAllowed(s.allowUsers, user);
  return true; // 'public', 'unlisted'
}

export function canListSet(s, user, coursesMeta, db) {
  if (!s) return false;
  if (s.openAt && Date.parse(s.openAt) > Date.now()) {
    if (user?.role !== 'admin') return false;
  }
  const vis = s.visibility || (s.status === 'draft' ? 'draft' : s.status === 'hidden' ? 'unlisted' : 'public');
  if (vis === 'draft' || vis === 'unlisted') return false;
  return canAccessSet(s, user, coursesMeta, db);
}

export function canAccessProblem(p, user, catalog, coursesMeta, db) {
  if (!p || p.status === 'deleted') return false;
  if (user?.role === 'admin') return true;
  const vis = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
  if (vis === 'draft') return false;
  if (vis === 'restricted') return isUserAllowed(p.allowUsers, user);

  // 1. Nếu bài tập thuộc Thư viện đề chung của Admin -> Cho phép truy cập
  if (p.isLibrary) return true;

  // 2. Cô lập bài tập tự tạo giữa các Giảng viên (tránh lộ bài của GV A sang GV B hoặc SV lớp khác)
  if (db && p.origin === 'custom' && !p.overridesRepo && p.createdBy != null) {
    try {
      const creator = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(Number(p.createdBy));
      if (creator && creator.role === 'teacher') {
        if (user?.role === 'teacher') {
          if (Number(user.id) === Number(creator.id)) return true;
          if (catalog && catalog.sets) {
            const parentSets = catalog.sets.filter((s) => s.problems.includes(p.id));
            if (parentSets.some((s) => canAccessSet(s, user, coursesMeta, db))) return true;
          }
          // Hoặc bài nằm trong contest gắn với lớp mà giảng viên đồng quản trị
          try {
            const managedRows = db.prepare('SELECT classroom_id FROM class_managers WHERE user_id = ?').all(Number(user.id));
            const managedIds = new Set(managedRows.map((r) => Number(r.classroom_id)));
            if (managedIds.size > 0) {
              const contestRows = db.prepare(
                'SELECT c.settings FROM contest_problems cp JOIN contests c ON c.id = cp.contest_id WHERE cp.problem_id = ?',
              ).all(p.id);
              for (const cr of contestRows) {
                try {
                  const st = JSON.parse(cr.settings || '{}');
                  if (Array.isArray(st.classIds) && st.classIds.some((cid) => managedIds.has(Number(cid)))) return true;
                } catch {}
              }
            }
          } catch {}
          return false;
        }
        // Sinh viên: được truy cập nếu nằm trong allowUsers, hoặc học trong lớp do giảng viên đó (hoặc đồng giảng viên) phụ trách
        if (isUserAllowed(p.allowUsers, user)) return true;
        if (user?.id) {
          const enrolledWithCreator = db.prepare(`
            SELECT 1 FROM classroom_students cs
            JOIN class_managers cm ON cm.classroom_id = cs.classroom_id
            WHERE cs.user_id = ? AND cm.user_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
            LIMIT 1
          `).get(Number(user.id), Number(creator.id));
          if (enrolledWithCreator) return true;
        }
        if (catalog && catalog.sets) {
          const parentSets = catalog.sets.filter((s) => s.problems.includes(p.id));
          if (parentSets.some((s) => canAccessSet(s, user, coursesMeta, db))) return true;
        }
        return false;
      }
    } catch {}
  }

  // 3. Nếu bài tập thuộc các lớp/khối mà sinh viên được truy cập
  if (catalog && catalog.sets) {
    const parentSets = catalog.sets.filter((s) => s.problems.includes(p.id));
    if (parentSets.length > 0) {
      const anySetAccessible = parentSets.some((s) => canAccessSet(s, user, coursesMeta, db));
      if (!anySetAccessible) return false;
    }
  }
  return true;
}

export function canListProblem(p, s, user, coursesMeta) {
  if (!p || p.status === 'deleted') return false;
  if (user?.role === 'admin') return true;
  const vis = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
  if (vis === 'draft' || vis === 'unlisted') return false;
  if (vis === 'restricted') return isUserAllowed(p.allowUsers, user);
  return true;
}

const readIfExists = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

export function parseConfig(text) {
  const cfg = {};
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0 && !line.startsWith('#')) cfg[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return cfg;
}

function loadProblem(root, id, origin) {
  const base = path.join(root, id);
  const cfg = parseConfig(readIfExists(path.join(base, 'problem.txt')));
  const sampleIds = (cfg.samples || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return {
    id,
    origin,
    root,
    title: cfg.title || id,
    timeMs: Number(cfg.time_ms) || 1000,
    memoryMb: Number(cfg.memory_mb) || 256,
    tests: Number(cfg.tests) || 0,
    difficulty: cfg.difficulty || 'Trung bình',
    /* Bộ subtask mặc định soạn kèm bài (problems/<id>/subtasks.json); sai định dạng thì bỏ qua. */
    fileSubtasks: (() => {
      try {
        const raw = JSON.parse(readIfExists(path.join(base, 'subtasks.json')) || 'null');
        return raw ? normalizeSubtasks(raw, Number(cfg.tests) || 0).subtasks ?? null : null;
      } catch {
        return null;
      }
    })(),
    statement: readIfExists(path.join(base, 'statement.md')),
    hint: readIfExists(path.join(base, 'hint.md')).trim(),
    sampleTests: sampleIds,
    samples: sampleIds.map((n) => ({
      input: readIfExists(path.join(base, 'tests', `${n}.in`)).replace(/\s+$/, ''),
      output: readIfExists(path.join(base, 'tests', `${n}.out`)).replace(/\s+$/, ''),
    })),
  };
}

function repoIds(dir) {
  return readIfExists(path.join(dir, 'index.txt'))
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#') && ID_RE.test(s));
}

function customIds(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && ID_RE.test(d.name) && fs.existsSync(path.join(dir, d.name, 'problem.txt')))
    .map((d) => d.name)
    .sort();
}

function normalizeSet(s, i) {
  const visibility = parseVisibility(s.visibility, s.status);
  const allowUsers = normalizeAllowUsers(s.allowUsers);
  return {
    id: String(s.id),
    num: s.num || String(i + 1).padStart(2, '0'),
    short: s.short || String(s.title || '').split(' — ')[0] || s.id,
    title: s.title || s.id,
    ...(s.ownerUsername ? { ownerUsername: String(s.ownerUsername) } : {}),
    group: String(s.group || '').slice(0, 60),
    desc: s.desc || '',
    tags: Array.isArray(s.tags) ? s.tags : [],
    difficulty: s.difficulty || 'Trung bình',
    status: SET_STATUSES.includes(s.status) ? s.status : (visibility === 'draft' ? 'draft' : visibility === 'unlisted' ? 'hidden' : 'open'),
    visibility,
    allowUsers,
    classIds: normalizeClassIds(s.classIds),
    openAt: s.openAt || null,
    deadline: s.deadline || null,
    hue: Number.isFinite(s.hue) ? s.hue : (i * 70 + 200) % 360,
    problems: Array.isArray(s.problems) ? s.problems.map(String) : [],
  };
}

/* Danh mục đề + khối bài. Đề lấy từ 2 nguồn: repo (problems/, sửa qua git) và custom
 * (tạo trên trang Admin, lưu ở customDir). Khối bài và trạng thái bài lưu trong database. */
export function createCatalog({ db, repoDir, customDir }) {
  const catalog = { problems: [], problemMap: new Map(), sets: [], setMap: new Map(), repoDir, customDir };
  const listSets = db.prepare('SELECT data FROM problem_sets ORDER BY position, id');
  const listMeta = db.prepare('SELECT id, status, visibility, allow_users, tags, solution, subtasks, is_library, created_by FROM problem_meta');

  /* Khối mới thêm vào sets.json (qua git) được nạp vào DB đúng một lần; khối Admin đã xóa không bị nạp lại. */
  const seed = JSON.parse(readIfExists(path.join(repoDir, 'sets.json')) || '[]');
  const existing = db.prepare('SELECT id FROM problem_sets').all().map((r) => r.id);
  const seededRow = db.prepare("SELECT value FROM settings WHERE key = 'seeded_sets'").get();
  const seeded = new Set(seededRow ? JSON.parse(seededRow.value) : existing);
  const insert = db.prepare('INSERT INTO problem_sets (id, data, position) VALUES (?, ?, ?)');
  let position = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM problem_sets').get().p;
  seed.forEach((s, i) => {
    const id = String(s.id);
    if (seeded.has(id) || existing.includes(id)) return;
    insert.run(id, JSON.stringify(normalizeSet(s, i)), ++position);
    seeded.add(id);
  });
  db.prepare("INSERT INTO settings (key, value) VALUES ('seeded_sets', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    JSON.stringify([...seeded, ...existing.filter((id) => !seeded.has(id))]),
  );

  catalog.reload = () => {
    const meta = new Map(listMeta.all().map((m) => [m.id, m]));
    const repo = repoIds(repoDir);
    const custom = customIds(customDir);
    /* Bài repo đã được Admin chỉnh trên web: dùng bản trong customDir (overridesRepo), bản gốc vẫn còn để khôi phục. */
    const problems = [
      ...repo.map((id) => (custom.includes(id) ? { ...loadProblem(customDir, id, 'custom'), overridesRepo: true } : loadProblem(repoDir, id, 'repo'))),
      ...custom.filter((id) => !repo.includes(id)).map((id) => loadProblem(customDir, id, 'custom')),
    ].map((p) => {
      const m = meta.get(p.id);
      /* Subtask mặc định: Admin đã chỉnh (lưu DB) > soạn kèm bài (subtasks.json) > một subtask gồm toàn bộ test. */
      let custom = null;
      try {
        custom = m?.subtasks ? normalizeSubtasks(JSON.parse(m.subtasks), p.tests).subtasks ?? null : null;
      } catch {}
      const fallbackVis = m?.status === 'pub' ? 'public' : (p.origin === 'repo' ? 'public' : 'draft');
      const visibility = parseVisibility(m?.visibility, m?.status ? (m.status === 'pub' ? 'public' : 'draft') : fallbackVis);
      const allowUsers = normalizeAllowUsers(m?.allow_users);
      return {
        ...p,
        status: m?.status ?? (visibility === 'draft' ? 'draft' : 'pub'),
        visibility,
        allowUsers,
        isLibrary: m?.is_library === 1,
        createdBy: m?.created_by ?? null,
        tags: m?.tags ?? '',
        solution: m?.solution ?? '',
        subtasks: custom || p.fileSubtasks || defaultSubtasks(p.tests),
        subtasksSource: custom ? 'admin' : p.fileSubtasks ? 'file' : 'auto',
      };
    });
    const problemMap = new Map(problems.map((p) => [p.id, p]));
    const sets = listSets.all().map((r, i) => {
      const s = normalizeSet(JSON.parse(r.data), i);
      return { ...s, problems: s.problems.filter((pid) => problemMap.has(pid)) };
    });
    for (const p of problems) p.setId = sets.find((s) => s.problems.includes(p.id))?.id ?? null;
    Object.assign(catalog, { problems, problemMap, sets, setMap: new Map(sets.map((s) => [s.id, s])) });
  };

  catalog.canAccessCourse = (cm, user) => canAccessCourse(cm, user, db);
  catalog.canListCourse = (cm, user) => canListCourse(cm, user, db);
  catalog.canAccessSet = (s, user, cm) => canAccessSet(s, user, cm, db);
  catalog.canListSet = (s, user, cm) => canListSet(s, user, cm, db);
  catalog.canAccessProblem = (p, user, cm) => canAccessProblem(p, user, catalog, cm, db);
  catalog.canListProblem = (p, s, user, cm) => canListProblem(p, s, user, cm);

  /* Sinh viên chỉ thấy khối và bài khi có quyền hiển thị tương ứng. */
  catalog.isSetVisible = (s, user, cm) => canListSet(s, user, cm, db);
  catalog.visibleSets = (user, cm) => catalog.sets.filter((s) => canListSet(s, user, cm, db));
  catalog.visibleProblems = (s, user, cm) => s.problems.filter((pid) => {
    const p = catalog.problemMap.get(pid);
    return p && canListProblem(p, s, user, cm);
  });
  catalog.isProblemVisible = (p, user, cm) => canAccessProblem(p, user, catalog, cm, db);

  catalog.reload();
  return catalog;
}

export { normalizeSet };
