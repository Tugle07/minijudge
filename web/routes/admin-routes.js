import crypto from 'node:crypto';
import { Router } from 'express';

import { hashPassword } from '../lib/auth.js';
import { normalizeSet, SET_STATUSES } from '../lib/problems.js';

const PAGE = 20;
const SORTS = { id: 's.id', time: 's.time_ms', memory: 's.memory_kb' };
const DAY = 86_400_000;
const TZ = 7 * 3600_000;
const SET_ID_RE = /^[a-z0-9_-]{1,24}$/;

export function adminRoutes({ db, catalog, auth, queue, judge, settings, adminStats }) {
  const r = Router();
  r.use(auth.requireAdmin);

  /* ---------- Dashboard ---------- */
  r.get('/dashboard', async (req, res) => {
    const range = ['today', '7d', '30d'].includes(req.query.range) ? req.query.range : 'today';
    let health;
    try {
      health = await judge.health();
    } catch {
      health = { ok: false };
    }
    res.json({ ...adminStats.dashboard(range, req.user, req.query.classId), judge: { ok: Boolean(health.ok), queue: queue.pending } });
  });

  const parseClassIds = (val) =>
    (Array.isArray(val) ? val : [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 100);

  const teacherManagedSetOf = (userId) =>
    new Set(db.prepare('SELECT classroom_id FROM class_managers WHERE user_id = ?').all(userId).map((r) => Number(r.classroom_id)));

  const canTeacherManageCourse = (teacherUser, _courseName, meta = {}, managedClassIds = null) => {
    if (!teacherUser || teacherUser.role !== 'teacher') return false;
    const owner = String(meta?.ownerUsername || 'tugle07').trim().toLowerCase();
    if (owner === String(teacherUser.username || '').trim().toLowerCase()) return true;
    const courseClassIds = parseClassIds(meta?.classIds);
    if (!courseClassIds.length) return false;
    const managed = managedClassIds || teacherManagedSetOf(teacherUser.id);
    return courseClassIds.some((cid) => managed.has(cid));
  };

  const canTeacherManageSet = (teacherUser, setObj, metaMap = {}, managedClassIds = null) => {
    if (!teacherUser || teacherUser.role !== 'teacher') return false;
    const courseMeta = setObj.group ? metaMap[setObj.group] : null;
    const owner = String(courseMeta?.ownerUsername || setObj.ownerUsername || 'tugle07').trim().toLowerCase();
    if (owner === String(teacherUser.username || '').trim().toLowerCase()) return true;
    const managed = managedClassIds || teacherManagedSetOf(teacherUser.id);
    if (!managed.size) return false;
    if (parseClassIds(setObj.classIds).some((cid) => managed.has(cid))) return true;
    if (courseMeta && parseClassIds(courseMeta.classIds).some((cid) => managed.has(cid))) return true;
    const assigned = db.prepare(`
      SELECT 1 FROM classroom_assignments ca
      JOIN class_managers cm ON cm.classroom_id = ca.classroom_id
      WHERE ca.problem_set_id = ? AND cm.user_id = ?
      LIMIT 1
    `).get(setObj.id, teacherUser.id);
    return Boolean(assigned);
  };

  const ownerRoleCache = (username) => {
    if (!username) return 'admin';
    const row = db.prepare('SELECT role FROM users WHERE LOWER(username) = ?').get(String(username).trim().toLowerCase());
    return row?.role || 'admin';
  };

  /* ---------- Khối bài ---------- */
  const saveSets = (sets) => {
    db.exec('BEGIN');
    try {
      db.exec('DELETE FROM problem_sets');
      const ins = db.prepare('INSERT INTO problem_sets (id, data, position) VALUES (?, ?, ?)');
      sets.forEach((s, i) => ins.run(s.id, JSON.stringify(s), i));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    catalog.reload();
  };
  const rawSets = () => db.prepare('SELECT data FROM problem_sets ORDER BY position, id').all().map((x, i) => normalizeSet(JSON.parse(x.data), i));

  r.get('/sets', (req, res) => {
    const completion = adminStats.setCompletion(req.user);
    let subMap;
    if (req.user?.role === 'teacher') {
      const subs = db.prepare(`
        SELECT problem_id, COUNT(*) AS n FROM submissions 
        WHERE user_id IN (
          SELECT cs.user_id FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id 
          WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
        )
        GROUP BY problem_id
      `).all(req.user.id);
      subMap = new Map(subs.map((s) => [s.problem_id, s.n]));
    } else {
      const subs = db.prepare('SELECT problem_id, COUNT(*) AS n FROM submissions GROUP BY problem_id').all();
      subMap = new Map(subs.map((s) => [s.problem_id, s.n]));
    }
    const scope = String(req.query.scope || '').trim().toLowerCase();
    const metaMap = getCoursesMeta();
    let allSets = rawSets();
    if (req.user?.role === 'teacher') {
      const managed = teacherManagedSetOf(req.user.id);
      allSets = allSets.filter((s) => canTeacherManageSet(req.user, s, metaMap, managed));
    } else if (req.user?.role === 'admin' && (scope === 'system' || scope === 'teacher')) {
      allSets = allSets.filter((s) => {
        const owner = (s.group && metaMap[s.group]?.ownerUsername) || s.ownerUsername || 'admin';
        const isTeacher = ownerRoleCache(owner) === 'teacher';
        return scope === 'teacher' ? isTeacher : !isTeacher;
      });
    }
    res.json(
      allSets.map((s) => {
        const owner = (s.group && metaMap[s.group]?.ownerUsername) || s.ownerUsername || 'admin';
        const isTeacherOwned = ownerRoleCache(owner) === 'teacher';
        return {
          ...s,
          ownerUsername: owner,
          isTeacherOwned,
          completion: completion.get(s.id) ?? 0,
          submissions: s.problems.reduce((t, p) => t + (subMap.get(p) || 0), 0),
        };
      }),
    );
  });

  r.put('/sets/:id', (req, res) => {
    const b = req.body ?? {};
    const isNew = req.params.id === 'new';
    const id = isNew ? String(b.id || `k${Date.now().toString(36)}`).toLowerCase() : req.params.id;
    if (!SET_ID_RE.test(id)) return res.status(400).json({ error: 'Mã khối không hợp lệ' });
    const errors = {};
    if (typeof b.title !== 'string' || !b.title.trim()) errors.title = 'Nhập tên khối';
    if (b.openAt && b.deadline && b.deadline <= b.openAt) errors.deadline = 'Hạn nộp phải sau thời gian mở';
    if (Object.keys(errors).length) return res.status(400).json({ error: 'Thông tin chưa hợp lệ', fields: errors });

    const sets = rawSets();
    const idx = sets.findIndex((s) => s.id === id);
    if (isNew && idx >= 0) return res.status(409).json({ error: 'Mã khối đã tồn tại' });
    if (!isNew && idx < 0) return res.status(404).json({ error: 'Không tìm thấy khối' });

    if (req.user?.role === 'teacher') {
      const metaMap = getCoursesMeta();
      if (!isNew && idx >= 0) {
        if (!canTeacherManageSet(req.user, sets[idx], metaMap)) {
          return res.status(403).json({ error: 'Bạn chỉ có quyền chỉnh sửa khối bài tập của mình' });
        }
      }
    }

    const canViewProblem = (user, p) => {
      if (!user || !p) return false;
      if (user.role === 'admin') return true;
      if (p.createdBy != null && Number(p.createdBy) === Number(user.id)) return true;
      if (p.status === 'deleted') return false;
      const vis = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
      if (p.status !== 'pub' || vis === 'draft') return false;
      const isSysOrAdmin = Boolean(p.isLibrary) || p.origin === 'repo' || Boolean(p.overridesRepo) || p.createdBy == null ||
        db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'admin'").get(Number(p.createdBy));
      if (isSysOrAdmin) return Boolean(p.isLibrary) || vis === 'public';
      if (user.role === 'teacher') {
        const metaMap = getCoursesMeta();
        return catalog.sets.filter((st) => st.problems.includes(p.id)).some((st) => canTeacherManageSet(user, st, metaMap));
      }
      return false;
    };
    const targetProblems = Array.isArray(b.problems)
      ? [...new Set(b.problems.map(String))].filter((p) => catalog.problemMap.has(p))
      : [];
    for (const pid of targetProblems) {
      const p = catalog.problemMap.get(pid);
      if (!canViewProblem(req.user, p) || p.status === 'deleted') {
        return res.status(403).json({ error: `Bạn không có quyền thêm bài ${pid} vào khối bài tập` });
      }
    }

    const set = normalizeSet(
      {
        ...(idx >= 0 ? sets[idx] : {}),
        id,
        ownerUsername: idx >= 0 ? (sets[idx].ownerUsername || (req.user?.role === 'teacher' ? req.user.username : 'tugle07')) : (req.user?.username || 'tugle07'),
        title: b.title.trim().slice(0, 120),
        short: String(b.short || b.title.split(' — ')[0]).trim().slice(0, 40),
        num: String(b.num || (idx >= 0 ? sets[idx].num : String(sets.length + 1).padStart(2, '0'))).slice(0, 4),
        group: String(b.group ?? (idx >= 0 ? sets[idx].group : '')).trim().slice(0, 60),
        desc: String(b.desc || '').slice(0, 200),
        tags: Array.isArray(b.tags) ? b.tags.map((t) => String(t).slice(0, 30)).slice(0, 10) : [],
        difficulty: ['Dễ', 'Trung bình', 'Khó'].includes(b.difficulty) ? b.difficulty : 'Trung bình',
        status: SET_STATUSES.includes(b.status) ? b.status : 'draft',
        visibility: b.visibility,
        allowUsers: b.allowUsers,
        classIds: b.classIds !== undefined ? parseClassIds(b.classIds) : (idx >= 0 ? sets[idx].classIds || [] : []),
        openAt: b.openAt || null,
        deadline: b.deadline || null,
        hue: Number.isFinite(Number(b.hue)) ? Number(b.hue) : 200,
        problems: targetProblems,
      },
      idx >= 0 ? idx : sets.length,
    );
    if (idx >= 0) sets[idx] = set;
    else sets.push(set);
    saveSets(sets);
    res.json(set);
  });

  r.patch('/sets/:id/status', (req, res) => {
    const sets = rawSets();
    const s = sets.find((x) => x.id === req.params.id);
    if (!s) return res.status(404).json({ error: 'Không tìm thấy khối' });
    if (req.user?.role === 'teacher') {
      const metaMap = getCoursesMeta();
      if (!canTeacherManageSet(req.user, s, metaMap)) {
        return res.status(403).json({ error: 'Bạn chỉ có quyền thay đổi trạng thái khối bài tập của mình' });
      }
    }
    if (req.body?.visibility && ['public', 'unlisted', 'restricted', 'draft'].includes(req.body.visibility)) {
      s.visibility = req.body.visibility;
      if (s.visibility === 'draft') s.status = 'draft';
      else if (s.visibility === 'unlisted') s.status = 'hidden';
      else s.status = 'open';
    } else if (SET_STATUSES.includes(req.body?.status)) {
      s.status = req.body.status;
      if (s.status === 'draft') s.visibility = 'draft';
      else if (s.status === 'hidden') s.visibility = 'unlisted';
      else s.visibility = 'public';
    } else {
      return res.status(400).json({ error: 'Yêu cầu không hợp lệ' });
    }
    saveSets(sets);
    res.json(s);
  });

  r.put('/sets-order', (req, res) => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ Admin mới có quyền sắp xếp thứ tự khối bài hệ thống' });
    }
    const order = Array.isArray(req.body?.order) ? req.body.order : [];
    const sets = rawSets();
    sets.sort((a, b) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(b.id) + 1 || 1e9));
    saveSets(sets);
    res.json({ ok: true });
  });

  r.delete('/sets/:id', (req, res) => {
    const sets = rawSets();
    const s = sets.find((x) => x.id === req.params.id);
    if (!s) return res.status(404).json({ error: 'Không tìm thấy khối' });
    if (req.user?.role === 'teacher') {
      const metaMap = getCoursesMeta();
      if (!canTeacherManageSet(req.user, s, metaMap)) {
        return res.status(403).json({ error: 'Bạn chỉ có quyền xóa khối bài tập của mình' });
      }
    }
    saveSets(sets.filter((s) => s.id !== req.params.id));
    res.json({ ok: true });
  });

  r.post('/sets-batch', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (!ids.length) return res.status(400).json({ error: 'Chưa chọn khối bài nào' });
    const { group, status, visibility } = req.body ?? {};
    const sets = rawSets();
    const metaMap = getCoursesMeta();
    let updated = 0;
    const managed = req.user?.role === 'teacher' ? teacherManagedSetOf(req.user.id) : null;
    for (const s of sets) {
      if (ids.includes(s.id)) {
        if (req.user?.role === 'teacher' && !canTeacherManageSet(req.user, s, metaMap, managed)) continue;
        if (typeof group === 'string') s.group = group.trim().slice(0, 60);
        if (visibility && ['public', 'unlisted', 'restricted', 'draft'].includes(visibility)) {
          s.visibility = visibility;
          if (s.visibility === 'draft') s.status = 'draft';
          else if (s.visibility === 'unlisted') s.status = 'hidden';
          else s.status = 'open';
        } else if (SET_STATUSES.includes(status)) {
          s.status = status;
          if (s.status === 'draft') s.visibility = 'draft';
          else if (s.status === 'hidden') s.visibility = 'unlisted';
          else s.visibility = 'public';
        }
        updated++;
      }
    }
    if (updated) saveSets(sets);
    res.json({ ok: true, updated });
  });

  /* ---------- Khóa học (Courses CRUD) ---------- */
  function getCoursesMeta() {
    try {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'course_meta'").get();
      return row && row.value ? JSON.parse(row.value) : {};
    } catch {
      return {};
    }
  }

  function saveCoursesMeta(meta) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('course_meta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(meta));
  }

  r.get('/courses', (req, res) => {
    const scope = String(req.query.scope || '').trim().toLowerCase();
    const sets = rawSets();
    const coursesMap = new Map();
    for (const s of sets) {
      const g = (s.group || '').trim();
      if (!g) continue;
      if (!coursesMap.has(g)) {
        coursesMap.set(g, { name: g, sets: [] });
      }
      coursesMap.get(g).sets.push({ id: s.id, title: s.title, num: s.num, problemCount: s.problems.length, status: s.status });
    }
    const metaMap = getCoursesMeta();
    for (const [name, m] of Object.entries(metaMap)) {
      if (name && !coursesMap.has(name) && m) {
        coursesMap.set(name, { name, sets: [] });
      }
    }
    let courses = Array.from(coursesMap.values()).map((c) => {
      const m = metaMap[c.name] || {};
      if (!m.ownerUsername) {
        m.ownerUsername = 'tugle07';
      }
      const isSys = Boolean(m.isTemplate || m.isCommunity) || ownerRoleCache(m.ownerUsername) === 'admin';
      return {
        name: c.name,
        setCount: c.sets.length,
        problemCount: c.sets.reduce((t, s) => t + s.problemCount, 0),
        sets: c.sets,
        meta: { ...m, classIds: parseClassIds(m.classIds) },
        isTeacherOwned: !isSys,
      };
    });

    if (req.user?.role === 'teacher') {
      const managed = teacherManagedSetOf(req.user.id);
      courses = courses.filter((c) => canTeacherManageCourse(req.user, c.name, c.meta, managed));
    } else if (req.user?.role === 'admin' && (scope === 'system' || scope === 'teacher')) {
      courses = courses.filter((c) => (scope === 'teacher' ? c.isTeacherOwned : !c.isTeacherOwned));
    }

    res.json(courses);
  });

  /* Lấy danh sách các Khóa học mẫu của Admin để gợi ý cho Giảng viên */
  r.get('/courses/templates', (req, res) => {
    const sets = rawSets();
    const coursesMap = new Map();
    for (const s of sets) {
      const g = (s.group || '').trim();
      if (!g) continue;
      if (!coursesMap.has(g)) {
        coursesMap.set(g, { name: g, sets: [] });
      }
      coursesMap.get(g).sets.push({ id: s.id, title: s.title, num: s.num, problemCount: s.problems.length, status: s.status });
    }
    const metaMap = getCoursesMeta();
    const templates = [];
    for (const [name, c] of coursesMap.entries()) {
      const m = metaMap[name] || {};
      if (m.isTemplate) {
        templates.push({
          name,
          setCount: c.sets.length,
          problemCount: c.sets.reduce((t, s) => t + s.problemCount, 0),
          sets: c.sets,
          meta: { ...m, isTemplate: true },
        });
      }
    }
    res.json(templates);
  });

  /* Nhân bản trọn gói 1 Khóa học mẫu (kèm toàn bộ các Khối bài tập) sang Giảng viên */
  r.post('/courses/clone-template', (req, res) => {
    const { templateName, newName, visibility = 'draft' } = req.body || {};
    const cleanNewName = String(newName || '').trim().slice(0, 60);
    if (!cleanNewName) return res.status(400).json({ error: 'Tên khóa học không được để trống' });
    if (!templateName) return res.status(400).json({ error: 'Vui lòng chọn khóa học mẫu cần nhân bản' });

    const metaMap = getCoursesMeta();
    if (metaMap[cleanNewName]) {
      return res.status(400).json({ error: 'Tên khóa học này đã tồn tại. Vui lòng chọn tên khác.' });
    }

    const templateMeta = metaMap[templateName];
    if (!templateMeta || (!templateMeta.isTemplate && req.user?.role !== 'admin')) {
      return res.status(404).json({ error: 'Không tìm thấy khóa học mẫu hợp lệ' });
    }

    const sets = rawSets();
    const templateSets = sets.filter((s) => (s.group || '').trim() === templateName);
    if (!templateSets.length) {
      return res.status(404).json({ error: 'Khóa học mẫu không có khối bài tập nào để nhân bản' });
    }

    const teacherUsername = (req.user?.username || 'teacher').toLowerCase();
    const tsKey = Date.now().toString(36);
    const newSets = [];

    templateSets.forEach((ts, idx) => {
      // Tạo unique ID mới cho khối bài của giáo viên
      const newSetId = `set_${teacherUsername}_${tsKey}_${idx + 1}`;
      const cloned = {
        ...ts,
        id: newSetId,
        group: cleanNewName,
        ownerUsername: req.user?.username || 'teacher',
        title: ts.title,
        short: ts.short,
        problems: Array.isArray(ts.problems) ? [...ts.problems] : [],
        tags: Array.isArray(ts.tags) ? [...ts.tags] : [],
        status: ts.status || 'open',
      };
      newSets.push(cloned);
    });

    sets.push(...newSets);
    saveSets(sets);

    metaMap[cleanNewName] = {
      ...templateMeta,
      ownerUsername: req.user?.username || 'teacher',
      isTemplate: false,
      visibility: ['public', 'unlisted', 'restricted', 'draft'].includes(visibility) ? visibility : 'draft',
      allowUsers: [],
    };
    saveCoursesMeta(metaMap);

    res.json({
      ok: true,
      name: cleanNewName,
      clonedSetsCount: newSets.length,
      meta: metaMap[cleanNewName],
    });
  });

  r.post('/courses', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'Tên khóa học không được để trống' });
    const rawSetIds = req.body?.setIds !== undefined ? req.body.setIds : req.body?.sets;
    const setIds = Array.isArray(rawSetIds) ? rawSetIds.map(String) : [];
    const sets = rawSets();
    let updated = false;
    for (const s of sets) {
      if (setIds.includes(s.id)) {
        s.group = name;
        updated = true;
      }
    }
    if (updated) saveSets(sets);

    const metaMap = getCoursesMeta();
    metaMap[name] = {
      ownerUsername: req.user?.username || 'tugle07',
      visibility: ['public', 'unlisted', 'restricted', 'draft'].includes(req.body?.visibility) ? req.body.visibility : 'public',
      allowUsers: Array.isArray(req.body?.allowUsers)
        ? req.body.allowUsers.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
        : typeof req.body?.allowUsers === 'string'
          ? req.body.allowUsers.split(/[\r\n,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
          : [],
      defaultLang: String(req.body?.defaultLang || '').trim().slice(0, 10),
      badge: String(req.body?.badge || '').slice(0, 50),
      tech: String(req.body?.tech || '').slice(0, 50),
      sub: String(req.body?.sub || '').slice(0, 160),
      dept: String(req.body?.dept || '').slice(0, 100),
      theme: String(req.body?.theme || 'blue').slice(0, 30),
      rating: String(req.body?.rating || '').slice(0, 80),
      schedule: String(req.body?.schedule || '').slice(0, 100),
      customSetsLabel: String(req.body?.customSetsLabel || '').slice(0, 80),
      customProblemsLabel: String(req.body?.customProblemsLabel || '').slice(0, 80),
      customColor: String(req.body?.customColor || '').slice(0, 50),
      infoItems: Array.isArray(req.body?.infoItems)
        ? req.body.infoItems.slice(0, 6).map((it) => ({
            icon: String(it?.icon || '•').slice(0, 10),
            text: String(it?.text || '').slice(0, 100),
          }))
        : [],
      highlights: Array.isArray(req.body?.highlights)
        ? req.body.highlights.map((h) => String(h).slice(0, 120)).filter(Boolean).slice(0, 6)
        : [],
      isTemplate: req.user?.role === 'admin' ? Boolean(req.body?.isTemplate) : false,
      isCommunity: req.user?.role === 'admin' ? Boolean(req.body?.isCommunity) : false,
      classIds: parseClassIds(req.body?.classIds),
    };
    saveCoursesMeta(metaMap);

    res.json({ ok: true, name, assignedCount: setIds.length, meta: metaMap[name] });
  });

  r.put('/courses/:name', (req, res) => {
    const oldName = decodeURIComponent(req.params.name).trim();
    const newName = String(req.body?.newName || req.body?.name || oldName).trim().slice(0, 60);
    if (!newName) return res.status(400).json({ error: 'Tên khóa học không được để trống' });
    const rawSetIds = req.body?.setIds !== undefined ? req.body.setIds : req.body?.sets;
    const setIds = Array.isArray(rawSetIds) ? rawSetIds.map(String) : null;
    const sets = rawSets();
    let changed = false;
    for (const s of sets) {
      if (s.group === oldName) {
        if (setIds !== null) {
          s.group = setIds.includes(s.id) ? newName : '';
        } else {
          s.group = newName;
        }
        changed = true;
      } else if (setIds !== null && setIds.includes(s.id)) {
        s.group = newName;
        changed = true;
      }
    }
    if (changed) saveSets(sets);

    const metaMap = getCoursesMeta();
    const existingMeta = metaMap[oldName] || {};
    if (req.user?.role === 'teacher') {
      if (!canTeacherManageCourse(req.user, oldName, existingMeta)) {
        return res.status(403).json({ error: 'Bạn chỉ có quyền quản trị khóa học của mình' });
      }
    }
    if (oldName !== newName) {
      delete metaMap[oldName];
    }
    metaMap[newName] = {
      ...existingMeta,
      visibility: req.body?.visibility && ['public', 'unlisted', 'restricted', 'draft'].includes(req.body.visibility)
        ? req.body.visibility
        : (existingMeta.visibility || 'public'),
      allowUsers: req.body?.allowUsers !== undefined
        ? (Array.isArray(req.body.allowUsers)
            ? req.body.allowUsers.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)
            : typeof req.body.allowUsers === 'string'
              ? req.body.allowUsers.split(/[\r\n,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean)
              : [])
        : (existingMeta.allowUsers || []),
      defaultLang: req.body?.defaultLang !== undefined ? String(req.body.defaultLang).trim().slice(0, 10) : (existingMeta.defaultLang || ''),
      badge: req.body?.badge !== undefined ? String(req.body.badge).slice(0, 50) : (existingMeta.badge || ''),
      tech: req.body?.tech !== undefined ? String(req.body.tech).slice(0, 50) : (existingMeta.tech || ''),
      sub: req.body?.sub !== undefined ? String(req.body.sub).slice(0, 160) : (existingMeta.sub || ''),
      dept: req.body?.dept !== undefined ? String(req.body.dept).slice(0, 100) : (existingMeta.dept || ''),
      theme: req.body?.theme !== undefined ? String(req.body.theme).slice(0, 30) : (existingMeta.theme || 'blue'),
      rating: req.body?.rating !== undefined ? String(req.body.rating).slice(0, 80) : (existingMeta.rating || ''),
      schedule: req.body?.schedule !== undefined ? String(req.body.schedule).slice(0, 100) : (existingMeta.schedule || ''),
      customSetsLabel: req.body?.customSetsLabel !== undefined ? String(req.body.customSetsLabel).slice(0, 80) : (existingMeta.customSetsLabel || ''),
      customProblemsLabel: req.body?.customProblemsLabel !== undefined ? String(req.body.customProblemsLabel).slice(0, 80) : (existingMeta.customProblemsLabel || ''),
      customColor: req.body?.customColor !== undefined ? String(req.body.customColor).slice(0, 50) : (existingMeta.customColor || ''),
      infoItems: Array.isArray(req.body?.infoItems)
        ? req.body.infoItems.slice(0, 6).map((it) => ({
            icon: String(it?.icon || '•').slice(0, 10),
            text: String(it?.text || '').slice(0, 100),
          }))
        : (existingMeta.infoItems || []),
      highlights: Array.isArray(req.body?.highlights)
        ? req.body.highlights.map((h) => String(h).slice(0, 120)).filter(Boolean).slice(0, 6)
        : (existingMeta.highlights || []),
      isTemplate: req.user?.role === 'admin' && req.body?.isTemplate !== undefined
        ? Boolean(req.body.isTemplate)
        : Boolean(existingMeta.isTemplate),
      isCommunity: req.user?.role === 'admin' && req.body?.isCommunity !== undefined
        ? Boolean(req.body.isCommunity)
        : Boolean(existingMeta.isCommunity),
      classIds: req.body?.classIds !== undefined ? parseClassIds(req.body.classIds) : parseClassIds(existingMeta.classIds),
    };
    saveCoursesMeta(metaMap);

    res.json({ ok: true, name: newName, meta: metaMap[newName] });
  });

  r.delete('/courses/:name', (req, res) => {
    const name = decodeURIComponent(req.params.name).trim();
    const metaMap = getCoursesMeta();
    if (req.user?.role === 'teacher') {
      if (!canTeacherManageCourse(req.user, name, metaMap[name] || {})) {
        return res.status(403).json({ error: 'Bạn chỉ có quyền xóa khóa học của mình' });
      }
    }
    const sets = rawSets();
    let changed = false;
    for (const s of sets) {
      if (s.group === name) {
        s.group = '';
        changed = true;
      }
    }
    if (changed) saveSets(sets);

    if (metaMap[name]) {
      delete metaMap[name];
      saveCoursesMeta(metaMap);
    }
    res.json({ ok: true });
  });

  /* ---------- Bài nộp ---------- */
  r.get('/submissions', (req, res) => {
    const where = [];
    const args = [];
    const { user, problem, set, verdict, date, classId } = req.query;

    if (req.user?.role === 'teacher') {
      where.push(`s.user_id IN (
        SELECT cs.user_id FROM classroom_students cs 
        JOIN classrooms c ON c.id = cs.classroom_id 
        WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
      )`);
      args.push(req.user.id);
    }

    if (classId && classId !== 'all' && Number.isInteger(Number(classId))) {
      where.push(`s.user_id IN (
        SELECT cs.user_id FROM classroom_students cs
        WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      )`);
      args.push(Number(classId));
    }

    if (user) where.push('(u.username LIKE ? OR u.full_name LIKE ?)') && args.push(`%${String(user).slice(0, 30)}%`, `%${String(user).slice(0, 30)}%`);
    if (problem && problem !== 'all') where.push('s.problem_id = ?') && args.push(String(problem));
    if (set && set !== 'all') {
      const pids = catalog.setMap.get(String(set))?.problems ?? [];
      where.push(`s.problem_id IN (${pids.map(() => '?').join(',') || "''"})`);
      args.push(...pids);
    }
    if (verdict && verdict !== 'all') where.push('s.verdict = ?') && args.push(String(verdict));
    if (date === 'today' || date === 'yday') {
      const today = Math.floor((Date.now() + TZ) / DAY) * DAY - TZ;
      const from = date === 'today' ? today : today - DAY;
      where.push('s.created_at >= ? AND s.created_at < ?');
      args.push(from, from + DAY);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const sortCol = SORTS[req.query.sort] || SORTS.id;
    const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
    const page = Math.max(0, Number(req.query.page) || 0);
    const base = `FROM submissions s JOIN users u ON u.id = s.user_id ${clause}`;
    const total = db.prepare(`SELECT COUNT(*) AS n ${base}`).get(...args).n;
    const rows = db
      .prepare(
        `SELECT s.id, s.problem_id, s.verdict, s.time_ms, s.memory_kb, s.tests_passed, s.test_count, COALESCE(s.lang, 'c') AS lang, s.created_at, u.username, u.full_name AS fullName, u.avatar
         ${base} ORDER BY ${sortCol} ${dir}, s.id DESC LIMIT ${PAGE} OFFSET ${page * PAGE}`,
      )
      .all(...args);
    res.json({ total, page, pageSize: PAGE, rows: rows.map((x) => ({ ...x, title: catalog.problemMap.get(x.problem_id)?.title ?? x.problem_id })) });
  });

  r.get('/submissions/:id', (req, res) => {
    let sql = 'SELECT s.*, u.username, u.full_name AS fullName, u.avatar FROM submissions s JOIN users u ON u.id = s.user_id WHERE s.id = ?';
    const params = [Number(req.params.id)];
    if (req.user?.role === 'teacher') {
      sql += ` AND s.user_id IN (
        SELECT cs.user_id FROM classroom_students cs 
        JOIN classrooms c ON c.id = cs.classroom_id 
        WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
      )`;
      params.push(req.user.id);
    }
    const row = db.prepare(sql).get(...params);
    if (!row) return res.status(404).json({ error: 'Không tìm thấy bài nộp' });
    res.json({
      id: row.id,
      username: row.username,
      fullName: row.fullName || '',
      avatar: row.avatar || '',
      problemId: row.problem_id,
      title: catalog.problemMap.get(row.problem_id)?.title ?? row.problem_id,
      verdict: row.verdict,
      timeMs: row.time_ms,
      memoryKb: row.memory_kb,
      testsPassed: row.tests_passed,
      testCount: row.test_count,
      tests: row.tests_json ? JSON.parse(row.tests_json) : [],
      compileLog: row.compile_log,
      failOutput: row.fail_output || null,
      source: row.source,
      lang: row.lang || 'c',
      createdAt: row.created_at,
    });
  });

  r.post('/rejudge', (req, res) => {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
    const reset = req.user?.role === 'teacher'
      ? db.prepare(
          `UPDATE submissions SET verdict = 'PENDING', time_ms = NULL, memory_kb = NULL, tests_passed = NULL, tests_json = NULL, compile_log = NULL, fail_output = NULL
           WHERE id = ? AND verdict != 'PENDING' AND user_id IN (
             SELECT cs.user_id FROM classroom_students cs
             WHERE cs.classroom_id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?)
               AND (cs.status = 'approved' OR cs.status IS NULL)
           )`,
        )
      : db.prepare(
          "UPDATE submissions SET verdict = 'PENDING', time_ms = NULL, memory_kb = NULL, tests_passed = NULL, tests_json = NULL, compile_log = NULL, fail_output = NULL WHERE id = ? AND verdict != 'PENDING'",
        );
    let n = 0;
    for (const id of ids) {
      const info = req.user?.role === 'teacher' ? reset.run(id, req.user.id) : reset.run(id);
      if (info.changes) {
        queue.push(id);
        n += 1;
      }
    }
    res.json({ queued: n });
  });

  /* ---------- Người dùng ---------- */
  r.get('/users', (req, res) => {
    let whereClause = '';
    const params = [];
    if (req.user?.role === 'teacher') {
      whereClause = `WHERE u.id IN (
        SELECT cs.user_id FROM classroom_students cs 
        JOIN classrooms c ON c.id = cs.classroom_id 
        WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
      )`;
      params.push(req.user.id);
    }
    const metaMap = getCoursesMeta();
    const courseCounts = new Map();
    for (const m of Object.values(metaMap)) {
      const owner = String(m?.ownerUsername || '').trim().toLowerCase();
      if (owner) courseCounts.set(owner, (courseCounts.get(owner) || 0) + 1);
    }
    const now = Date.now();
    const ONLINE_WINDOW_MS = 15 * 60 * 1000;
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.full_name AS fullName, u.avatar, u.role, u.locked, u.last_seen, u.created_at,
           (SELECT COUNT(DISTINCT problem_id) FROM submissions s WHERE s.user_id = u.id AND s.verdict = 'AC') AS solved,
           (SELECT COUNT(1) FROM classroom_teachers ct JOIN classrooms c ON c.id = ct.classroom_id WHERE ct.user_id = u.id AND ct.kind = 'ta' AND ct.status = 'active') AS taClasses,
           (SELECT COUNT(DISTINCT classroom_id) FROM class_managers cm WHERE cm.user_id = u.id) AS classCount
         FROM users u ${whereClause} ORDER BY u.username COLLATE NOCASE`,
      )
      .all(...params)
      .map((u) => ({
        ...u,
        online: Boolean(!u.locked && u.last_seen && now - Number(u.last_seen) <= ONLINE_WINDOW_MS),
        courseCount: courseCounts.get(String(u.username || '').toLowerCase()) || 0,
      }));
    res.json(rows);
  });

  r.patch('/users/:id', (req, res) => {
    const id = Number(req.params.id);
    const user = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(id);
    if (!user) return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    const { role, locked, avatar } = req.body ?? {};
    if (id === req.user.id && (role === 'student' || locked === true)) {
      return res.status(400).json({ error: 'Không thể tự hạ quyền hoặc tự khóa tài khoản của mình' });
    }
    if (req.user?.role === 'teacher') {
      if (user.role !== 'student') {
        return res.status(403).json({ error: 'Giảng viên chỉ có quyền quản trị sinh viên trong lớp của mình' });
      }
      const isEnrolled = db.prepare(`
        SELECT 1 FROM classroom_students cs
        JOIN classrooms c ON c.id = cs.classroom_id
        WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND cs.user_id = ?
      `).get(req.user.id, id);
      if (!isEnrolled) {
        return res.status(403).json({ error: 'Sinh viên này không thuộc lớp của bạn' });
      }
      if (role && role !== 'student') {
        return res.status(403).json({ error: 'Giảng viên không thể phân quyền admin hoặc teacher' });
      }
    }
    if (role === 'admin' || role === 'teacher' || role === 'student') db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
    if (typeof locked === 'boolean') {
      db.prepare('UPDATE users SET locked = ? WHERE id = ?').run(locked ? 1 : 0, id);
      if (locked) auth.endAllSessions(id);
    }
    if (typeof avatar === 'string') {
      db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, id);
    }
    res.json(db.prepare('SELECT id, username, role, locked FROM users WHERE id = ?').get(id));
  });

  r.post('/users/:id/reset-password', (req, res) => {
    const id = Number(req.params.id);
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(id);
    if (!target) return res.status(404).json({ error: 'Không tìm thấy người dùng' });
    if (req.user?.role === 'teacher') {
      if (target.role !== 'student') {
        return res.status(403).json({ error: 'Giảng viên chỉ có quyền đặt lại mật khẩu cho sinh viên trong lớp của mình' });
      }
      const isEnrolled = db.prepare(`
        SELECT 1 FROM classroom_students cs
        JOIN classrooms c ON c.id = cs.classroom_id
        WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND cs.user_id = ?
      `).get(req.user.id, id);
      if (!isEnrolled) {
        return res.status(403).json({ error: 'Sinh viên này không thuộc lớp của bạn' });
      }
    }
    const temp = `mj-${crypto.randomBytes(5).toString('hex')}`;
    const { hash, salt } = hashPassword(temp);
    db.prepare('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?').run(hash, salt, id);
    auth.endAllSessions(id);
    res.json({ tempPassword: temp });
  });

  /* ---------- Cài đặt ---------- */
  r.get('/settings', (_req, res) => {
    res.json({
      registerCode: settings.registerCode,
      allowRegister: settings.allowRegister,
      banner: settings.banner,
      allowedLangs: settings.allowedLangs,
      langConfig: settings.langConfig,
      langCatalog: settings.langCatalog,
    });
  });

  r.put('/settings', (req, res) => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền cập nhật cài đặt hệ thống' });
    }
    settings.update(req.body ?? {});
    res.json({
      registerCode: settings.registerCode,
      allowRegister: settings.allowRegister,
      banner: settings.banner,
      allowedLangs: settings.allowedLangs,
      langConfig: settings.langConfig,
      langCatalog: settings.langCatalog,
    });
  });

  return r;
}
