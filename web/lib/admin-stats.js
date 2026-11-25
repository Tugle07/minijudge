const HOUR = 3600_000;
const DAY = 24 * HOUR;
const TZ_MS = 7 * HOUR; /* giờ Việt Nam */
const VERDICTS = ['AC', 'WA', 'TLE', 'MLE', 'RE', 'CE'];

const startOfDay = (ms) => Math.floor((ms + TZ_MS) / DAY) * DAY - TZ_MS;
const pad = (n) => String(n).padStart(2, '0');
const dayLabel = (ms) => {
  const d = new Date(ms + TZ_MS);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
};

/* Khoảng thời gian của dashboard: [from, to) và khoảng liền trước cùng độ dài để so sánh. */
export function rangeOf(range, now = Date.now()) {
  const today = startOfDay(now);
  const days = range === '30d' ? 30 : range === '7d' ? 7 : 1;
  const from = today - (days - 1) * DAY;
  return { from, to: now, prevFrom: from - days * DAY, prevTo: from, days };
}

export function createAdminStats(db, catalog) {
  const q = (sql) => db.prepare(sql);
  const countUsers = q("SELECT COUNT(*) AS n FROM users WHERE role = 'student'");
  const newUsers = q("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND created_at >= ?");
  const subsIn = q("SELECT verdict, created_at FROM submissions WHERE created_at >= ? AND created_at < ? AND verdict NOT IN ('PENDING', 'IE')");
  const subsCount = q('SELECT COUNT(*) AS n FROM submissions WHERE created_at >= ? AND created_at < ?');
  const active = q('SELECT COUNT(*) AS n FROM users WHERE last_seen >= ?');
  const triedSolved = q(`
    SELECT problem_id, COUNT(DISTINCT user_id) AS tried,
           COUNT(DISTINCT CASE WHEN verdict = 'AC' THEN user_id END) AS solved
    FROM submissions WHERE verdict NOT IN ('PENDING', 'IE') GROUP BY problem_id`);
  const acPairs = q("SELECT DISTINCT s.user_id, s.problem_id FROM submissions s JOIN users u ON u.id = s.user_id WHERE s.verdict = 'AC' AND u.role = 'student'");
  const topStudentsQ = q(`
    SELECT u.id, u.username, u.full_name AS fullName, u.avatar,
           COUNT(DISTINCT s.problem_id) AS solved,
           COUNT(*) AS tries
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    WHERE s.verdict = 'AC' AND s.contest_id IS NULL AND u.role = 'student'
    GROUP BY u.id
    ORDER BY solved DESC, tries ASC
    LIMIT 5`);
  const punchRows = q("SELECT created_at FROM submissions WHERE verdict NOT IN ('PENDING', 'IE') AND created_at >= ?");
  const feed = q(`
    SELECT s.id, s.problem_id, s.verdict, s.time_ms, s.memory_kb, s.created_at, u.username, u.full_name AS fullName, u.avatar FROM submissions s JOIN users u ON u.id = s.user_id
    ORDER BY s.id DESC LIMIT 12`);

  /* Queries phân quyền cho từng Giảng viên: chỉ lấy học sinh thuộc các lớp của giảng viên đó */
  const teacherSub = `
    SELECT cs.user_id FROM classroom_students cs 
    JOIN classrooms c ON c.id = cs.classroom_id 
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
  `;
  const teacherCountUsers = q(`
    SELECT COUNT(DISTINCT cs.user_id) AS n 
    FROM classroom_students cs 
    JOIN classrooms c ON c.id = cs.classroom_id 
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
  `);
  const teacherNewUsers = q(`
    SELECT COUNT(DISTINCT cs.user_id) AS n 
    FROM classroom_students cs 
    JOIN classrooms c ON c.id = cs.classroom_id 
    JOIN users u ON u.id = cs.user_id
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL) 
      AND (cs.joined_at >= ? OR cs.approved_at >= ? OR u.created_at >= ?)
  `);
  const teacherSubsIn = q(`
    SELECT s.verdict, s.created_at 
    FROM submissions s 
    WHERE s.created_at >= ? AND s.created_at < ? 
      AND s.verdict NOT IN ('PENDING', 'IE')
      AND s.user_id IN (${teacherSub})
  `);
  const teacherSubsCount = q(`
    SELECT COUNT(*) AS n 
    FROM submissions s 
    WHERE s.created_at >= ? AND s.created_at < ? 
      AND s.user_id IN (${teacherSub})
  `);
  const teacherActive = q(`
    SELECT COUNT(DISTINCT u.id) AS n 
    FROM users u 
    JOIN classroom_students cs ON cs.user_id = u.id 
    JOIN classrooms c ON c.id = cs.classroom_id 
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL) AND u.last_seen >= ?
  `);
  const teacherTriedSolved = q(`
    SELECT s.problem_id, COUNT(DISTINCT s.user_id) AS tried,
           COUNT(DISTINCT CASE WHEN s.verdict = 'AC' THEN s.user_id END) AS solved
    FROM submissions s 
    WHERE s.verdict NOT IN ('PENDING', 'IE')
      AND s.user_id IN (${teacherSub})
    GROUP BY s.problem_id
  `);
  const teacherAcPairs = q(`
    SELECT DISTINCT s.user_id, s.problem_id 
    FROM submissions s 
    WHERE s.verdict = 'AC'
      AND s.user_id IN (${teacherSub})
  `);
  const teacherTopStudentsQ = q(`
    SELECT u.id, u.username, u.full_name AS fullName, u.avatar,
           COUNT(DISTINCT s.problem_id) AS solved,
           COUNT(*) AS tries
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    WHERE s.verdict = 'AC' AND s.contest_id IS NULL
      AND s.user_id IN (${teacherSub})
    GROUP BY u.id
    ORDER BY solved DESC, tries ASC
    LIMIT 5
  `);
  const teacherPunchRows = q(`
    SELECT s.created_at 
    FROM submissions s 
    WHERE s.verdict NOT IN ('PENDING', 'IE') AND s.created_at >= ?
      AND s.user_id IN (${teacherSub})
  `);
  const teacherFeed = q(`
    SELECT s.id, s.problem_id, s.verdict, s.time_ms, s.memory_kb, s.created_at, u.username, u.full_name AS fullName, u.avatar 
    FROM submissions s 
    JOIN users u ON u.id = s.user_id
    WHERE s.user_id IN (${teacherSub})
    ORDER BY s.id DESC LIMIT 12
  `);
  const allPendingRequests = q("SELECT COUNT(*) AS n FROM classroom_students WHERE status = 'pending'");
  const teacherPendingRequests = q(`
    SELECT COUNT(*) AS n
    FROM classroom_students cs
    JOIN classrooms c ON c.id = cs.classroom_id
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?)
      AND cs.status = 'pending'
  `);
  const allUpcomingDeadlines = q(`
    SELECT ca.id, ca.classroom_id, c.name AS class_name, ca.title, ca.problem_set_id,
           COALESCE(ca.deadline, ca.end_at) AS due_at, ca.is_timed
    FROM classroom_assignments ca
    JOIN classrooms c ON c.id = ca.classroom_id
    WHERE COALESCE(ca.deadline, ca.end_at) IS NOT NULL
      AND COALESCE(ca.deadline, ca.end_at) >= ?
    ORDER BY due_at ASC
    LIMIT 10
  `);
  const teacherUpcomingDeadlines = q(`
    SELECT ca.id, ca.classroom_id, c.name AS class_name, ca.title, ca.problem_set_id,
           COALESCE(ca.deadline, ca.end_at) AS due_at, ca.is_timed
    FROM classroom_assignments ca
    JOIN classrooms c ON c.id = ca.classroom_id
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?)
      AND COALESCE(ca.deadline, ca.end_at) IS NOT NULL
      AND COALESCE(ca.deadline, ca.end_at) >= ?
    ORDER BY due_at ASC
    LIMIT 10
  `);
  const teacherManagedClasses = q(`
    SELECT c.id, c.name
    FROM classrooms c
    WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?)
    ORDER BY c.id ASC
  `);
  const allClassesForStruggling = q('SELECT id, name FROM classrooms ORDER BY id ASC');
  const classAssignmentsQ = q(`
    SELECT problem_set_id FROM classroom_assignments
    WHERE classroom_id = ? AND (end_at IS NULL OR end_at > ?)
  `);
  const problemSetDataQ = q('SELECT data FROM problem_sets WHERE id = ?');

  /* Queries lọc theo đúng 1 lớp học cụ thể (classroom_id = ?) */
  const classSub = `
    SELECT cs.user_id FROM classroom_students cs
    WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
  `;
  const classCountUsers = q(`
    SELECT COUNT(DISTINCT cs.user_id) AS n
    FROM classroom_students cs
    WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
  `);
  const classNewUsers = q(`
    SELECT COUNT(DISTINCT cs.user_id) AS n
    FROM classroom_students cs
    JOIN users u ON u.id = cs.user_id
    WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL)
      AND (cs.joined_at >= ? OR cs.approved_at >= ? OR u.created_at >= ?)
  `);
  const classSubsIn = q(`
    SELECT s.verdict, s.created_at
    FROM submissions s
    WHERE s.created_at >= ? AND s.created_at < ?
      AND s.verdict NOT IN ('PENDING', 'IE')
      AND s.user_id IN (${classSub})
  `);
  const classSubsCount = q(`
    SELECT COUNT(*) AS n
    FROM submissions s
    WHERE s.created_at >= ? AND s.created_at < ?
      AND s.user_id IN (${classSub})
  `);
  const classActive = q(`
    SELECT COUNT(DISTINCT u.id) AS n
    FROM users u
    JOIN classroom_students cs ON cs.user_id = u.id
    WHERE cs.classroom_id = ? AND (cs.status = 'approved' OR cs.status IS NULL) AND u.last_seen >= ?
  `);
  const classTriedSolved = q(`
    SELECT s.problem_id, COUNT(DISTINCT s.user_id) AS tried,
           COUNT(DISTINCT CASE WHEN s.verdict = 'AC' THEN s.user_id END) AS solved
    FROM submissions s
    WHERE s.verdict NOT IN ('PENDING', 'IE')
      AND s.user_id IN (${classSub})
    GROUP BY s.problem_id
  `);
  const classAcPairs = q(`
    SELECT DISTINCT s.user_id, s.problem_id
    FROM submissions s
    WHERE s.verdict = 'AC'
      AND s.user_id IN (${classSub})
  `);
  const classTopStudentsQ = q(`
    SELECT u.id, u.username, u.full_name AS fullName, u.avatar,
           COUNT(DISTINCT s.problem_id) AS solved,
           COUNT(*) AS tries
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    WHERE s.verdict = 'AC' AND s.contest_id IS NULL
      AND s.user_id IN (${classSub})
    GROUP BY u.id
    ORDER BY solved DESC, tries ASC
    LIMIT 5
  `);
  const classPunchRows = q(`
    SELECT s.created_at
    FROM submissions s
    WHERE s.verdict NOT IN ('PENDING', 'IE') AND s.created_at >= ?
      AND s.user_id IN (${classSub})
  `);
  const classFeed = q(`
    SELECT s.id, s.problem_id, s.verdict, s.time_ms, s.memory_kb, s.created_at, u.username, u.full_name AS fullName, u.avatar
    FROM submissions s
    JOIN users u ON u.id = s.user_id
    WHERE s.user_id IN (${classSub})
    ORDER BY s.id DESC LIMIT 12
  `);
  const classPendingRequests = q(`
    SELECT COUNT(*) AS n
    FROM classroom_students cs
    WHERE cs.classroom_id = ? AND cs.status = 'pending'
  `);
  const classUpcomingDeadlines = q(`
    SELECT ca.id, ca.classroom_id, c.name AS class_name, ca.title, ca.problem_set_id,
           COALESCE(ca.deadline, ca.end_at) AS due_at, ca.is_timed
    FROM classroom_assignments ca
    JOIN classrooms c ON c.id = ca.classroom_id
    WHERE ca.classroom_id = ?
      AND COALESCE(ca.deadline, ca.end_at) IS NOT NULL
      AND COALESCE(ca.deadline, ca.end_at) >= ?
    ORDER BY due_at ASC
    LIMIT 10
  `);

  function resolveClassId(user, rawClassId) {
    if (!rawClassId || rawClassId === 'all') return null;
    const cid = Number(rawClassId);
    if (!Number.isInteger(cid) || cid <= 0) return null;
    if (user?.role === 'teacher') {
      const managed = teacherManagedClasses.all(user.id);
      if (!managed.some((c) => c.id === cid)) return null;
    }
    return cid;
  }

  function getStrugglingStudents(user, cid = null) {
    const isTeacher = user?.role === 'teacher';
    let classes = isTeacher ? teacherManagedClasses.all(user.id) : allClassesForStruggling.all();
    if (cid) classes = classes.filter((c) => c.id === cid);
    const now = Date.now();
    const since = now - 14 * DAY;
    const results = [];

    for (const cls of classes) {
      const assignRows = classAssignmentsQ.all(cls.id, now);
      const pids = new Set();
      for (const r of assignRows) {
        if (!r.problem_set_id) continue;
        if (catalog.problemMap.has(r.problem_set_id)) pids.add(r.problem_set_id);
        try {
          const pset = problemSetDataQ.get(r.problem_set_id);
          if (pset) {
            const d = JSON.parse(pset.data);
            for (const p of d.problems || []) pids.add(p);
          } else {
            pids.add(r.problem_set_id);
          }
        } catch {}
      }
      if (!pids.size) continue;

      const allowedPids = [...pids];
      const placeholders = allowedPids.map(() => '?').join(',');
      const subs = db.prepare(`
        SELECT s.id, s.user_id, u.username, u.full_name, s.problem_id, s.verdict, s.created_at
        FROM submissions s
        JOIN users u ON u.id = s.user_id
        JOIN classroom_students cs ON cs.user_id = s.user_id AND cs.classroom_id = ?
        WHERE (cs.status = 'approved' OR cs.status IS NULL)
          AND s.problem_id IN (${placeholders})
          AND s.verdict NOT IN ('PENDING', 'IE')
          AND NOT EXISTS (
            SELECT 1 FROM submissions s2
            WHERE s2.user_id = s.user_id AND s2.problem_id = s.problem_id AND s2.verdict = 'AC'
          )
        ORDER BY s.created_at DESC, s.id DESC
      `).all(cls.id, ...allowedPids);

      const groups = new Map();
      for (const s of subs) {
        const key = `${s.user_id}:${s.problem_id}`;
        let g = groups.get(key);
        if (!g) {
          g = {
            userId: s.user_id,
            username: s.username,
            fullName: s.full_name || '',
            classroomId: cls.id,
            className: cls.name,
            problemId: s.problem_id,
            problemTitle: catalog.problemMap.get(s.problem_id)?.title || s.problem_id,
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

      for (const g of groups.values()) {
        if (g.consecutiveNonAc >= 2 || g.recentUnresolved >= 3) {
          const { consecutiveNonAc, recentUnresolved, streakBroken, ...item } = g;
          results.push(item);
        }
      }
    }

    return results.sort((a, b) => b.lastAt - a.lastAt || b.lastSubId - a.lastSubId).slice(0, 15);
  }

  function series(range, rows, r) {
    if (range === 'today') {
      const vals = Array(24).fill(0);
      for (const s of rows) vals[Math.floor((s.created_at - r.from) / HOUR)] += 1;
      return { unit: 'giờ', vals, labels: ['0h', '6h', '12h', '18h', '23h'] };
    }
    const vals = Array(r.days).fill(0);
    for (const s of rows) vals[Math.floor((s.created_at - r.from) / DAY)] += 1;
    const step = Math.max(1, Math.floor((r.days - 1) / 4));
    const labels = [];
    for (let i = 0; i < r.days; i += step) labels.push(dayLabel(r.from + i * DAY));
    return { unit: 'ngày', vals, labels };
  }

  function setCompletion(user, cid = null) {
    const isTeacher = user?.role === 'teacher';
    const students = cid ? classCountUsers.get(cid).n : isTeacher ? teacherCountUsers.get(user.id).n : countUsers.get().n;
    const solvedBy = new Map();
    const rows = cid ? classAcPairs.all(cid) : isTeacher ? teacherAcPairs.all(user.id) : acPairs.all();
    for (const { user_id, problem_id } of rows) {
      if (!solvedBy.has(user_id)) solvedBy.set(user_id, new Set());
      solvedBy.get(user_id).add(problem_id);
    }
    return new Map(
      catalog.sets.map((s) => {
        const pids = s.problems;
        const done = pids.length ? [...solvedBy.values()].filter((set) => pids.every((p) => set.has(p))).length : 0;
        return [s.id, students ? Math.round((done / students) * 100) : 0];
      }),
    );
  }

  function getPunchCard(sinceMs, user, cid = null) {
    const matrix = Array.from({ length: 7 }, () => Array(24).fill(0));
    const isTeacher = user?.role === 'teacher';
    const rows = cid ? classPunchRows.all(sinceMs, cid) : isTeacher ? teacherPunchRows.all(sinceMs, user.id) : punchRows.all(sinceMs);
    let max = 0;
    let peak = { day: 5, hour: 20, count: 0 };
    for (const r of rows) {
      const d = new Date(r.created_at + TZ_MS);
      const day = (d.getUTCDay() + 6) % 7; /* 0=T2, ..., 6=CN */
      const hour = d.getUTCHours();
      matrix[day][hour] += 1;
      if (matrix[day][hour] > max) {
        max = matrix[day][hour];
        peak = { day, hour, count: max };
      }
    }
    return { matrix, max, peak, total: rows.length };
  }

  function getSkillRadar(user, cid = null) {
    const isTeacher = user?.role === 'teacher';
    const students = (cid ? classCountUsers.get(cid).n : isTeacher ? teacherCountUsers.get(user.id).n : countUsers.get().n) || 1;
    const modules = [
      { key: 'io', name: 'Nhập xuất & Toán tử', sets: ['ch01'] },
      { key: 'branch', name: 'Cấu trúc rẽ nhánh', sets: ['ch02'] },
      { key: 'loop', name: 'Vòng lặp & Hình sao', sets: ['ch03'] },
      { key: 'func', name: 'Hàm con & Số học', sets: ['ch04'] },
      { key: 'array', name: 'Mảng & Chuỗi ký tự', sets: ['ch06', 'ch07', 'ch08', 'ch09'] },
      { key: 'ptr', name: 'Con trỏ & Đệ quy', sets: ['ch05', 'ch10', 'ch11'] },
    ];
    const setMap = new Map(catalog.sets.map((s) => [s.id, s.problems]));
    const solvedMap = new Map();
    const rows = cid ? classAcPairs.all(cid) : isTeacher ? teacherAcPairs.all(user.id) : acPairs.all();
    for (const { user_id, problem_id } of rows) {
      if (!solvedMap.has(problem_id)) solvedMap.set(problem_id, new Set());
      solvedMap.get(problem_id).add(user_id);
    }
    return modules.map((m) => {
      const pids = m.sets.flatMap((sid) => setMap.get(sid) || []);
      const userSet = new Set();
      for (const pid of pids) {
        const users = solvedMap.get(pid);
        if (users) {
          for (const uid of users) userSet.add(uid);
        }
      }
      const rate = Math.round((userSet.size / students) * 100);
      return { key: m.key, name: m.name, rate, solvedStudents: userSet.size, totalProblems: pids.length };
    });
  }

  return {
    setCompletion,

    dashboard(range, user, rawClassId = 'all') {
      const isTeacher = user?.role === 'teacher';
      const cid = resolveClassId(user, rawClassId);
      const r = rangeOf(range);
      const rows = cid ? classSubsIn.all(r.from, r.to, cid) : isTeacher ? teacherSubsIn.all(r.from, r.to, user.id) : subsIn.all(r.from, r.to);
      const prev = cid ? classSubsIn.all(r.prevFrom, r.prevTo, cid) : isTeacher ? teacherSubsIn.all(r.prevFrom, r.prevTo, user.id) : subsIn.all(r.prevFrom, r.prevTo);
      const acRate = (list) => (list.length ? Math.round((list.filter((s) => s.verdict === 'AC').length / list.length) * 100) : 0);
      const dist = VERDICTS.map((v) => ({ verdict: v, n: rows.filter((s) => s.verdict === v).length }));
      const triedRows = cid ? classTriedSolved.all(cid) : isTeacher ? teacherTriedSolved.all(user.id) : triedSolved.all();
      const stats = new Map(triedRows.map((x) => [x.problem_id, x]));
      const hardest = [...stats.values()]
        .filter((x) => x.tried >= 2 && catalog.problemMap.has(x.problem_id))
        .map((x) => ({ id: x.problem_id, title: catalog.problemMap.get(x.problem_id).title, tried: x.tried, solved: x.solved, rate: Math.round((x.solved / x.tried) * 100) }))
        .sort((a, b) => a.rate - b.rate || b.tried - a.tried)
        .slice(0, 5);
      const completion = setCompletion(user, cid);
      const now = Date.now();
      const pendingRequests = cid ? classPendingRequests.get(cid).n : isTeacher ? teacherPendingRequests.get(user.id).n : allPendingRequests.get().n;
      const upcomingDeadlines = (cid ? classUpcomingDeadlines.all(cid, now) : isTeacher ? teacherUpcomingDeadlines.all(user.id, now) : allUpcomingDeadlines.all(now)).map((d) => ({
        id: d.id,
        classroomId: d.classroom_id,
        className: d.class_name,
        title: d.title,
        problemSetId: d.problem_set_id,
        deadline: d.due_at,
        isTimed: Boolean(d.is_timed),
      }));
      const strugglingStudents = getStrugglingStudents(user, cid);
      return {
        range,
        classId: cid || 'all',
        pendingRequests,
        upcomingDeadlines,
        strugglingStudents,
        kpis: {
          users: cid ? classCountUsers.get(cid).n : isTeacher ? teacherCountUsers.get(user.id).n : countUsers.get().n,
          newUsers: cid ? classNewUsers.get(cid, r.from, r.from, r.from).n : isTeacher ? teacherNewUsers.get(user.id, r.from, r.from, r.from).n : newUsers.get(r.from).n,
          submissions: cid ? classSubsCount.get(r.from, r.to, cid).n : isTeacher ? teacherSubsCount.get(r.from, r.to, user.id).n : subsCount.get(r.from, r.to).n,
          prevSubmissions: cid ? classSubsCount.get(r.prevFrom, r.prevTo, cid).n : isTeacher ? teacherSubsCount.get(r.prevFrom, r.prevTo, user.id).n : subsCount.get(r.prevFrom, r.prevTo).n,
          acRate: acRate(rows),
          prevAcRate: acRate(prev),
          active: cid ? classActive.get(cid, now - 15 * 60_000).n : isTeacher ? teacherActive.get(user.id, now - 15 * 60_000).n : active.get(now - 15 * 60_000).n,
          pendingRequests,
        },
        series: series(range, rows, r),
        dist,
        hardest,
        setProgress: catalog.sets.slice(0, 6).map((s) => ({ id: s.id, title: s.title, pct: completion.get(s.id) ?? 0 })),
        punchCard: getPunchCard(r.from, user, cid),
        skills: getSkillRadar(user, cid),
        topStudents: cid ? classTopStudentsQ.all(cid) : isTeacher ? teacherTopStudentsQ.all(user.id) : topStudentsQ.all(),
        feed: (cid ? classFeed.all(cid) : isTeacher ? teacherFeed.all(user.id) : feed.all()).map((f) => ({ ...f, title: catalog.problemMap.get(f.problem_id)?.title ?? f.problem_id })),
      };
    },

    problemStats(user) {
      const isTeacher = user?.role === 'teacher';
      const rows = isTeacher ? teacherTriedSolved.all(user.id) : triedSolved.all();
      return new Map(rows.map((x) => [x.problem_id, x]));
    },
  };
}
