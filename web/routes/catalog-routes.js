import { Router } from 'express';

/* Trang chủ (các khối), danh sách bài trong khối, nội dung một bài. Sinh viên chỉ thấy khối
 * đang mở/đã đóng và bài đã xuất bản. Tất cả cần đăng nhập. */
export function catalogRoutes({ db, catalog, stats, auth, settings, contests }) {
  /* Bài đang bị khóa bởi cuộc thi đang diễn ra: ẩn khỏi phần luyện tập (chỉ vào được qua phòng thi).
   * Admin và chính Giảng viên phụ trách cuộc thi đó vẫn xem được; giảng viên khác hoặc sinh viên không xem được. */
  const lockedIdsFor = (user) => {
    if (!contests || user?.role === 'admin') return new Set();
    if (user?.role === 'teacher' && typeof contests.lockedProblemIdsForUser === 'function') {
      return contests.lockedProblemIdsForUser(user);
    }
    return contests.lockedProblemIds();
  };
  const r = Router();
  r.use(auth.requireUser);

  const ac = (pids, mine) => pids.filter((pid) => mine.get(pid) === 'ac').length;
  const publicSet = ({ problems, ...meta }, pids, mine) => ({ ...meta, count: pids.length, ac: ac(pids, mine) });

  const getCoursesMeta = () => {
    try {
      if (!db) return {};
      const row = db.prepare("SELECT value FROM settings WHERE key = 'course_meta'").get();
      return row && row.value ? JSON.parse(row.value) : {};
    } catch {
      return {};
    }
  };

  const buildHomeResume = (user, mine, coursesMeta, visSets) => {
    let lastAttempt = null;
    const upcomingDeadlines = [];
    if (!db || !user?.id) return { lastAttempt, upcomingDeadlines };

    const attempts = db.prepare(`
      SELECT problem_id, started_at
      FROM problem_attempts
      WHERE user_id = ? AND ac_at IS NULL
      ORDER BY started_at DESC
      LIMIT 20
    `).all(user.id);

    for (const att of attempts) {
      if (mine.get(att.problem_id) === 'ac') continue;
      const p = catalog.problemMap.get(att.problem_id);
      if (!p || !catalog.canAccessProblem(p, user, coursesMeta)) continue;
      const parentSet =
        visSets.find((s) => s.problems.includes(p.id)) ||
        catalog.sets.find((s) => s.problems.includes(p.id) && catalog.canAccessSet(s, user, coursesMeta));
      lastAttempt = {
        problemId: p.id,
        title: p.title,
        difficulty: p.difficulty || 'Trung bình',
        startedAt: att.started_at,
        status: mine.get(p.id) || '',
        setId: parentSet?.id || null,
        setTitle: parentSet?.short || parentSet?.title || null,
      };
      break;
    }

    const now = Date.now();
    const limitMs = now + 48 * 3600_000;
    const rawAssignments = db.prepare(`
      SELECT ca.id, ca.classroom_id, ca.title, ca.problem_set_id,
             COALESCE(ca.deadline, ca.end_at) AS due_at,
             ca.is_timed,
             c.name AS class_name, c.class_code
      FROM classroom_assignments ca
      JOIN classrooms c ON c.id = ca.classroom_id
      JOIN classroom_students cs ON cs.classroom_id = ca.classroom_id
      WHERE cs.user_id = ?
        AND (cs.status = 'approved' OR cs.status IS NULL)
        AND COALESCE(ca.deadline, ca.end_at) IS NOT NULL
    `).all(user.id);

    const parsedDue = [];
    for (const row of rawAssignments) {
      const raw = row.due_at;
      const dueAt = typeof raw === 'number'
        ? raw
        : (/^\d+$/.test(String(raw)) ? Number(raw) : Date.parse(String(raw)));
      if (!Number.isFinite(dueAt) || dueAt <= now || dueAt > limitMs) continue;
      parsedDue.push({ row, dueAt });
    }
    parsedDue.sort((a, b) => a.dueAt - b.dueAt);

    for (const { row, dueAt } of parsedDue.slice(0, 2)) {
      const s = catalog.setMap.get(row.problem_set_id);
      const pids = s
        ? catalog.visibleProblems(s, user, coursesMeta)
        : (catalog.problemMap.has(row.problem_set_id) ? [row.problem_set_id] : []);
      const solvedCount = pids.filter((pid) => mine.get(pid) === 'ac').length;
      upcomingDeadlines.push({
        id: row.id,
        classroomId: row.classroom_id,
        className: row.class_name,
        classCode: row.class_code || '',
        title: row.title,
        problemSetId: row.problem_set_id,
        setTitle: s?.title || row.title,
        deadline: dueAt,
        isTimed: Boolean(row.is_timed),
        solvedCount,
        totalCount: pids.length,
      });
    }

    return { lastAttempt, upcomingDeadlines };
  };

  r.get('/home', (req, res) => {
    const mine = stats.myProblemStatus(req.user.id);
    const solved = [...mine.values()].filter((v) => v === 'ac').length;
    const coursesMeta = getCoursesMeta();
    const filteredCoursesMeta = {};
    for (const [name, cm] of Object.entries(coursesMeta)) {
      if (catalog.canListCourse(cm, req.user)) {
        filteredCoursesMeta[name] = cm;
      }
    }
    const visSets = catalog.visibleSets(req.user, coursesMeta);
    const resume = buildHomeResume(req.user, mine, coursesMeta, visSets);
    res.json({
      summary: { solved, tried: mine.size, streak: stats.streak(req.user.id) },
      banner: settings.banner,
      sets: visSets.map((s) => publicSet(s, catalog.visibleProblems(s, req.user, coursesMeta), mine)),
      coursesMeta: filteredCoursesMeta,
      resume,
    });
  });

  r.get('/courses/:name', (req, res) => {
    const courseName = decodeURIComponent(req.params.name).trim();
    const coursesMeta = getCoursesMeta();
    const courseMeta = coursesMeta[courseName] || {};
    if (!catalog.canAccessCourse(courseMeta, req.user)) {
      const vis = courseMeta.visibility || 'public';
      if (vis === 'restricted') {
        return res.status(403).json({ error: 'Khóa học này chỉ dành cho tài khoản được chỉ định', code: 'restricted' });
      }
      return res.status(404).json({ error: 'Không tìm thấy khóa học' });
    }
    const isAdmin = req.user.role === 'admin';
    const mine = stats.myProblemStatus(req.user.id);
    const courseSets = (isAdmin ? catalog.sets : catalog.sets.filter((s) => catalog.canAccessSet(s, req.user, coursesMeta)))
      .filter((s) => (s.group || '').trim() === courseName);
    res.json({
      name: courseName,
      meta: courseMeta,
      sets: courseSets.map((s) => publicSet(s, isAdmin ? s.problems : catalog.visibleProblems(s, req.user, coursesMeta), mine)),
    });
  });

  r.get('/courses/:name/leaderboard', (req, res) => {
    const courseName = decodeURIComponent(req.params.name).trim();
    const coursesMeta = getCoursesMeta();
    const courseMeta = coursesMeta[courseName] || {};
    if (!catalog.canAccessCourse(courseMeta, req.user)) {
      return res.status(403).json({ error: 'Không có quyền truy cập khóa học' });
    }
    const isAdmin = req.user.role === 'admin';
    const courseSets = (isAdmin ? catalog.sets : catalog.sets.filter((s) => catalog.canAccessSet(s, req.user, coursesMeta)))
      .filter((s) => (s.group || '').trim() === courseName);
    if (!courseSets.length && !courseMeta.badge) return res.status(404).json({ error: 'Không tìm thấy khóa học' });
    const pids = [...new Set(courseSets.flatMap((s) => (isAdmin ? s.problems : catalog.visibleProblems(s, req.user, coursesMeta))))];
    const { rows: leaderboard, myRank } = stats.setLeaderboard(pids, req.user.id);
    const { classSize } = stats.classStats();
    res.json({
      course: courseName,
      totalSets: courseSets.length,
      totalProblems: pids.length,
      classSize,
      leaderboard,
      myRank,
    });
  });

  r.get('/sets/:id', (req, res) => {
    const set = catalog.setMap.get(req.params.id);
    const coursesMeta = getCoursesMeta();
    if (!set || !catalog.canAccessSet(set, req.user, coursesMeta)) {
      if (set && set.visibility === 'restricted') {
        return res.status(403).json({ error: 'Khối bài tập này chỉ dành cho tài khoản được chỉ định', code: 'restricted' });
      }
      return res.status(404).json({ error: 'Không tìm thấy khối bài' });
    }
    const isAdmin = req.user.role === 'admin';
    const pids = isAdmin ? set.problems : catalog.visibleProblems(set, req.user, coursesMeta);
    const mine = stats.myProblemStatus(req.user.id);
    const { classSize, solved } = stats.classStats();
    const { rows: leaderboard, myRank } = stats.setLeaderboard(pids, req.user.id);
    res.json({
      set: { ...publicSet(set, pids, mine), classSize },
      problems: pids.map((pid) => {
        const p = catalog.problemMap.get(pid);
        const n = solved.get(pid) || 0;
        return {
          id: p.id,
          title: p.title,
          difficulty: p.difficulty,
          solved: n,
          acRate: classSize ? Math.round((n / classSize) * 100) : 0,
          my: mine.get(pid) || '',
          visibility: p.visibility,
        };
      }),
      leaderboard,
      myRank,
    });
  });

  r.get('/problems', (req, res) => {
    const coursesMeta = getCoursesMeta();
    const mine = stats.myProblemStatus(req.user.id);
    const { classSize, solved } = stats.classStats();

    const friendSolvedMap = new Map();
    if (db && req.user?.id) {
      const friendRows = db.prepare(`
        SELECT s.problem_id, COUNT(DISTINCT s.user_id) AS cnt
        FROM submissions s
        JOIN (
          SELECT addressee_id AS friend_id FROM friendships WHERE requester_id = ? AND status = 'accepted'
          UNION
          SELECT requester_id AS friend_id FROM friendships WHERE addressee_id = ? AND status = 'accepted'
        ) f ON f.friend_id = s.user_id
        WHERE s.verdict = 'AC' AND s.contest_id IS NULL
        GROUP BY s.problem_id
      `).all(req.user.id, req.user.id);
      for (const row of friendRows) {
        friendSolvedMap.set(row.problem_id, Number(row.cnt) || 0);
      }
    }

    const locked = lockedIdsFor(req.user);
    const accessibleProblems = catalog.problems.filter(
      (p) => catalog.canAccessProblem(p, req.user, coursesMeta) && !locked.has(p.id),
    );

    const list = accessibleProblems.map((p) => {
      const parentSets = catalog.sets.filter((s) => s.problems.includes(p.id) && catalog.canAccessSet(s, req.user, coursesMeta));
      const courses = [...new Set(parentSets.map((s) => (s.group || '').trim()).filter(Boolean))];
      if (p.isLibrary && !courses.includes('Thư viện đề')) {
        courses.push('Thư viện đề');
      }
      const setTitles = parentSets.map((s) => s.title || s.short);

      let rawTags = [];
      if (Array.isArray(p.tags)) {
        rawTags = p.tags;
      } else if (typeof p.tags === 'string' && p.tags.trim()) {
        try {
          const parsed = JSON.parse(p.tags);
          if (Array.isArray(parsed)) rawTags = parsed;
          else rawTags = p.tags.split(/[,;\n]/);
        } catch {
          rawTags = p.tags.split(/[,;\n]/);
        }
      }
      for (const s of parentSets) {
        if (Array.isArray(s.tags)) rawTags.push(...s.tags);
      }
      const tags = [...new Set(rawTags.map((t) => String(t).trim()).filter(Boolean))];

      const n = solved.get(p.id) || 0;
      const friendSolvedCount = friendSolvedMap.get(p.id) || 0;
      return {
        id: p.id,
        title: p.title,
        difficulty: p.difficulty || 'Trung bình',
        tags,
        courses,
        setTitles,
        setId: parentSets[0]?.id || null,
        solved: n,
        acRate: classSize ? Math.round((n / classSize) * 100) : 0,
        my: mine.get(p.id) || '',
        isLibrary: Boolean(p.isLibrary),
        friendSolved: friendSolvedCount > 0,
        friendSolvedCount,
      };
    });

    res.json({
      problems: list,
      totalCount: list.length,
      classSize,
    });
  });

  r.get('/problems/:id', (req, res) => {
    const p = catalog.problemMap.get(req.params.id);
    const coursesMeta = getCoursesMeta();
    if (p && lockedIdsFor(req.user).has(p.id)) {
      return res.status(404).json({ error: 'Không tìm thấy đề' });
    }
    if (!p || !catalog.canAccessProblem(p, req.user, coursesMeta)) {
      if (p && p.visibility === 'restricted') {
        return res.status(403).json({ error: 'Bài tập này chỉ dành cho tài khoản được chỉ định', code: 'restricted' });
      }
      return res.status(404).json({ error: 'Không tìm thấy đề' });
    }
    stats.recordProblemView(req.user.id, p.id);
    const setId = typeof req.query.set === 'string' ? req.query.set.trim() : null;
    const set =
      (setId && catalog.setMap.get(setId)) ||
      catalog.sets.find((s) => catalog.canAccessSet(s, req.user, coursesMeta) && s.problems.includes(p.id));
    const courseMeta = set && set.group ? coursesMeta[set.group] : null;

    let defaultLang = courseMeta?.defaultLang || '';
    if (!defaultLang && courseMeta?.tech) {
      const t = courseMeta.tech.toLowerCase();
      if (t.includes('c++20') || t.includes('cpp20')) defaultLang = 'cpp20';
      else if (t.includes('c++14') || t.includes('cpp14')) defaultLang = 'cpp14';
      else if (t.includes('c++') || t.includes('cpp') || t.includes('g++')) defaultLang = 'cpp';
      else if (t.includes('pypy')) defaultLang = 'pypy3';
      else if (t.includes('py') || t.includes('python')) defaultLang = 'py';
      else if (t.includes('node') || t.includes('javascript') || /\bjs\b/.test(t)) defaultLang = 'js';
      else if (t.includes('c11') || t.includes('gcc') || /\bc\b/.test(t)) defaultLang = 'c';
    }
    const allowed = settings?.allowedLangs || ['c'];
    if (!defaultLang || !allowed.includes(defaultLang)) {
      defaultLang = allowed[0] || 'c';
    }

    const { root, solution, ...pub } = p;
    res.json({
      ...pub,
      set: set ? { id: set.id, short: set.short, title: set.title, group: set.group } : null,
      course: set?.group ? { name: set.group, defaultLang, tech: courseMeta?.tech || '' } : null,
      my: stats.myProblemStatus(req.user.id).get(p.id) || '',
      allowedLangs: allowed,
      defaultLang,
    });
  });

  return r;
}
