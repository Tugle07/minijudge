import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { navMarkupForWorkspace, resolveWorkspace } from '../public/js/admin/workspaces.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5700 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;
const JUDGE_BIN = path.resolve(WEB, '..', 'build', process.platform === 'win32' ? 'judge-cli.exe' : 'judge-cli');
const JUDGE_URL = fs.existsSync(JUDGE_BIN) ? '' : 'http://127.0.0.1:1';

let server;
let dataDir;

function client() {
  let cookie = '';
  const raw = async (url, { method = 'GET', body } = {}) => {
    const res = await fetch(BASE + url, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  const req = async (url, opts) => {
    const res = await raw(url, opts);
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  req.raw = raw;
  return req;
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-workspaces-rbac-'));
  fs.cpSync(path.join(WEB, 'test', 'fixtures', 'problems'), path.join(dataDir, 'problems'), { recursive: true });
  server = spawn(process.execPath, [path.join(WEB, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR: dataDir,
      PROBLEMS_DIR: path.join(dataDir, 'problems'),
      REGISTER_CODE: 'LOP-WS',
      ADMIN_USERS: 'admin_u',
      BACKUP: '0',
      JUDGE_URL,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    let errLog = '';
    server.stderr.on('data', (d) => {
      errLog += d.toString();
    });
    server.stdout.on('data', (d) => {
      if (d.toString().includes('MiniJudge web')) resolve();
    });
    server.on('exit', (c) => reject(new Error(`server exited ${c}: ${errLog}`)));
  });
});

after(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise((r) => server.once('exit', r));
    server.kill();
    await exited;
  }
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('Workspaces RBAC (P1b Task 1): myKind, support-queue & teacher dashboard stats', () => {
  const admin = client();
  const teacherA = client();
  const teacherB = client();
  const studentS1 = client(); // TA in Class A
  const studentS2 = client(); // Enrolled student in Class A
  const studentS3 = client(); // Outsider to Class A (enrolled in Class B)
  const studentPendingA = client(); // Pending join request in Class A

  let classAId = 0;
  let classACode = '';
  let classBId = 0;
  let classBCode = '';
  let setAId = '';
  let setBId = '';
  let idMap = {};

  test('1. Setup Class A (Owner Teacher A, Co Teacher B, TA S1, Student S2) and Class B (Owner Teacher B, Outsider S3)', async () => {
    assert.equal((await admin('/api/register', { method: 'POST', body: { username: 'admin_u', password: 'pw-admin-123', code: 'LOP-WS' } })).data.role, 'admin');
    assert.equal((await teacherA('/api/register', { method: 'POST', body: { username: 'tch_a', password: 'pw-teacher-123', code: 'LOP-WS' } })).status, 201);
    assert.equal((await teacherB('/api/register', { method: 'POST', body: { username: 'tch_b', password: 'pw-teacher-123', code: 'LOP-WS' } })).status, 201);
    assert.equal((await studentS1('/api/register', { method: 'POST', body: { username: 'sv_s1', password: 'pw-student-123', code: 'LOP-WS' } })).status, 201);
    assert.equal((await studentS2('/api/register', { method: 'POST', body: { username: 'sv_s2', password: 'pw-student-123', code: 'LOP-WS' } })).status, 201);
    assert.equal((await studentS3('/api/register', { method: 'POST', body: { username: 'sv_s3', password: 'pw-student-123', code: 'LOP-WS' } })).status, 201);
    assert.equal((await studentPendingA('/api/register', { method: 'POST', body: { username: 'sv_pend_a', password: 'pw-student-123', code: 'LOP-WS' } })).status, 201);

    const users = (await admin('/api/admin/users')).data;
    idMap = Object.fromEntries(users.map((u) => [u.username, u.id]));

    assert.equal((await admin(`/api/admin/users/${idMap.tch_a}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);
    assert.equal((await admin(`/api/admin/users/${idMap.tch_b}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);

    // Teacher A creates Class A
    const clsA = await teacherA('/api/classes', { method: 'POST', body: { name: 'KTLT Lop A', subject: 'KTLT' } });
    assert.equal(clsA.status, 200);
    classAId = clsA.data.classroom.id;
    classACode = clsA.data.classroom.class_code;

    // Teacher B creates Class B
    const clsB = await teacherB('/api/classes', { method: 'POST', body: { name: 'CTDL Lop B', subject: 'CTDL' } });
    assert.equal(clsB.status, 200);
    classBId = clsB.data.classroom.id;
    classBCode = clsB.data.classroom.class_code;

    // Teacher A invites Teacher B as co-manager of Class A, Teacher B accepts
    assert.equal((await teacherA(`/api/classes/${classAId}/co-managers`, { method: 'POST', body: { username: 'tch_b', kind: 'co' } })).status, 200);
    assert.equal((await teacherB(`/api/classes/${classAId}/invite/accept`, { method: 'POST' })).status, 200);

    // S1 and S2 join Class A and get approved; S1 becomes TA of Class A
    assert.equal((await studentS1('/api/classes/join', { method: 'POST', body: { classCode: classACode } })).status, 200);
    assert.equal((await studentS2('/api/classes/join', { method: 'POST', body: { classCode: classACode } })).status, 200);
    assert.equal((await studentPendingA('/api/classes/join', { method: 'POST', body: { classCode: classACode } })).status, 200);
    assert.equal((await teacherA(`/api/classes/${classAId}/requests/${idMap.sv_s1}/approve`, { method: 'POST' })).status, 200);
    assert.equal((await teacherA(`/api/classes/${classAId}/requests/${idMap.sv_s2}/approve`, { method: 'POST' })).status, 200);
    assert.equal((await teacherA(`/api/classes/${classAId}/co-managers`, { method: 'POST', body: { username: 'sv_s1', kind: 'ta' } })).status, 200);

    // S3 joins Class B (approved) and also leaves a pending request on Class B from S1 so Class B has its own pending & struggling data
    assert.equal((await studentS3('/api/classes/join', { method: 'POST', body: { classCode: classBCode } })).status, 200);
    assert.equal((await teacherB(`/api/classes/${classBId}/requests/${idMap.sv_s3}/approve`, { method: 'POST' })).status, 200);
    assert.equal((await studentS1('/api/classes/join', { method: 'POST', body: { classCode: classBCode } })).status, 200);

    // Teacher A creates a problem set with P01 and assigns it to Class A with an upcoming deadline
    const setA = await teacherA('/api/admin/sets/new', {
      method: 'PUT',
      body: { title: 'Bai tap Lop A', status: 'open', problems: ['P01'] },
    });
    assert.equal(setA.status, 200);
    setAId = setA.data.id;

    const assignA = await teacherA(`/api/classes/${classAId}/assignments`, {
      method: 'POST',
      body: { title: 'Tuan 1 - Lop A', problemSetId: setAId, deadline: Date.now() + 3 * 86_400_000 },
    });
    assert.equal(assignA.status, 200);

    // Teacher B creates a problem set with P02 and assigns it to Class B
    const setB = await teacherB('/api/admin/sets/new', {
      method: 'PUT',
      body: { title: 'Bai tap Lop B', status: 'open', problems: ['P02'] },
    });
    assert.equal(setB.status, 200);
    setBId = setB.data.id;

    const assignB = await teacherB(`/api/classes/${classBId}/assignments`, {
      method: 'POST',
      body: { title: 'Tuan 1 - Lop B', problemSetId: setBId, deadline: Date.now() + 5 * 86_400_000 },
    });
    assert.equal(assignB.status, 200);

    // Seed 3 consecutive WA/CE attempts by S2 on P01 (Class A assignment) and 3 WA attempts by S3 on P02 (Class B assignment)
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      const ins = db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, ?, 'int main(){return 0;}', ?, 12, 1024, 0, 1, 'c', ?)`,
      );
      const now = Date.now();
      ins.run(idMap.sv_s2, 'P01', 'WA', now - 30_000);
      ins.run(idMap.sv_s2, 'P01', 'CE', now - 20_000);
      ins.run(idMap.sv_s2, 'P01', 'WA', now - 10_000);

      ins.run(idMap.sv_s3, 'P02', 'WA', now - 25_000);
      ins.run(idMap.sv_s3, 'P02', 'WA', now - 15_000);
      ins.run(idMap.sv_s3, 'P02', 'TLE', now - 5_000);
    } finally {
      db.close();
    }
  });

  test('2. GET /api/classes/:id/support-queue returns S2 with failCount >= 3 for S1 (TA), Teacher A, Teacher B, and Admin', async () => {
    for (const [label, caller] of [
      ['TA S1', studentS1],
      ['Owner Teacher A', teacherA],
      ['Co-manager Teacher B', teacherB],
      ['Admin', admin],
    ]) {
      const res = await caller(`/api/classes/${classAId}/support-queue`);
      assert.equal(res.status, 200, `${label} must receive 200 on support-queue`);
      assert.equal(Array.isArray(res.data.items), true, `${label} response must include items array`);
      const s2Item = res.data.items.find((it) => it.username === 'sv_s2' && it.problemId === 'P01');
      assert.ok(s2Item, `${label} must see sv_s2 stuck on P01`);
      assert.equal(s2Item.userId, idMap.sv_s2);
      assert.equal(s2Item.failCount >= 3, true);
      assert.equal(s2Item.lastVerdict, 'WA');
      assert.equal(typeof s2Item.lastSubId, 'number');
      assert.equal(typeof s2Item.lastAt, 'number');
      assert.equal(typeof s2Item.problemTitle, 'string');
    }
  });

  test('3. Outsider S3, regular student S2, and pending student receive 403 on GET /api/classes/:id/support-queue', async () => {
    assert.equal((await studentS3(`/api/classes/${classAId}/support-queue`)).status, 403);
    assert.equal((await studentS2(`/api/classes/${classAId}/support-queue`)).status, 403);
    assert.equal((await studentPendingA(`/api/classes/${classAId}/support-queue`)).status, 403);
  });

  test('4. GET /api/classes returns accurate myKind, teacherName, pendingRequests, and stuckCount per role', async () => {
    const admRes = await admin('/api/classes');
    assert.equal(admRes.status, 200);
    const admClsA = admRes.data.find((c) => c.id === classAId);
    assert.ok(admClsA);
    assert.equal(admClsA.myKind, 'admin_readonly');
    assert.equal(typeof admClsA.teacherName, 'string');
    assert.equal(admClsA.pendingRequests, 1);
    assert.equal(admClsA.stuckCount >= 1, true);

    const tchARes = await teacherA('/api/classes');
    assert.equal(tchARes.status, 200);
    const tchAClsA = tchARes.data.find((c) => c.id === classAId);
    assert.ok(tchAClsA);
    assert.equal(tchAClsA.myKind, 'owner');
    assert.equal(tchAClsA.pendingRequests, 1);
    assert.equal(tchAClsA.stuckCount >= 1, true);
    assert.equal(tchARes.data.some((c) => c.id === classBId), false, 'Teacher A must not see Class B');

    const tchBRes = await teacherB('/api/classes');
    assert.equal(tchBRes.status, 200);
    const tchBClsA = tchBRes.data.find((c) => c.id === classAId);
    const tchBClsB = tchBRes.data.find((c) => c.id === classBId);
    assert.ok(tchBClsA);
    assert.ok(tchBClsB);
    assert.equal(tchBClsA.myKind, 'co');
    assert.equal(tchBClsB.myKind, 'owner');

    const taRes = await studentS1('/api/classes');
    assert.equal(taRes.status, 200);
    assert.equal(taRes.data.length, 1);
    assert.equal(taRes.data[0].id, classAId);
    assert.equal(taRes.data[0].myKind, 'ta');
    assert.equal(taRes.data[0].stuckCount >= 1, true);

    const s2Res = await studentS2('/api/classes');
    assert.equal(s2Res.status, 200);
    assert.deepEqual(s2Res.data, []);
  });

  test('5. Teacher dashboard GET /api/admin/dashboard includes scoped pendingRequests, upcomingDeadlines, and strugglingStudents for Teacher A classes only', async () => {
    const dashA = await teacherA('/api/admin/dashboard');
    assert.equal(dashA.status, 200);
    assert.equal(dashA.data.pendingRequests, 1, 'Teacher A has 1 pending request in Class A (must not count Class B)');
    assert.equal(Array.isArray(dashA.data.upcomingDeadlines), true);
    assert.equal(dashA.data.upcomingDeadlines.some((d) => d.classroomId === classAId), true);
    assert.equal(dashA.data.upcomingDeadlines.some((d) => d.classroomId === classBId), false);

    assert.equal(Array.isArray(dashA.data.strugglingStudents), true);
    assert.equal(dashA.data.strugglingStudents.some((s) => s.username === 'sv_s2' && s.problemId === 'P01'), true);
    assert.equal(dashA.data.strugglingStudents.some((s) => s.username === 'sv_s3'), false, 'Teacher A must not see Class B struggling student S3');
  });

  test('6. Once S2 achieves AC on P01, S2 is cleared from support-queue and strugglingStudents', async () => {
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, 'P01', 'int main(){return 0;}', 'AC', 8, 1024, 1, 1, 'c', ?)`,
      ).run(idMap.sv_s2, Date.now());
    } finally {
      db.close();
    }

    const qRes = await studentS1(`/api/classes/${classAId}/support-queue`);
    assert.equal(qRes.status, 200);
    assert.equal(qRes.data.items.some((it) => it.username === 'sv_s2' && it.problemId === 'P01'), false);

    const clsRes = await studentS1('/api/classes');
    assert.equal(clsRes.status, 200);
    assert.equal(clsRes.data[0].stuckCount, 0);

    const dashA = await teacherA('/api/admin/dashboard');
    assert.equal(dashA.status, 200);
    assert.equal(dashA.data.strugglingStudents.some((s) => s.username === 'sv_s2' && s.problemId === 'P01'), false);
  });
});

describe('Workspaces Router (P1b Task 2): resolveWorkspace & navMarkupForWorkspace', () => {
  test('1. Admin resolves to mode "admin", 3 sidebar groups, default "#/dash", and allows users & settings', () => {
    const ws = resolveWorkspace({ role: 'admin', username: 'admin_u' }, '');
    assert.equal(ws.mode, 'admin');
    assert.equal(ws.roleLabel, '⚙ Quản trị hệ thống');
    assert.equal(ws.defaultRoute, '#/dash');
    assert.equal(ws.routeKey, 'dash');
    assert.equal(ws.redirectHash, null);
    assert.equal(ws.navGroups.length, 3);
    assert.deepEqual(
      ws.navGroups.map((g) => g.label),
      ['Hệ thống', 'Học liệu chuẩn', 'Giám sát (Chỉ đọc)'],
    );
    assert.equal(ws.allowedRoutes.includes('users'), true);
    assert.equal(ws.allowedRoutes.includes('settings'), true);
    assert.equal(ws.allowedRoutes.includes('courses'), true);
    assert.equal(ws.allowedRoutes.includes('sets'), true);
    assert.equal(ws.allowedRoutes.includes('probs'), true);

    const navHtml = navMarkupForWorkspace(ws, { activeRoute: 'users', judgeDown: true });
    assert.equal(navHtml.includes('side-group-label'), true);
    assert.equal(navHtml.includes('href="#/users"'), true);
    assert.equal(navHtml.includes('aria-current="page"'), true);
  });

  test('2. Teacher resolves to mode "teacher", 5 nav items, redirects #/courses|#/sets|#/probs to #/materials?tab=..., and blocks #/users & #/settings -> #/dash', () => {
    const ws = resolveWorkspace({ role: 'teacher', username: 'tch_a', taClasses: 1 }, '#/dash');
    assert.equal(ws.mode, 'teacher');
    assert.equal(ws.roleLabel, '🎓 Không gian Giảng dạy');
    assert.equal(ws.defaultRoute, '#/dash');
    assert.equal(ws.navItems.length, 5);
    assert.deepEqual(
      ws.navItems.map((it) => it.key),
      ['dash', 'classes', 'materials', 'contests', 'subs'],
    );

    const rCourses = resolveWorkspace({ role: 'teacher' }, '#/courses');
    assert.equal(rCourses.redirectHash, '#/materials?tab=courses');
    assert.equal(rCourses.routeKey, 'materials');

    const rSets = resolveWorkspace({ role: 'teacher' }, '#/sets');
    assert.equal(rSets.redirectHash, '#/materials?tab=sets');
    assert.equal(rSets.routeKey, 'materials');

    const rProbs = resolveWorkspace({ role: 'teacher' }, '#/probs');
    assert.equal(rProbs.redirectHash, '#/materials?tab=probs');
    assert.equal(rProbs.routeKey, 'materials');

    // Deep link to specific problem editor (#/probs/P01) remains accessible for teacher
    const rProbEdit = resolveWorkspace({ role: 'teacher' }, '#/probs/P01');
    assert.equal(rProbEdit.redirectHash, null);
    assert.equal(rProbEdit.routeKey, 'probs');
    assert.deepEqual(rProbEdit.params, ['P01']);

    for (const blocked of ['#/users', '#/settings']) {
      const rBlocked = resolveWorkspace({ role: 'teacher' }, blocked);
      assert.equal(rBlocked.redirectHash, '#/dash', `Teacher must be redirected from ${blocked} to #/dash`);
      assert.equal(rBlocked.routeKey, 'dash');
    }
  });

  test('3. Student with taClasses > 0 resolves to mode "ta", no sidebar groups, default "#/classes", and blocks non-class routes -> "#/classes"', () => {
    const ws = resolveWorkspace({ role: 'student', username: 'sv_s1', taClasses: 2 }, '');
    assert.equal(ws.mode, 'ta');
    assert.equal(ws.roleLabel, '🤝 Không gian Trợ giảng');
    assert.equal(ws.defaultRoute, '#/classes');
    assert.equal(ws.routeKey, 'classes');
    assert.equal(ws.redirectHash, null);
    assert.deepEqual(ws.navGroups, []);
    assert.deepEqual(ws.allowedRoutes, ['classes']);
    assert.equal(navMarkupForWorkspace(ws), '');

    const rClassDetail = resolveWorkspace({ role: 'student', taClasses: 1 }, '#/classes/12?tab=support-queue');
    assert.equal(rClassDetail.redirectHash, null);
    assert.equal(rClassDetail.routeKey, 'classes');
    assert.deepEqual(rClassDetail.params, ['12']);
    assert.equal(rClassDetail.query.get('tab'), 'support-queue');

    for (const blocked of ['#/dash', '#/users', '#/materials', '#/courses', '#/sets', '#/probs', '#/contests', '#/subs', '#/settings']) {
      const rBlocked = resolveWorkspace({ role: 'student', taClasses: 1 }, blocked);
      assert.equal(rBlocked.redirectHash, '#/classes', `TA must be redirected from ${blocked} to #/classes`);
      assert.equal(rBlocked.routeKey, 'classes');
    }
  });

  test('4. Mobile (< 900px) allows teacher & ta on classes/requests/support-queue/monitor instead of trapping on dash notice, while marking desktop editors as mobileBlocked', () => {
    const taMobile = resolveWorkspace({ role: 'student', taClasses: 1 }, '#/classes/12?tab=support-queue', { isMobile: true });
    assert.equal(taMobile.routeKey, 'classes');
    assert.equal(taMobile.redirectHash, null);
    assert.equal(taMobile.mobileBlocked, false);

    for (const hash of ['#/dash', '#/classes', '#/classes/12?tab=requests', '#/contests', '#/subs']) {
      const tchMobile = resolveWorkspace({ role: 'teacher' }, hash, { isMobile: true });
      assert.equal(tchMobile.redirectHash, null, `Teacher on mobile must not redirect ${hash}`);
      assert.equal(tchMobile.mobileBlocked, false, `Teacher on mobile must be allowed on ${hash}`);
    }

    for (const editorHash of ['#/materials?tab=probs', '#/probs/P01']) {
      const tchEditorMobile = resolveWorkspace({ role: 'teacher' }, editorHash, { isMobile: true });
      assert.equal(tchEditorMobile.mobileBlocked, true, `Desktop editor ${editorHash} should flag mobileBlocked on <900px`);
    }
  });
});

describe('Teacher Studio (P1b Task 3): materials.js, probs.js split, prob-editor.js guard, sets.js & dash.js Teaching Hub', () => {
  test('1. materials.js resolves 3 tabs (courses|sets|probs), builds segmented tab markup, and preserves query state', async () => {
    const materials = await import('../public/js/admin/materials.js');
    assert.equal(materials.resolveMaterialsTab(new URLSearchParams('tab=sets')), 'sets');
    assert.equal(materials.resolveMaterialsTab(new URLSearchParams('tab=probs')), 'probs');
    assert.equal(materials.resolveMaterialsTab(new URLSearchParams('tab=unknown')), 'courses');
    assert.equal(materials.resolveMaterialsTab(''), 'courses');

    const tabsHtml = materials.materialsTabsMarkup('probs');
    assert.equal(tabsHtml.includes('📘 Khóa học của tôi'), true);
    assert.equal(tabsHtml.includes('🗂️ Khối bài tập'), true);
    assert.equal(tabsHtml.includes('📝 Ngân hàng bài tập'), true);
    assert.equal(tabsHtml.includes('data-mat-tab="probs" aria-selected="true"'), true);

    assert.equal(materials.buildMaterialsHash('probs', { scope: 'library', q: 'dp' }), '#/materials?tab=probs&scope=library&q=dp');
  });

  test('2. courses.js & sets.js expose role-aware headings and suppress system sets-order for teacher', async () => {
    const courses = await import('../public/js/admin/courses.js');
    const sets = await import('../public/js/admin/sets.js');

    assert.equal(courses.courseHeadingForMode('admin').title, 'Khóa học mẫu');
    assert.equal(courses.courseHeadingForMode('teacher').title, 'Khóa học của tôi');

    assert.equal(sets.setHeadingForMode('admin').title, 'Khối bài chuẩn');
    assert.equal(sets.setHeadingForMode('teacher').title, 'Khối bài tập');
    assert.equal(sets.canReorderSystemSets('admin'), true);
    assert.equal(sets.canReorderSystemSets('teacher'), false);
  });

  test('3. probs.js splits teacher problems into Bài tôi soạn vs Thư viện đề dùng chung and strips 403 buttons', async () => {
    const probs = await import('../public/js/admin/probs.js');
    const teacherMe = { id: 42, username: 'tch_a', role: 'teacher' };
    const sampleProblems = [
      { id: 'P_OWN_1', title: 'Own Custom 1', origin: 'custom', overridesRepo: false, createdBy: 42, status: 'pub', isLibrary: false },
      { id: 'P_OWN_DEL', title: 'Own Deleted', origin: 'custom', overridesRepo: false, createdBy: 42, status: 'deleted', isLibrary: false },
      { id: 'P_REPO_1', title: 'Repo Shared', origin: 'repo', overridesRepo: false, createdBy: null, status: 'pub', isLibrary: true },
      { id: 'P_REPO_OVR', title: 'Repo Overridden', origin: 'custom', overridesRepo: true, createdBy: 42, status: 'pub', isLibrary: true },
      { id: 'P_OTHER_LIB', title: 'Admin Lib', origin: 'custom', overridesRepo: false, createdBy: 1, status: 'pub', isLibrary: true },
    ];

    const split = probs.splitTeacherProblems(sampleProblems, teacherMe);
    assert.deepEqual(
      split.mine.map((p) => p.id),
      ['P_OWN_1', 'P_OWN_DEL'],
    );
    assert.deepEqual(
      split.library.map((p) => p.id),
      ['P_REPO_1', 'P_REPO_OVR', 'P_OTHER_LIB'],
    );

    const sets = [{ id: 's1', short: 'Tuan 1' }];
    const teacherLibBar = probs.probsBatchBarMarkup({ mode: 'teacher', scope: 'library', statusFilter: 'all', sets });
    assert.equal(teacherLibBar.includes('data-batch-set'), true, 'Teacher library tab must allow adding to teacher set');
    assert.equal(teacherLibBar.includes('toggle-library'), false, 'Teacher library tab must NEVER render toggle-library');
    assert.equal(teacherLibBar.includes('data-batch-action="delete"'), false, 'Teacher library tab must NEVER render delete');
    assert.equal(teacherLibBar.includes('data-batch-action="publish"'), false, 'Teacher library tab must NEVER render publish');
    assert.equal(teacherLibBar.includes('data-batch-vis'), false, 'Teacher library tab must NEVER render visibility select');

    const teacherMineBar = probs.probsBatchBarMarkup({ mode: 'teacher', scope: 'mine', statusFilter: 'all', sets });
    assert.equal(teacherMineBar.includes('toggle-library'), false, 'Teacher mine tab must NEVER render toggle-library');
    assert.equal(teacherMineBar.includes('data-batch-action="publish"'), true);
    assert.equal(teacherMineBar.includes('data-batch-action="delete"'), true);
    assert.equal(teacherMineBar.includes('data-batch-set'), true);

    const adminBar = probs.probsBatchBarMarkup({ mode: 'admin', scope: 'all', statusFilter: 'deleted', sets });
    assert.equal(adminBar.includes('toggle-library'), true, 'Admin retains toggle-library');
    assert.equal(adminBar.includes('data-batch-action="restore"'), true, 'Admin retains restore in deleted view');
    assert.equal(adminBar.includes('data-batch-action="delete"'), true);
  });

  test('4. prob-editor.js enforces ownership guard and renders read-only preview for teacher on shared library problem', async () => {
    const editor = await import('../public/js/admin/prob-editor.js');
    const teacherMe = { id: 42, username: 'tch_a', role: 'teacher' };
    const adminMe = { id: 1, username: 'admin_u', role: 'admin' };

    const ownProb = { id: 'P99', title: 'Bai Cua Toi', origin: 'custom', overridesRepo: false, createdBy: 42, status: 'draft' };
    const sharedProb = { id: 'P01', title: 'Bai Thu Vien', origin: 'repo', overridesRepo: false, createdBy: null, status: 'pub', isLibrary: true };

    assert.equal(editor.canEditProblem(teacherMe, ownProb), true);
    assert.equal(editor.canEditProblem(teacherMe, sharedProb), false);
    assert.equal(editor.canEditProblem(adminMe, sharedProb), true);

    const roState = editor.resolveEditorState(teacherMe, sharedProb);
    assert.equal(roState.canEdit, false);
    assert.equal(roState.readOnlyPreview, true);
    assert.equal(roState.actionsHtml.includes('data-del'), false, 'Shared problem must not render Xóa bài for teacher');
    assert.equal(roState.actionsHtml.includes('data-restore'), false);
    assert.equal(roState.actionsHtml.includes('data-purge'), false);
    assert.equal(roState.noteHtml.includes('data-readonly-banner'), true, 'Shared problem must render read-only banner for teacher');
    assert.equal(roState.noteHtml.includes('#/materials?tab=probs'), true);

    const ownState = editor.resolveEditorState(teacherMe, ownProb);
    assert.equal(ownState.canEdit, true);
    assert.equal(ownState.readOnlyPreview, false);
    assert.equal(ownState.actionsHtml.includes('data-del'), true, 'Own custom problem renders Xóa bài for teacher');
  });

  test('5. dash.js renders Teaching Hub with 3 today cards, class quick-cards, Reset MK shortcut, and zero #/users links for teacher', async () => {
    const dash = await import('../public/js/admin/dash.js');
    const sampleDash = {
      pendingRequests: 2,
      upcomingDeadlines: [
        { id: 10, classroomId: 7, className: 'KTLT Lop A', title: 'Tuan 1 - Lop A', problemSetId: 's1', deadline: Date.now() + 86_400_000, isTimed: false },
      ],
      strugglingStudents: [
        { userId: 9, username: 'sv_s2', fullName: 'Nguyen Van B', classroomId: 7, className: 'KTLT Lop A', problemId: 'P01', problemTitle: 'Tong hai so', failCount: 4, lastVerdict: 'WA', lastSubId: 88, lastAt: Date.now() - 60_000 },
      ],
      kpis: { users: 25, newUsers: 3, submissions: 120, prevSubmissions: 100, acRate: 64, prevAcRate: 60, active: 8, pendingRequests: 2 },
      judge: { ok: true, queue: 0 },
      topStudents: [{ id: 8, username: 'sv_s1', fullName: 'Tran A', avatar: '', solved: 12, tries: 15 }],
      hardest: [{ id: 'P01', title: 'Tong hai so', tried: 10, solved: 3, rate: 30 }],
      punchCard: { matrix: Array.from({ length: 7 }, () => Array(24).fill(0)), max: 1, peak: { day: 0, hour: 8, count: 0 }, total: 0 },
      series: { unit: 'giờ', vals: [1, 2, 3], labels: ['0h', '12h', '23h'] },
    };
    const sampleClasses = [
      { id: 7, name: 'KTLT Lop A', class_code: 'KTLT-1A2B', subject: 'KTLT', semester: 'HK1', myKind: 'owner', student_count: 25, assignment_count: 3, pendingRequests: 2, stuckCount: 1 },
    ];

    const teacherHtml = dash.renderTeacherHubHtml(sampleDash, sampleClasses, 'today');
    assert.equal(teacherHtml.includes('Yêu cầu chờ duyệt vào lớp'), true);
    assert.equal(teacherHtml.includes('Bài kiểm tra sắp mở/đóng'), true);
    assert.equal(teacherHtml.includes('Sinh viên cần chú ý'), true);
    assert.equal(teacherHtml.includes('Quản lý SV &amp; Reset MK trong lớp') || teacherHtml.includes('Quản lý SV & Reset MK trong lớp'), true);
    assert.equal(teacherHtml.includes('#/classes/7?tab=students'), true);
    assert.equal(teacherHtml.includes('#/classes/7?tab=assignments'), true);
    assert.equal(teacherHtml.includes('#/classes/7?tab=grades'), true);
    assert.equal(teacherHtml.includes('#/users'), false, 'Teacher Hub must NEVER link to admin #/users');

    const adminHtml = dash.renderAdminOverviewHtml(sampleDash, 'today');
    assert.equal(adminHtml.includes('Hàng đợi chấm'), true);
    assert.equal(adminHtml.includes('Bản đồ nhiệt'), true);
    assert.equal(adminHtml.includes('Bài tập rớt nhiều nhất'), true);
  });
});

describe('Classrooms 2-Column Workspace, TA Helpdesk, Subs Filter & Users Role Tabs (P1b Task 4)', () => {
  test('1. classes.js contains zero .no-* CSS RBAC toggles and zero inline event attributes', () => {
    const src = fs.readFileSync(path.join(WEB, 'public', 'js', 'admin', 'classes.js'), 'utf8');
    for (const forbidden of ['no-grades', 'no-manage', 'no-assist', 'no-delete', 'no-create']) {
      assert.equal(src.includes(forbidden), false, `classes.js must not reference .${forbidden}`);
    }
    assert.equal(/\bon(?:mouseover|mouseout|click)\s*=/i.test(src), false, 'classes.js must not use inline DOM event attributes');
  });

  test('2. classes.js list view renders distinct Admin Read-Only Inspector, Teacher role cards, and TA Helpdesk switcher cards', async () => {
    const classesMod = await import('../public/js/admin/classes.js');
    assert.equal(typeof classesMod.renderClassListViewHtml, 'function');

    const sampleClasses = [
      {
        id: 101,
        name: 'KTLT Lop A',
        class_code: 'KTLT-1111',
        semester: 'HK1',
        subject: 'KTLT',
        teacherName: 'Thay A',
        teacher_username: 'tch_a',
        myKind: 'owner',
        my_role: 'owner',
        student_count: 30,
        assignment_count: 4,
        pendingRequests: 2,
        stuckCount: 3,
      },
      {
        id: 102,
        name: 'CTDL Lop B',
        class_code: 'CTDL-2222',
        semester: 'HK1',
        subject: 'CTDL',
        teacherName: 'Thay B',
        teacher_username: 'tch_b',
        myKind: 'co',
        my_role: 'co',
        student_count: 25,
        assignment_count: 2,
        pendingRequests: 0,
        stuckCount: 1,
      },
      {
        id: 103,
        name: 'NMLT Lop C',
        class_code: 'NMLT-3333',
        semester: 'HK1',
        subject: 'NMLT',
        teacherName: 'Thay C',
        teacher_username: 'tch_c',
        myKind: 'ta',
        my_role: 'ta',
        student_count: 40,
        assignment_count: 5,
        pendingRequests: 1,
        stuckCount: 2,
      },
    ];

    // Admin list view: teacher filter + read-only banner + "Xem giám sát (Chỉ đọc)" CTA + no create/delete buttons
    const adminListHtml = classesMod.renderClassListViewHtml({
      classes: sampleClasses.map((c) => ({ ...c, myKind: 'admin_readonly', my_role: 'admin' })),
      mode: 'admin',
      teacherFilter: 'all',
    });
    assert.equal(adminListHtml.includes('Giám sát lớp học (Chỉ đọc)'), true);
    assert.equal(adminListHtml.includes('Xem giám sát (Chỉ đọc)'), true);
    assert.equal(adminListHtml.includes('data-teacher-filter'), true);
    assert.equal(adminListHtml.includes('data-new-class'), false, 'Admin must not see Create Class CTA');
    assert.equal(adminListHtml.includes('data-delete-class'), false, 'Admin must not see Delete Class button');
    assert.equal(adminListHtml.includes('Vào quản lý lớp'), false, 'Admin must not see management CTA wording');

    // Teacher list view: role badges (Chủ nhiệm / Đồng quản lý / Trợ giảng lớp này), pending pill, 3 quick buttons, delete only on owner
    const teacherListHtml = classesMod.renderClassListViewHtml({
      classes: sampleClasses,
      mode: 'teacher',
    });
    assert.equal(teacherListHtml.includes('Chủ nhiệm'), true);
    assert.equal(teacherListHtml.includes('Đồng quản lý'), true);
    assert.equal(teacherListHtml.includes('Trợ giảng lớp này'), true);
    assert.equal(teacherListHtml.includes('#/classes/101?tab=students'), true);
    assert.equal(teacherListHtml.includes('#/classes/101?tab=assignments'), true);
    assert.equal(teacherListHtml.includes('#/classes/101?tab=grades'), true);
    assert.equal(teacherListHtml.includes('data-delete-class="101"'), true, 'Owner can delete class 101');
    assert.equal(teacherListHtml.includes('data-delete-class="102"'), false, 'Co-manager cannot delete class 102');
    assert.equal(teacherListHtml.includes('data-delete-class="103"'), false, 'TA cannot delete class 103');

    // TA list view: supervising teacher name, capability pills, stuckCount alerts, no create/delete/export
    const taListHtml = classesMod.renderClassListViewHtml({
      classes: [sampleClasses[2]],
      mode: 'ta',
    });
    assert.equal(taListHtml.includes('Thay C'), true);
    assert.equal(taListHtml.includes('✓ Duyệt SV'), true);
    assert.equal(taListHtml.includes('✓ Giao bài'), true);
    assert.equal(taListHtml.includes('👁 Bảng điểm'), true);
    assert.equal(taListHtml.includes('#/classes/103?tab=support'), true);
    assert.equal(taListHtml.includes('data-new-class'), false);
    assert.equal(taListHtml.includes('data-delete-class'), false);
    assert.equal(taListHtml.includes('export-gradebook'), false);
  });

  test('3. classes.js detail view renders 2-column layout (.class-2col), TA Support Queue default tab, and strict permission-based controls', async () => {
    const classesMod = await import('../public/js/admin/classes.js');
    assert.equal(typeof classesMod.normalizeClassTab, 'function');
    assert.equal(typeof classesMod.renderClassDetailViewHtml, 'function');

    const taPerms = { view: true, grades: false, assist: true, manage: false, deleteClass: false, editCo: false, editTa: false };
    const adminPerms = { view: true, grades: true, assist: false, manage: false, deleteClass: false, editCo: false, editTa: false };
    const ownerPerms = { view: true, grades: true, assist: true, manage: true, deleteClass: true, editCo: true, editTa: true };

    // Default tab for TA is 'support'; for owner is 'dashboard'
    assert.equal(classesMod.normalizeClassTab('', { myRole: 'ta', perms: taPerms }), 'support');
    assert.equal(classesMod.normalizeClassTab('support-queue', { myRole: 'ta', perms: taPerms }), 'support');
    assert.equal(classesMod.normalizeClassTab('grades', { myRole: 'ta', perms: taPerms }), 'support', 'TA blocked from grades tab');
    assert.equal(classesMod.normalizeClassTab('contests', { myRole: 'ta', perms: taPerms }), 'support', 'TA blocked from contests tab');
    assert.equal(classesMod.normalizeClassTab('google', { myRole: 'ta', perms: taPerms }), 'support', 'TA blocked from google tab');
    assert.equal(classesMod.normalizeClassTab('grades', { myRole: 'owner', perms: ownerPerms }), 'grades');
    assert.equal(classesMod.normalizeClassTab('requests', { myRole: 'owner', perms: ownerPerms }), 'students');

    const baseClassData = {
      classroom: { id: 101, name: 'KTLT Lop A', class_code: 'KTLT-1111', semester: 'HK1', subject: 'KTLT', google_course_id: '' },
      students: [{ id: 21, username: 'sv_s2', full_name: 'Nguyen Van B', solved_count: 1, total_subs: 5, last_seen: Date.now() }],
      pendingRequests: [{ id: 22, username: 'sv_pend', full_name: 'Le Thi C', requested_at: Date.now() - 30_000 }],
      assignments: [{ id: 501, title: 'Tuan 1', problem_set_id: 's1', is_timed: 0, deadline: Date.now() + 86_400_000 }],
      managers: [{ id: 1, username: 'tch_a', full_name: 'Thay A', is_owner: true, kind: 'owner', status: 'active' }],
    };
    const sampleQueue = [
      { userId: 21, username: 'sv_s2', fullName: 'Nguyen Van B', problemId: 'P01', problemTitle: 'Tong hai so', failCount: 4, lastVerdict: 'WA', lastSubId: 777, lastAt: Date.now() - 10_000 },
    ];

    // TA viewing Support Queue tab
    const taSupportHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: taPerms, myRole: 'ta' },
      supportQueue: sampleQueue,
      activeTab: 'support',
      mode: 'ta',
    });
    assert.equal(taSupportHtml.includes('class-2col'), true);
    assert.equal(taSupportHtml.includes('class-2col-rail'), true);
    assert.equal(taSupportHtml.includes('class-2col-main'), true);
    assert.equal(taSupportHtml.includes('Hàng đợi hỗ trợ'), true);
    assert.equal(taSupportHtml.includes('data-copy-class-code="KTLT-1111"'), true);
    assert.equal(taSupportHtml.includes('sv_s2'), true);
    assert.equal(taSupportHtml.includes('P01'), true);
    assert.equal(taSupportHtml.includes('data-view-sub="777"'), true);
    assert.equal(taSupportHtml.includes('data-tab="grades"'), false, 'TA rail must not include grades tab');
    assert.equal(taSupportHtml.includes('data-tab="google"'), false, 'TA rail must not include google tab');
    assert.equal(taSupportHtml.includes('data-tab="staff"'), false, 'TA rail must not include staff tab');

    // TA viewing Students tab: can approve join requests, cannot import students, reset password, or remove student
    const taStudentsHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: taPerms, myRole: 'ta' },
      supportQueue: sampleQueue,
      activeTab: 'students',
      mode: 'ta',
    });
    assert.equal(taStudentsHtml.includes('data-approve-req="22"'), true, 'TA with perms.assist can approve requests');
    assert.equal(taStudentsHtml.includes('data-import-students'), false, 'TA must not see Import Students button');
    assert.equal(taStudentsHtml.includes('data-reset-pwd'), false, 'TA must not see Reset Password button');
    assert.equal(taStudentsHtml.includes('data-remove-student'), false, 'TA must not see Remove Student button');

    // TA viewing Assignments tab: can create & edit assignment, cannot delete assignment
    const taAssignHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: taPerms, myRole: 'ta' },
      supportQueue: sampleQueue,
      activeTab: 'assignments',
      mode: 'ta',
    });
    assert.equal(taAssignHtml.includes('data-new-assignment'), true);
    assert.equal(taAssignHtml.includes('data-edit-assignment="501"'), true);
    assert.equal(taAssignHtml.includes('data-delete-assignment'), false, 'TA must not see Delete Assignment button');

    // Admin viewing Students & Assignments tabs: strictly read-only
    const adminStudentsHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: adminPerms, myRole: 'admin' },
      supportQueue: sampleQueue,
      activeTab: 'students',
      mode: 'admin',
    });
    assert.equal(adminStudentsHtml.includes('Giám sát lớp học (Chỉ đọc)'), true);
    assert.equal(adminStudentsHtml.includes('data-approve-req'), false, 'Admin read-only must not render approve button');
    assert.equal(adminStudentsHtml.includes('data-import-students'), false, 'Admin read-only must not render import button');
    assert.equal(adminStudentsHtml.includes('data-reset-pwd'), false, 'Admin read-only must not render class password reset');
    assert.equal(adminStudentsHtml.includes('data-remove-student'), false);
    assert.equal(adminStudentsHtml.includes('data-tab="google"'), false, 'Admin read-only rail must not render google sync tab');

    const adminAssignHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: adminPerms, myRole: 'admin' },
      supportQueue: sampleQueue,
      activeTab: 'assignments',
      mode: 'admin',
    });
    assert.equal(adminAssignHtml.includes('data-new-assignment'), false);
    assert.equal(adminAssignHtml.includes('data-edit-assignment'), false);
    assert.equal(adminAssignHtml.includes('data-delete-assignment'), false);

    // Owner Teacher viewing Students tab: sees Import, Approve, Reset Password, and Remove Student
    const ownerStudentsHtml = classesMod.renderClassDetailViewHtml({
      currentClass: { ...baseClassData, perms: ownerPerms, myRole: 'owner' },
      supportQueue: sampleQueue,
      activeTab: 'students',
      mode: 'teacher',
    });
    assert.equal(ownerStudentsHtml.includes('data-approve-req="22"'), true);
    assert.equal(ownerStudentsHtml.includes('data-import-students'), true);
    assert.equal(ownerStudentsHtml.includes('data-reset-pwd="21"'), true, 'Teacher must retain student password reset trigger in class');
    assert.equal(ownerStudentsHtml.includes('data-remove-student="21"'), true);
    assert.equal(ownerStudentsHtml.includes('data-tab="support"'), true, 'Teacher rail also exposes Hàng đợi hỗ trợ');
  });

  test('4. subs.js supports classId filter & subId deep-link from support queue', async () => {
    const subsMod = await import('../public/js/admin/subs.js');
    assert.equal(typeof subsMod.parseSubsQuery, 'function');
    assert.equal(typeof subsMod.renderSubsFilterBarHtml, 'function');

    const parsed = subsMod.parseSubsQuery('?user=sv_s2&problem=P01&classId=101&subId=777');
    assert.equal(parsed.user, 'sv_s2');
    assert.equal(parsed.problem, 'P01');
    assert.equal(parsed.classId, '101');
    assert.equal(parsed.subId, 777);

    const filterHtml = subsMod.renderSubsFilterBarHtml({
      f: parsed,
      problems: [{ id: 'P01', title: 'Tong hai so' }],
      sets: [{ id: 's1', short: 'Tuan 1' }],
      classes: [{ id: 101, name: 'KTLT Lop A', class_code: 'KTLT-1111' }],
      mode: 'teacher',
    });
    assert.equal(filterHtml.includes('data-f="classId"'), true);
    assert.equal(filterHtml.includes('KTLT Lop A'), true);

    const adminClient = client();
    await adminClient('/api/login', { method: 'POST', body: { username: 'admin_u', password: 'pw-admin-123' } });
    const classes = (await adminClient('/api/classes')).data;
    const clsA = classes.find((c) => c.name === 'KTLT Lop A');
    assert.ok(clsA);
    const subsRes = await adminClient(`/api/admin/submissions?classId=${clsA.id}`);
    assert.equal(subsRes.status, 200);
    assert.equal(subsRes.data.rows.length > 0, true);
    assert.equal(subsRes.data.rows.every((r) => r.username === 'sv_s2'), true, 'classId filter must scope submissions to Class A students');
  });

  test('5. users.js & GET /api/admin/users expose taClasses, online status and filter by role tabs', async () => {
    const usersMod = await import('../public/js/admin/users.js');
    assert.equal(Array.isArray(usersMod.USER_ROLE_TABS), true);
    assert.deepEqual(
      usersMod.USER_ROLE_TABS.map((t) => t.label),
      ['Tất cả', 'Đang Online', 'Quản trị', 'Giảng viên', 'Trợ giảng đang gán', 'Sinh viên'],
    );

    const adminClient = client();
    await adminClient('/api/login', { method: 'POST', body: { username: 'admin_u', password: 'pw-admin-123' } });
    const apiUsers = (await adminClient('/api/admin/users')).data;
    const taUser = apiUsers.find((u) => u.username === 'sv_s1');
    assert.ok(taUser, 'sv_s1 must exist in /api/admin/users');
    assert.equal(Number(taUser.taClasses) >= 1, true, 'GET /api/admin/users must include taClasses >= 1 for assigned TA sv_s1');
    const adminUser = apiUsers.find((u) => u.username === 'admin_u');
    assert.equal(adminUser?.online, true, 'logged-in admin_u must be marked online');

    const tabsHtml = usersMod.userRoleTabsMarkup(apiUsers, 'ta');
    assert.equal(tabsHtml.includes('Tất cả'), true);
    assert.equal(tabsHtml.includes('Đang Online'), true);
    assert.equal(tabsHtml.includes('Quản trị'), true);
    assert.equal(tabsHtml.includes('Giảng viên'), true);
    assert.equal(tabsHtml.includes('Trợ giảng đang gán'), true);
    assert.equal(tabsHtml.includes('Sinh viên'), true);
    assert.equal(tabsHtml.includes('data-role-tab="online"'), true);
    assert.equal(tabsHtml.includes('data-role-tab="ta"'), true);

    const filteredOnline = usersMod.filterUsersByRoleTab(apiUsers, 'online');
    assert.equal(filteredOnline.some((u) => u.username === 'admin_u'), true);

    const filteredTa = usersMod.filterUsersByRoleTab(apiUsers, 'ta');
    assert.equal(filteredTa.some((u) => u.username === 'sv_s1'), true);
    assert.equal(filteredTa.some((u) => u.username === 'sv_s2'), false);

    const filteredTeachers = usersMod.filterUsersByRoleTab(apiUsers, 'teacher');
    assert.equal(filteredTeachers.every((u) => u.role === 'teacher'), true);

    const filteredAdmins = usersMod.filterUsersByRoleTab(apiUsers, 'admin');
    assert.equal(filteredAdmins.every((u) => u.role === 'admin'), true);
  });
});

