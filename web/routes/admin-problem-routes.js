import path from 'node:path';

import { Router } from 'express';
import express from 'express';

import { normalizeSubtasks } from '../lib/contests.js';

const NEW_ID_RE = /^[A-Z][A-Z0-9_]{1,14}$/;

/* Quản lý bài (thêm / xem / sửa / xóa). Bài trong repo sửa được trên web: lần sửa nội dung hoặc test đầu tiên
 * chép bài sang customDir rồi sửa bản đó (bản gốc giữ nguyên để khôi phục). Xóa là chuyển vào thùng rác
 * (status = 'deleted', gỡ khỏi các khối); bài tạo trên web xóa vĩnh viễn được từ thùng rác. */
export function adminProblemRoutes({ db, catalog, auth, judge, store, adminStats }) {
  const r = Router();
  r.use(auth.requireAdmin);

  const upsertMeta = db.prepare(`
    INSERT INTO problem_meta (id, status, tags, solution, visibility, allow_users, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET status = excluded.status, tags = excluded.tags, solution = excluded.solution, visibility = excluded.visibility, allow_users = excluded.allow_users, updated_at = excluded.updated_at`);
  const setCreatedBy = db.prepare('UPDATE problem_meta SET created_by = ?, is_library = 0 WHERE id = ?');
  const subCounts = db.prepare('SELECT problem_id, COUNT(*) AS n FROM submissions GROUP BY problem_id');
  const setRows = db.prepare('SELECT id, data FROM problem_sets');
  const saveSet = db.prepare('UPDATE problem_sets SET data = ? WHERE id = ?');
  const openContests = db.prepare(
    `SELECT c.title FROM contest_problems cp JOIN contests c ON c.id = cp.contest_id
     WHERE cp.problem_id = ? AND (c.status != 'published' OR c.end_at > ?)`,
  );
  const deleteMeta = db.prepare('DELETE FROM problem_meta WHERE id = ?');

  const userInfoStmt = db.prepare('SELECT id, username, role FROM users WHERE id = ?');

  const isSystemOrAdminProblem = (p) => {
    if (!p) return false;
    if (Boolean(p.isLibrary) || p.origin === 'repo' || p.createdBy == null) return true;
    const creator = userInfoStmt.get(Number(p.createdBy));
    return !creator || creator.role === 'admin';
  };

  /** True when user is Admin or owns this web-created custom problem. */
  const canEditProblem = (user, p) => {
    if (!user || !p) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'teacher') {
      return p.origin === 'custom' && !p.overridesRepo && p.createdBy != null && Number(p.createdBy) === Number(user.id);
    }
    return false;
  };

  /** True when user can list/read this problem in the management workspace.
   *  Teachers are isolated from other teachers' custom problems unless explicitly used in a co-managed class's set/assignment/contest. */
  const canViewProblem = (user, p) => {
    if (!user || !p) return false;
    if (user.role === 'admin') return true;
    if (p.createdBy != null && Number(p.createdBy) === Number(user.id)) return true;
    if (p.status === 'deleted') return false;
    const vis = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
    if (p.status !== 'pub' || vis === 'draft') return false;
    if (isSystemOrAdminProblem(p)) {
      return Boolean(p.isLibrary) || vis === 'public';
    }
    if (user.role === 'teacher' && p.createdBy != null) {
      let coursesMeta = {};
      try {
        const row = db.prepare("SELECT value FROM settings WHERE key = 'course_meta'").get();
        if (row?.value) coursesMeta = JSON.parse(row.value);
      } catch {}
      const parentSets = catalog.sets.filter((s) => s.problems.includes(p.id));
      if (parentSets.some((s) => catalog.canAccessSet(s, user, coursesMeta))) return true;
      const managedIds = new Set(db.prepare('SELECT classroom_id FROM class_managers WHERE user_id = ?').all(Number(user.id)).map((r) => Number(r.classroom_id)));
      if (managedIds.size > 0) {
        const contestRows = db.prepare('SELECT c.settings FROM contest_problems cp JOIN contests c ON c.id = cp.contest_id WHERE cp.problem_id = ?').all(p.id);
        for (const cr of contestRows) {
          try {
            const st = JSON.parse(cr.settings || '{}');
            if (Array.isArray(st.classIds) && st.classIds.some((cid) => managedIds.has(Number(cid)))) return true;
          } catch {}
        }
      }
    }
    return false;
  };

  /** Checks whether teacher owns the target set (directly or via course_meta). */
  const canManageSet = (setData, user) => {
    if (!user || !setData) return false;
    if (user.role === 'admin') return true;
    if (user.role !== 'teacher') return false;
    let metaMap = {};
    try {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'course_meta'").get();
      if (row?.value) metaMap = JSON.parse(row.value);
    } catch {}
    const owner = (setData.group && metaMap[setData.group]?.ownerUsername) || setData.ownerUsername || 'tugle07';
    return owner.toLowerCase() === String(user.username || '').toLowerCase();
  };

  /* Bài repo chưa có bản chỉnh: chép sang customDir trước khi sửa nội dung/test. */
  const editable = (p) => {
    if (p.origin !== 'repo') return p;
    store.copyFrom(path.join(catalog.repoDir, p.id), p.id);
    catalog.reload();
    return catalog.problemMap.get(p.id);
  };

  const find = (req, res) => {
    const p = catalog.problemMap.get(req.params.id);
    if (!p) res.status(404).json({ error: 'Không tìm thấy bài' });
    return p;
  };
  const requireEditable = (req, res, msg = 'Bạn chỉ có quyền chỉnh sửa bài tập do mình tạo') => {
    const p = find(req, res);
    if (!p) return null;
    if (!canEditProblem(req.user, p)) {
      res.status(403).json({ error: msg });
      return null;
    }
    return p;
  };
  const requireViewable = (req, res) => {
    const p = find(req, res);
    if (!p) return null;
    if (!canViewProblem(req.user, p)) {
      res.status(403).json({ error: 'Bạn không có quyền xem bài tập này' });
      return null;
    }
    return p;
  };
  const canSeeProblemSecrets = (viewer, p) => {
    if (!viewer) return true;
    if (viewer.role === 'admin') return isSystemOrAdminProblem(p);
    return canEditProblem(viewer, p);
  };

  const detail = (p, viewer = null) => {
    const canSeeSecrets = canSeeProblemSecrets(viewer, p);
    const allTests = store.listTests(p.id, p.root);
    const visibleTests = canSeeSecrets
      ? allTests
      : allTests.map((t) =>
          t.sample
            ? t
            : {
                ...t,
                input: '(Test ẩn — bảo vệ quyền riêng tư của giảng viên soạn đề)',
                output: '(Test ẩn — bảo vệ quyền riêng tư của giảng viên soạn đề)',
              },
        );
    const creator = p.createdBy != null ? userInfoStmt.get(Number(p.createdBy)) : null;
    return {
      id: p.id,
      origin: p.origin,
      overridesRepo: Boolean(p.overridesRepo),
      createdBy: p.createdBy ?? null,
      ownerUsername: creator?.username || '',
      isTeacherPrivate: !isSystemOrAdminProblem(p),
      isLibrary: Boolean(p.isLibrary),
      title: p.title,
      timeMs: p.timeMs,
      memoryMb: p.memoryMb,
      difficulty: p.difficulty,
      status: p.status,
      visibility: p.visibility || (p.status === 'pub' ? 'public' : 'draft'),
      allowUsers: canSeeSecrets ? (p.allowUsers || []) : [],
      tags: p.tags,
      statement: p.statement,
      hint: p.hint,
      solution: canSeeSecrets ? p.solution : '',
      sets: catalog.sets.filter((s) => s.problems.includes(p.id)).map((s) => ({ id: s.id, short: s.short })),
      tests: visibleTests,
      testCount: p.tests,
      subtasks: p.subtasks,
      subtasksSource: p.subtasksSource,
      fileSubtasks: p.fileSubtasks,
    };
  };

  r.get('/problems', (req, res) => {
    const stats = adminStats.problemStats(req.user);
    const scope = String(req.query.scope || '').trim().toLowerCase();
    let subs;
    if (req.user?.role === 'teacher') {
      const rows = db.prepare(`
        SELECT problem_id, COUNT(*) AS n FROM submissions 
        WHERE user_id IN (
          SELECT cs.user_id FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id 
          WHERE c.id IN (SELECT classroom_id FROM class_managers WHERE user_id = ?) AND (cs.status = 'approved' OR cs.status IS NULL)
        )
        GROUP BY problem_id
      `).all(req.user.id);
      subs = new Map(rows.map((x) => [x.problem_id, x.n]));
    } else {
      subs = new Map(subCounts.all().map((x) => [x.problem_id, x.n]));
    }
    res.json(
      catalog.problems
        .filter((p) => canViewProblem(req.user, p))
        .filter((p) => {
          if (req.user?.role !== 'admin') return true;
          if (scope === 'system') return isSystemOrAdminProblem(p);
          if (scope === 'teacher') return !isSystemOrAdminProblem(p);
          return true;
        })
        .map((p) => {
          const s = stats.get(p.id);
          const creator = p.createdBy != null ? userInfoStmt.get(Number(p.createdBy)) : null;
          const isTeacherPriv = !isSystemOrAdminProblem(p);
          return {
            id: p.id,
            title: p.title,
            origin: p.origin,
            overridesRepo: Boolean(p.overridesRepo),
            createdBy: p.createdBy ?? null,
            ownerUsername: creator?.username || '',
            isTeacherPrivate: isTeacherPriv,
            difficulty: p.difficulty,
            status: p.status,
            visibility: p.visibility || (p.status === 'pub' ? 'public' : 'draft'),
            allowUsers: req.user?.role === 'admin' && isTeacherPriv ? [] : (p.allowUsers || []),
            tests: p.tests,
            subtasks: p.subtasks,
            submissions: subs.get(p.id) || 0,
            acRate: s && s.tried ? Math.round((s.solved / s.tried) * 100) : 0,
            sets: catalog.sets.filter((x) => x.problems.includes(p.id)).map((x) => ({ id: x.id, short: x.short })),
            isLibrary: Boolean(p.isLibrary),
          };
        }),
    );
  });

  /* Thao tác hàng loạt (batch operations): xuất bản, nháp, xóa thùng rác, gán vào khối */
  r.post('/problems/batch', (req, res) => {
    const { action, ids, setId } = req.body ?? {};
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'Chưa chọn bài nào' });
    const targetIds = ids.map(String);

    if (action === 'toggle-library' || action === 'add-library' || action === 'remove-library') {
      if (req.user?.role !== 'admin') {
        return res.status(403).json({ error: 'Chỉ Admin mới có quyền đưa đề vào Thư viện chung' });
      }
      const targetState = action === 'add-library' ? 1 : action === 'remove-library' ? 0 : null;
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (!p) continue;
        const row = db.prepare('SELECT is_library FROM problem_meta WHERE id = ?').get(id);
        const nextState = targetState !== null ? targetState : (row?.is_library === 1 ? 0 : 1);
        db.prepare(`
          INSERT INTO problem_meta (id, is_library, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET is_library = excluded.is_library, updated_at = excluded.updated_at
        `).run(id, nextState, Date.now());
      }
      catalog.reload();
      return res.json({ ok: true, count: targetIds.length });
    }

    const ensureBatchEditable = () => {
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (p && !canEditProblem(req.user, p)) {
          res.status(403).json({ error: `Bạn không có quyền thao tác trên bài ${id}` });
          return false;
        }
      }
      return true;
    };

    if (action === 'publish' || action === 'draft') {
      if (!ensureBatchEditable()) return;
      const status = action === 'publish' ? 'pub' : 'draft';
      const vis = action === 'publish' ? 'public' : 'draft';
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (p && p.status !== 'deleted') {
          if (status === 'pub' && p.origin === 'custom' && store.listTests(p.id).length === 0) continue;
          upsertMeta.run(p.id, status, p.tags, p.solution, vis, JSON.stringify(p.allowUsers || []), Date.now());
        }
      }
      catalog.reload();
      return res.json({ ok: true, count: targetIds.length });
    }

    if (action === 'visibility' && ['public', 'unlisted', 'restricted', 'draft'].includes(req.body.visibility)) {
      if (!ensureBatchEditable()) return;
      const vis = req.body.visibility;
      const status = vis === 'draft' ? 'draft' : 'pub';
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (p && p.status !== 'deleted') {
          if (vis !== 'draft' && p.origin === 'custom' && store.listTests(p.id).length === 0) continue;
          upsertMeta.run(p.id, status, p.tags, p.solution, vis, JSON.stringify(p.allowUsers || []), Date.now());
        }
      }
      catalog.reload();
      return res.json({ ok: true, count: targetIds.length });
    }

    if (action === 'delete') {
      if (!ensureBatchEditable()) return;
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (!p) continue;
        const busy = openContests.all(p.id, Date.now()).map((c) => c.title);
        if (busy.length) continue;
        for (const row of setRows.all()) {
          const data = JSON.parse(row.data);
          if (Array.isArray(data.problems) && data.problems.includes(p.id)) {
            saveSet.run(JSON.stringify({ ...data, problems: data.problems.filter((x) => x !== p.id) }), row.id);
          }
        }
        upsertMeta.run(p.id, 'deleted', p.tags, p.solution, p.visibility || 'draft', JSON.stringify(p.allowUsers || []), Date.now());
      }
      catalog.reload();
      return res.json({ ok: true, count: targetIds.length });
    }

    if (action === 'restore') {
      if (!ensureBatchEditable()) return;
      for (const id of targetIds) {
        const p = catalog.problemMap.get(id);
        if (p && p.status === 'deleted') {
          upsertMeta.run(p.id, 'draft', p.tags, p.solution, 'draft', JSON.stringify(p.allowUsers || []), Date.now());
        }
      }
      catalog.reload();
      return res.json({ ok: true, count: targetIds.length });
    }

    if ((action === 'set_add' || action === 'set_remove') && setId) {
      const row = db.prepare('SELECT id, data FROM problem_sets WHERE id = ?').get(setId);
      if (row) {
        const data = JSON.parse(row.data);
        if (!canManageSet(data, req.user)) {
          return res.status(403).json({ error: 'Bạn chỉ có quyền chỉnh sửa khối bài tập của mình' });
        }
        for (const id of targetIds) {
          const p = catalog.problemMap.get(id);
          if (p && (!canViewProblem(req.user, p) || p.status === 'deleted')) {
            return res.status(403).json({ error: `Bạn không có quyền thao tác trên bài ${id}` });
          }
        }
        const cur = Array.isArray(data.problems) ? data.problems : [];
        const nextProblems =
          action === 'set_add'
            ? Array.from(new Set([...cur, ...targetIds.filter((id) => catalog.problemMap.has(id))]))
            : cur.filter((x) => !targetIds.includes(x));
        saveSet.run(JSON.stringify({ ...data, problems: nextProblems }), row.id);
        catalog.reload();
      }
      return res.json({ ok: true, count: targetIds.length });
    }

    res.status(400).json({ error: 'Hành động không hợp lệ' });
  });

  /* Danh sách bài tập thuộc Thư viện đề chung của Admin */
  r.get('/problems/library', (req, res) => {
    const libRows = db.prepare('SELECT id FROM problem_meta WHERE is_library = 1').all();
    const libSet = new Set(libRows.map((x) => x.id));
    const libProblems = catalog.problems.filter(
      (p) =>
        libSet.has(p.id) &&
        p.status !== 'deleted' &&
        (req.user?.role === 'admin' || p.status === 'pub' || (p.createdBy != null && Number(p.createdBy) === Number(req.user?.id))),
    );
    res.json(libProblems.map((p) => ({
      id: p.id,
      title: p.title,
      difficulty: p.difficulty,
      testCount: p.tests,
      tags: p.tags,
    })));
  });

  r.get('/problems/:id', (req, res) => {
    const p = requireViewable(req, res);
    if (p) res.json(detail(p, req.user));
  });

  r.post('/problems', (req, res) => {
    const id = String(req.body?.id || '').trim().toUpperCase();
    if (!NEW_ID_RE.test(id)) return res.status(400).json({ error: 'Mã bài gồm 2–15 ký tự in hoa/số/_ và bắt đầu bằng chữ (vd P18)' });
    if (catalog.problemMap.has(id) || store.exists(id)) return res.status(409).json({ error: `Mã ${id} đã tồn tại` });
    store.create(id);
    upsertMeta.run(id, 'draft', '', '', 'draft', '[]', Date.now());
    setCreatedBy.run(req.user?.id ?? null, id);
    catalog.reload();
    res.status(201).json(detail(catalog.problemMap.get(id)));
  });

  /* Lưu thông tin + đề + lời giải; status = 'pub' để xuất bản, 'draft' để lưu nháp. */
  r.put('/problems/:id', (req, res) => {
    let p = requireEditable(req, res);
    if (!p) return;
    if (p.status === 'deleted') return res.status(409).json({ error: 'Bài đang ở thùng rác — khôi phục trước khi sửa' });
    const b = req.body ?? {};
    const changed =
      (typeof b.title === 'string' && b.title.trim() !== p.title) ||
      (typeof b.statement === 'string' && b.statement !== p.statement) ||
      (typeof b.hint === 'string' && b.hint.trim() !== p.hint) ||
      (b.timeMs !== undefined && Number(b.timeMs) !== p.timeMs) ||
      (b.memoryMb !== undefined && Number(b.memoryMb) !== p.memoryMb) ||
      (typeof b.difficulty === 'string' && b.difficulty !== p.difficulty);
    if (changed) p = editable(p);
    if (p.origin === 'custom') {
      const title = typeof b.title === 'string' ? b.title.trim().slice(0, 120) : p.title;
      if (!title) return res.status(400).json({ error: 'Nhập tên bài', fields: { title: 'Nhập tên bài' } });
      store.saveMeta(p.id, {
        title,
        timeMs: b.timeMs !== undefined ? Number(b.timeMs) : p.timeMs,
        memoryMb: b.memoryMb !== undefined ? Number(b.memoryMb) : p.memoryMb,
        difficulty: ['Dễ', 'Trung bình', 'Khó'].includes(b.difficulty) ? b.difficulty : p.difficulty,
        statement: typeof b.statement === 'string' ? b.statement.slice(0, 50_000) : undefined,
        hint: typeof b.hint === 'string' ? b.hint.slice(0, 5_000) : undefined,
      });
    }
    let visibility = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
    if (b.visibility && ['public', 'unlisted', 'restricted', 'draft'].includes(b.visibility)) {
      visibility = b.visibility;
    }
    let allowUsers = p.allowUsers || [];
    if (b.allowUsers !== undefined) {
      if (typeof b.allowUsers === 'string') {
        allowUsers = b.allowUsers.split(/[\r\n,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      } else if (Array.isArray(b.allowUsers)) {
        allowUsers = b.allowUsers.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
      }
    }
    let status = p.status;
    if (b.status === 'pub' || b.status === 'draft') {
      status = b.status;
      if (b.status === 'draft' && !b.visibility) visibility = 'draft';
      if (b.status === 'pub' && !b.visibility && visibility === 'draft') visibility = 'public';
    } else {
      status = visibility === 'draft' ? 'draft' : 'pub';
    }
    if ((status === 'pub' || visibility !== 'draft') && p.origin === 'custom' && store.listTests(p.id).length === 0) {
      return res.status(400).json({ error: 'Cần ít nhất 1 test trước khi xuất bản / công khai' });
    }
    upsertMeta.run(
      p.id,
      status,
      typeof b.tags === 'string' ? b.tags.slice(0, 200) : p.tags,
      typeof b.solution === 'string' ? b.solution.slice(0, 64 * 1024) : p.solution,
      visibility,
      JSON.stringify(allowUsers),
      Date.now(),
    );
    catalog.reload();
    res.json(detail(catalog.problemMap.get(p.id)));
  });

  /* Bộ subtask mặc định của bài: dùng khi thêm bài vào cuộc thi. reset = true thì quay về bộ soạn kèm bài. */
  const saveSubtasks = db.prepare(`
    INSERT INTO problem_meta (id, status, tags, solution, visibility, allow_users, subtasks, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET subtasks = excluded.subtasks, updated_at = excluded.updated_at`);
  r.put('/problems/:id/subtasks', (req, res) => {
    const p = requireEditable(req, res);
    if (!p) return;
    const vis = p.visibility || (p.status === 'pub' ? 'public' : 'draft');
    const ausers = JSON.stringify(p.allowUsers || []);
    if (req.body?.reset) {
      saveSubtasks.run(p.id, p.status, p.tags, p.solution, vis, ausers, null, Date.now());
    } else {
      const { subtasks, error } = normalizeSubtasks(req.body?.subtasks, p.tests);
      if (error) return res.status(400).json({ error });
      saveSubtasks.run(p.id, p.status, p.tags, p.solution, vis, ausers, JSON.stringify(subtasks), Date.now());
    }
    catalog.reload();
    res.json(detail(catalog.problemMap.get(p.id)));
  });

  r.post('/problems/:id/tests', express.json({ limit: '40mb' }), (req, res) => {
    let p = requireEditable(req, res);
    if (!p) return;
    p = editable(p);
    const added = store.addTests(p.id, Array.isArray(req.body?.files) ? req.body.files : []);
    catalog.reload();
    res.json({ added, tests: store.listTests(p.id) });
  });

  /* Đọc một test (toàn bộ nội dung, không bị cắt) để Admin (trên đề hệ thống) hoặc chủ sở hữu đề chỉnh sửa. */
  r.get('/problems/:id/tests/:n', (req, res) => {
    const p = requireViewable(req, res);
    if (!p) return;
    const testNum = Number(req.params.n);
    if (!canSeeProblemSecrets(req.user, p) && !(Array.isArray(p.sampleTests) && p.sampleTests.includes(testNum))) {
      return res.status(403).json({ error: 'Nội dung test ẩn được bảo vệ riêng tư cho giảng viên soạn đề' });
    }
    try {
      res.json(store.readTest(p.id, testNum, p.root));
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  /* Ghi lại một test đã có. */
  r.put('/problems/:id/tests/:n', express.json({ limit: '20mb' }), (req, res) => {
    let p = requireEditable(req, res);
    if (!p) return;
    p = editable(p);
    try {
      store.writeTest(p.id, Number(req.params.n), req.body ?? {});
      catalog.reload();
      res.json({ tests: store.listTests(p.id) });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  /* Thêm một test mới (gõ trực tiếp input/output, không cần kéo file). */
  r.post('/problems/:id/tests/new', express.json({ limit: '20mb' }), (req, res) => {
    let p = requireEditable(req, res);
    if (!p) return;
    p = editable(p);
    try {
      const n = store.appendTest(p.id, req.body ?? {});
      catalog.reload();
      res.json({ n, tests: store.listTests(p.id) });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  r.put('/problems/:id/tests', (req, res) => {
    let p = requireEditable(req, res);
    if (!p) return;
    const { order, samples } = req.body ?? {};
    if (!Array.isArray(order) || !Array.isArray(samples)) return res.status(400).json({ error: 'Yêu cầu không hợp lệ' });
    p = editable(p);
    store.reorderTests(p.id, order, samples);
    catalog.reload();
    res.json({ tests: store.listTests(p.id) });
  });

  /* Xóa: chuyển vào thùng rác và gỡ khỏi mọi khối. Không xóa khi bài đang nằm trong cuộc thi chưa kết thúc. */
  r.delete('/problems/:id', (req, res) => {
    const p = requireEditable(req, res, 'Bạn chỉ có quyền xóa bài tập do mình tạo');
    if (!p) return;
    const busy = openContests.all(p.id, Date.now()).map((c) => c.title);
    if (busy.length) return res.status(409).json({ error: `Bài đang dùng trong cuộc thi chưa kết thúc: ${busy.join(', ')}. Gỡ bài khỏi cuộc thi trước.` });
    if (req.query.permanent === '1') {
      if (p.status !== 'deleted') return res.status(409).json({ error: 'Chuyển bài vào thùng rác trước khi xóa vĩnh viễn' });
      if (p.origin !== 'custom' || p.overridesRepo) return res.status(400).json({ error: 'Bài trong repo không xóa vĩnh viễn được, chỉ để trong thùng rác' });
      store.remove(p.id);
      deleteMeta.run(p.id);
      catalog.reload();
      return res.json({ ok: true, removed: true });
    }
    for (const row of setRows.all()) {
      const data = JSON.parse(row.data);
      if (Array.isArray(data.problems) && data.problems.includes(p.id)) {
        saveSet.run(JSON.stringify({ ...data, problems: data.problems.filter((x) => x !== p.id) }), row.id);
      }
    }
    upsertMeta.run(p.id, 'deleted', p.tags, p.solution, p.visibility || 'draft', JSON.stringify(p.allowUsers || []), Date.now());
    catalog.reload();
    res.json(detail(catalog.problemMap.get(p.id)));
  });

  /* Khôi phục từ thùng rác (về Nháp, Admin tự thêm lại vào khối). */
  r.post('/problems/:id/restore', (req, res) => {
    const p = requireEditable(req, res, 'Bạn chỉ có quyền khôi phục bài tập do mình tạo');
    if (!p) return;
    const nextStatus = p.status === 'deleted' ? 'draft' : p.status;
    const nextVis = p.status === 'deleted' ? 'draft' : (p.visibility || (p.status === 'pub' ? 'public' : 'draft'));
    upsertMeta.run(p.id, nextStatus, p.tags, p.solution, nextVis, JSON.stringify(p.allowUsers || []), Date.now());
    catalog.reload();
    res.json(detail(catalog.problemMap.get(p.id)));
  });

  /* Bỏ bản chỉnh trên web, dùng lại đề và test gốc trong repo. */
  r.post('/problems/:id/revert', (req, res) => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ Admin mới có quyền khôi phục đề gốc trong repo' });
    }
    const p = find(req, res);
    if (!p) return;
    if (!p.overridesRepo) return res.status(400).json({ error: 'Bài này chưa có bản chỉnh sửa' });
    store.remove(p.id);
    catalog.reload();
    res.json(detail(catalog.problemMap.get(p.id)));
  });

  /* Chạy lời giải mẫu với toàn bộ test (không lưu thành bài nộp). */
  r.post('/problems/:id/check', async (req, res) => {
    const p = requireEditable(req, res);
    if (!p) return;
    const source = typeof req.body?.source === 'string' ? req.body.source : p.solution;
    if (!source.trim()) return res.status(400).json({ error: 'Chưa có lời giải mẫu' });
    try {
      res.json(await judge.judge(p.id, source, { origin: p.origin }));
    } catch (e) {
      console.error('Check failed:', e);
      res.status(503).json({ error: 'Hệ thống chấm đang bận, thử lại sau' });
    }
  });

  /* Bật/tắt trạng thái Thư viện đề chung cho một bài tập */
  r.post('/problems/:id/toggle-library', (req, res) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ Admin mới có quyền đưa đề vào Thư viện chung' });
    }
    const p = find(req, res);
    if (!p) return;

    const row = db.prepare('SELECT is_library FROM problem_meta WHERE id = ?').get(p.id);
    const nextState = row?.is_library === 1 ? 0 : 1;

    db.prepare(`
      INSERT INTO problem_meta (id, is_library, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET is_library = excluded.is_library, updated_at = excluded.updated_at
    `).run(p.id, nextState, Date.now());

    catalog.reload();
    res.json({ ok: true, isLibrary: Boolean(nextState) });
  });

  return r;
}