describe('Design Token Harmonization & Dead Code Cleanup (P1b Task 5)', () => {
  test('1. Dead files (login-scene.js, login-scene.css, book-reader.js, books.json) are removed and have zero references in web/public/', () => {
    const deadPaths = [
      path.join(WEB, 'public', 'js', 'views', 'login-scene.js'),
      path.join(WEB, 'public', 'css', 'login-scene.css'),
      path.join(WEB, 'public', 'js', 'views', 'book-reader.js'),
      path.join(WEB, 'public', 'content', 'books.json'),
    ];
    for (const p of deadPaths) {
      assert.equal(fs.existsSync(p), false, `Dead file must be deleted: ${path.relative(WEB, p)}`);
    }

    const walk = (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      let files = [];
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) files = files.concat(walk(full));
        else if (/\.(?:js|css|html|json)$/i.test(e.name)) files.push(full);
      }
      return files;
    };

    const publicFiles = walk(path.join(WEB, 'public'));
    const refRe = /login-scene|book-reader|books\.json/;
    for (const file of publicFiles) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(refRe.test(content), false, `Dangling reference to dead file found in ${path.relative(WEB, file)}`);
    }
  });

  test('2. class.js, course.js, and admin/classes.js use CSS custom properties & token classes with zero hardcoded hex colors or ad-hoc pixel border-radius', () => {
    const targetFiles = [
      path.join(WEB, 'public', 'js', 'views', 'class.js'),
      path.join(WEB, 'public', 'js', 'views', 'course.js'),
      path.join(WEB, 'public', 'js', 'admin', 'classes.js'),
    ];

    for (const file of targetFiles) {
      const rel = path.relative(WEB, file);
      const src = fs.readFileSync(file, 'utf8');
      const hexMatches = src.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
      assert.deepEqual(hexMatches, [], `${rel} must not contain inline hardcoded hex colors`);
      const radiusMatches = src.match(/border-radius\s*:\s*\d+px/gi) || [];
      assert.deepEqual(radiusMatches, [], `${rel} must use var(--r-*) tokens or classes instead of pixel border-radius`);
    }

    const themeCss = fs.readFileSync(path.join(WEB, 'public', 'css', 'theme.css'), 'utf8');
    const pagesCss = fs.readFileSync(path.join(WEB, 'public', 'css', 'pages.css'), 'utf8');
    const adminCss = fs.readFileSync(path.join(WEB, 'public', 'css', 'admin.css'), 'utf8');
    assert.equal(themeCss.includes('.status-badge') || pagesCss.includes('.status-badge'), true, 'Reusable .status-badge token classes must be defined');
    assert.equal(pagesCss.includes('.course-hero-banner'), true, 'Reusable .course-hero-banner token rules must be defined');
    assert.equal(adminCss.includes('.class-role-pill'), true, 'Reusable .class-role-pill token classes must be defined in admin.css');
  });

  test('3. admin/classes.js syncs history.replaceState with ?tab=submissions when filtering student submissions from support queue', () => {
    const src = fs.readFileSync(path.join(WEB, 'public', 'js', 'admin', 'classes.js'), 'utf8');
    const handlerMatch = src.match(/\[data-filter-student-subs\][\s\S]{0,450}loadClassSubs\(\)/);
    assert.ok(handlerMatch, '[data-filter-student-subs] handler must exist in admin/classes.js');
    assert.equal(
      handlerMatch[0].includes('history.replaceState') && handlerMatch[0].includes('tab=submissions'),
      true,
      '[data-filter-student-subs] handler must sync history.replaceState with ?tab=submissions',
    );
  });

  test('4. Multi-role workspace UI exposes ws-identity-card, ws-hero, ws-scope-bar, admin notification bell, and inline co-invite actions', () => {
    const adminCss = fs.readFileSync(path.join(WEB, 'public', 'css', 'admin.css'), 'utf8');
    const adminMain = fs.readFileSync(path.join(WEB, 'public', 'js', 'admin', 'main.js'), 'utf8');
    const notifSrc = fs.readFileSync(path.join(WEB, 'public', 'js', 'notifications.js'), 'utf8');
    const coursesSrc = fs.readFileSync(path.join(WEB, 'public', 'js', 'admin', 'courses.js'), 'utf8');
    const setsSrc = fs.readFileSync(path.join(WEB, 'public', 'js', 'admin', 'sets.js'), 'utf8');

    for (const tokenClass of ['.ws-identity-card', '.ws-hero', '.ws-scope-bar', '.hub-action-card', '.class-grid', '.class-rail-card', '.vis-chip']) {
      assert.equal(adminCss.includes(tokenClass), true, `admin.css must define ${tokenClass}`);
    }
    assert.equal(adminCss.includes('#111422'), false, 'Legacy mismatched dark hex #111422 must be removed from admin.css');
    assert.equal(adminMain.includes('mountNotificationBell'), true, 'admin/main.js must mount notification bell in workspace shells');
    assert.equal(notifSrc.includes('data-notif-class-invite'), true, 'notifications.js must render inline accept/decline buttons for class_co_invite');
    assert.equal(coursesSrc.includes('readOnlyTeacherAudit'), true, 'courses.js must guard teacher audit scope as read-only');
    assert.equal(setsSrc.includes('readOnlyAudit'), true, 'sets.js must guard teacher audit scope as read-only');
  });
});



