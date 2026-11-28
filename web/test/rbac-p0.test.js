import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5200 + Math.floor(Math.random() * 500);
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
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-rbac-p0-'));
  fs.cpSync(path.join(WEB, 'test', 'fixtures', 'problems'), path.join(dataDir, 'problems'), { recursive: true });
  server = spawn(process.execPath, [path.join(WEB, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR: dataDir,
      PROBLEMS_DIR: path.join(dataDir, 'problems'),
      REGISTER_CODE: 'LOP-RBAC',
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

describe('RBAC P0: Problem ownership, sets-order & upsertMeta', () => {
  const admin = client();
  const teacherA = client();
  const teacherB = client();
  const student = client();

  let teacherASetId = '';

  test('setup accounts and problems (ADM_DRAFT, ADM_PUB, TCH_A1)', async () => {
    assert.equal((await admin('/api/register', { method: 'POST', body: { username: 'admin_u', password: 'pw-admin-123', code: 'LOP-RBAC' } })).data.role, 'admin');
    assert.equal((await teacherA('/api/register', { method: 'POST', body: { username: 'tch_a', password: 'pw-teacher-123', code: 'LOP-RBAC' } })).status, 201);
    assert.equal((await teacherB('/api/register', { method: 'POST', body: { username: 'tch_b', password: 'pw-teacher-123', code: 'LOP-RBAC' } })).status, 201);
    assert.equal((await student('/api/register', { method: 'POST', body: { username: 'sv_a', password: 'pw-student-123', code: 'LOP-RBAC' } })).status, 201);

    const users = (await admin('/api/admin/users')).data;
    const idMap = Object.fromEntries(users.map((u) => [u.username, u.id]));
    assert.equal((await admin(`/api/admin/users/${idMap.tch_a}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);
    assert.equal((await admin(`/api/admin/users/${idMap.tch_b}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);

    // 1. Admin creates ADM_DRAFT (draft) and ADM_PUB (pub, non-library)
    const admDraft = await admin('/api/admin/problems', { method: 'POST', body: { id: 'ADM_DRAFT' } });
    assert.equal(admDraft.status, 201);
    assert.equal(admDraft.data.status, 'draft');

    const admPub = await admin('/api/admin/problems', { method: 'POST', body: { id: 'ADM_PUB' } });
    assert.equal(admPub.status, 201);
    assert.equal((await admin('/api/admin/problems/ADM_PUB/tests/new', { method: 'POST', body: { input: '1\n', output: '1\n' } })).status, 200);
    const pubRes = await admin('/api/admin/problems/ADM_PUB', {
      method: 'PUT',
      body: { title: 'Admin Public Problem', status: 'pub', visibility: 'public' },
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.data.status, 'pub');

    // Teacher A creates TCH_A1 (draft)
    const tchA1 = await teacherA('/api/admin/problems', { method: 'POST', body: { id: 'TCH_A1' } });
    assert.equal(tchA1.status, 201);
    assert.equal(tchA1.data.status, 'draft');

    // Teacher A creates a personal set for set_add tests
    const ownSet = await teacherA('/api/admin/sets/new', { method: 'PUT', body: { title: 'Khoi Teacher A', status: 'draft', problems: [] } });
    assert.equal(ownSet.status, 200);
    teacherASetId = ownSet.data.id;
  });

  test('Teacher B calling GET /api/admin/problems sees neither ADM_DRAFT nor TCH_A1', async () => {
    const res = await teacherB('/api/admin/problems');
    assert.equal(res.status, 200);
    const ids = res.data.map((p) => p.id);
    assert.equal(ids.includes('ADM_DRAFT'), false, 'Teacher B must not see Admin draft');
    assert.equal(ids.includes('TCH_A1'), false, 'Teacher B must not see Teacher A draft');
    assert.equal(ids.includes('ADM_PUB'), true, 'Teacher B can see published public problem');
    assert.equal(ids.includes('P01'), true, 'Teacher B can see published repo problem');

    // Direct detail/test reads on foreign drafts must also be blocked
    assert.equal((await teacherB('/api/admin/problems/ADM_DRAFT')).status, 403);
    assert.equal((await teacherB('/api/admin/problems/TCH_A1')).status, 403);

    // Teacher A still sees their own draft TCH_A1
    const resA = await teacherA('/api/admin/problems');
    assert.equal(resA.status, 200);
    const idsA = resA.data.map((p) => p.id);
    assert.equal(idsA.includes('TCH_A1'), true, 'Teacher A must see own draft');
    assert.equal(idsA.includes('ADM_DRAFT'), false, 'Teacher A must not see Admin draft');
  });

  test('Teacher A gets 403 on repo/foreign problem edits, revert, and sets-order', async () => {
    assert.equal((await teacherA('/api/admin/problems/P01', { method: 'PUT', body: { title: 'Hijacked Repo' } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/ADM_PUB', { method: 'PUT', body: { title: 'Hijacked Admin Pub' } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/ADM_DRAFT', { method: 'PUT', body: { title: 'Hijacked Admin Draft' } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/ADM_PUB/revert', { method: 'POST' })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/P01/tests/new', { method: 'POST', body: { input: '2\n', output: '2\n' } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/ADM_PUB/subtasks', { method: 'PUT', body: { reset: true } })).status, 403);
    assert.equal((await teacherA('/api/admin/sets-order', { method: 'PUT', body: { order: ['ch08', 'ch01'] } })).status, 403);
    assert.equal((await teacherB('/api/admin/problems/TCH_A1', { method: 'PUT', body: { title: 'Hijacked TCH_A1' } })).status, 403);

    // Verify ADM_PUB and P01 were not modified
    const admPubCheck = await admin('/api/admin/problems/ADM_PUB');
    assert.equal(admPubCheck.data.title, 'Admin Public Problem');
    const p01Check = await admin('/api/admin/problems/P01');
    assert.equal(p01Check.data.origin, 'repo');

    // Teacher A CAN edit their own custom problem TCH_A1
    const ownEdit = await teacherA('/api/admin/problems/TCH_A1', { method: 'PUT', body: { title: 'Teacher A Owned' } });
    assert.equal(ownEdit.status, 200);
    assert.equal(ownEdit.data.title, 'Teacher A Owned');

    // Admin CAN reorder sets
    assert.equal((await admin('/api/admin/sets-order', { method: 'PUT', body: { order: ['ch01', 'ch07', 'ch08'] } })).status, 200);
  });

  test('Teacher A gets 403 on batch toggle-library and unauthorized batch targets without partial mutation', async () => {
    const tog = await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'toggle-library', ids: ['TCH_A1'] } });
    assert.equal(tog.status, 403);
    assert.equal((await admin('/api/admin/problems')).data.find((p) => p.id === 'TCH_A1').isLibrary, false);

    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'add-library', ids: ['TCH_A1'] } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'publish', ids: ['ADM_DRAFT'] } })).status, 403);
    assert.equal((await admin('/api/admin/problems/ADM_DRAFT')).data.status, 'draft');

    // Mixed batch containing own + foreign problem must fail 403 without mutating own problem
    const mixed = await teacherA('/api/admin/problems/batch', {
      method: 'POST',
      body: { action: 'visibility', ids: ['TCH_A1', 'ADM_DRAFT'], visibility: 'unlisted' },
    });
    assert.equal(mixed.status, 403);
    assert.equal((await teacherA('/api/admin/problems/TCH_A1')).data.visibility, 'draft');

    // Batch set_add against admin's set or against foreign draft must fail 403, while public/library problem onto own set succeeds (200)
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId: 'ch01', ids: ['TCH_A1'] } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId: teacherASetId, ids: ['ADM_DRAFT'] } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId: teacherASetId, ids: ['ADM_PUB'] } })).status, 200);
    assert.equal((await teacherA('/api/admin/sets')).data.find((s) => s.id === teacherASetId).problems.includes('ADM_PUB'), true);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_remove', setId: teacherASetId, ids: ['ADM_PUB'] } })).status, 200);
    assert.equal((await teacherA('/api/admin/sets')).data.find((s) => s.id === teacherASetId).problems.includes('ADM_PUB'), false);
    assert.equal((await teacherA(`/api/admin/sets/${teacherASetId}`, { method: 'PUT', body: { title: 'Khoi Teacher A', status: 'draft', problems: ['ADM_DRAFT'] } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'delete', ids: ['ADM_PUB'] } })).status, 403);
  });

  test('Admin DELETE followed by POST /restore on TCH_A1 succeeds (200) without SQLite parameter crash', async () => {
    // Teacher A cannot delete or restore foreign problems
    assert.equal((await teacherA('/api/admin/problems/ADM_PUB', { method: 'DELETE' })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/ADM_DRAFT/restore', { method: 'POST' })).status, 403);

    const delRes = await admin('/api/admin/problems/TCH_A1', { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.status, 'deleted');

    const restoreRes = await admin('/api/admin/problems/TCH_A1/restore', { method: 'POST' });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.data.status, 'draft');

    // Ownership is preserved across delete & restore
    const reEdit = await teacherA('/api/admin/problems/TCH_A1', { method: 'PUT', body: { title: 'Still Owned By Teacher A' } });
    assert.equal(reEdit.status, 200);
    assert.equal(reEdit.data.title, 'Still Owned By Teacher A');
  });
});

describe('RBAC P0: Login taClasses sync & Teacher student-profile visibility', () => {
  const admin = client();
  const teacherA = client();
  const teacherB = client();
  const studentA = client();
  const studentTa = client();
  const studentOther = client();

  let classAId = 0;
  let classACode = '';
  let classBId = 0;
  let classBCode = '';

  test('setup classrooms, enrollments, TA assignment, and practice submission', async () => {
    const admLogin = await admin('/api/login', { method: 'POST', body: { username: 'admin_u', password: 'pw-admin-123' } });
    assert.equal(admLogin.status, 200);

    const tchALogin = await teacherA('/api/login', { method: 'POST', body: { username: 'tch_a', password: 'pw-teacher-123' } });
    assert.equal(tchALogin.status, 200);

    assert.equal((await teacherB('/api/login', { method: 'POST', body: { username: 'tch_b', password: 'pw-teacher-123' } })).status, 200);
    assert.equal((await studentA('/api/login', { method: 'POST', body: { username: 'sv_a', password: 'pw-student-123' } })).status, 200);

    assert.equal((await studentTa('/api/register', { method: 'POST', body: { username: 'sv_ta', password: 'pw-student-123', code: 'LOP-RBAC' } })).status, 201);
    assert.equal((await studentOther('/api/register', { method: 'POST', body: { username: 'sv_other', password: 'pw-student-123', code: 'LOP-RBAC' } })).status, 201);

    // Teacher A creates Class A; Teacher B creates Class B
    const clsA = await teacherA('/api/classes', { method: 'POST', body: { name: 'Lop Teacher A', subject: 'KTLT' } });
    assert.equal(clsA.status, 200);
    classAId = clsA.data.classroom.id;
    classACode = clsA.data.classroom.class_code;

    const clsB = await teacherB('/api/classes', { method: 'POST', body: { name: 'Lop Teacher B', subject: 'CTDL' } });
    assert.equal(clsB.status, 200);
    classBId = clsB.data.classroom.id;
    classBCode = clsB.data.classroom.class_code;

    // sv_a joins Class A (approved) and only requests Class B (pending)
    assert.equal((await studentA('/api/classes/join', { method: 'POST', body: { classCode: classACode } })).status, 200);
    assert.equal((await studentA('/api/classes/join', { method: 'POST', body: { classCode: classBCode } })).status, 200);

    const users = (await admin('/api/admin/users')).data;
    const svAId = users.find((u) => u.username === 'sv_a').id;
    assert.equal((await teacherA(`/api/classes/${classAId}/requests/${svAId}/approve`, { method: 'POST' })).status, 200);

    // Assign sv_ta as TA of Class A
    assert.equal((await teacherA(`/api/classes/${classAId}/co-managers`, { method: 'POST', body: { username: 'sv_ta', kind: 'ta' } })).status, 200);

    // Seed a non-AC practice submission for sv_a on ADM_PUB so private fields are populated
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, 'ADM_PUB', 'int main(){return 0;}', 'WA', 10, 1024, 0, 1, 'c', ?)`,
      ).run(svAId, Date.now());
    } finally {
      db.close();
    }
  });

  test('fresh POST /api/login returns taClasses === 1 matching /api/me after TA assignment', async () => {
    const taClient = client();
    const loginRes = await taClient('/api/login', { method: 'POST', body: { username: 'sv_ta', password: 'pw-student-123' } });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.taClasses, 1, 'POST /api/login must include taClasses === 1');

    const meRes = await taClient('/api/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.taClasses, 1);
    assert.equal(loginRes.data.taClasses, meRes.data.user.taClasses);

    const otherLogin = await client()('/api/login', { method: 'POST', body: { username: 'sv_other', password: 'pw-student-123' } });
    assert.equal(otherLogin.status, 200);
    assert.equal(otherLogin.data.taClasses, 0);

    const tchLogin = await client()('/api/login', { method: 'POST', body: { username: 'tch_a', password: 'pw-teacher-123' } });
    assert.equal(tchLogin.status, 200);
    assert.equal(tchLogin.data.taClasses, 0);
  });

  test('student and student-TA viewers still receive isPrivateHidden === true on sv_a profile', async () => {
    const resOther = await studentOther('/api/users/sv_a/profile');
    assert.equal(resOther.status, 200);
    assert.equal(resOther.data.isPrivateHidden, true);
    assert.deepEqual(resOther.data.unsolved, []);
    assert.equal(resOther.data.unsolvedTotal, 0);
    assert.deepEqual(resOther.data.recent, []);
    assert.deepEqual(resOther.data.practiceVerdicts, {});

    const resTa = await studentTa('/api/users/sv_a/profile');
    assert.equal(resTa.status, 200);
    assert.equal(resTa.data.isPrivateHidden, true, 'Student TA must not gain teacher profile privacy bypass');
    assert.deepEqual(resTa.data.recent, []);
  });

  test('class teacher tch_a receives isPrivateHidden === false and full student details; tch_b does not', async () => {
    const resA = await teacherA('/api/users/sv_a/profile');
    assert.equal(resA.status, 200);
    assert.equal(resA.data.isPrivateHidden, false);
    assert.equal(resA.data.isAdminViewer, false);
    assert.equal(resA.data.unsolvedTotal, 1);
    assert.equal(resA.data.unsolved.length, 1);
    assert.equal(resA.data.unsolved[0].problemId, 'ADM_PUB');
    assert.equal(resA.data.recent.length, 1);
    assert.equal(resA.data.practiceVerdicts.WA, 1);

    // Admin continues to see full details
    const resAdm = await admin('/api/users/sv_a/profile');
    assert.equal(resAdm.status, 200);
    assert.equal(resAdm.data.isPrivateHidden, false);
    assert.equal(resAdm.data.isAdminViewer, true);

    // Teacher B only has a pending join request from sv_a in Class B -> still private
    const resB = await teacherB('/api/users/sv_a/profile');
    assert.equal(resB.status, 200);
    assert.equal(resB.data.isPrivateHidden, true, 'Teacher with only pending student request or no shared class must stay hidden');
    assert.deepEqual(resB.data.unsolved, []);
    assert.equal(resB.data.unsolvedTotal, 0);
    assert.deepEqual(resB.data.recent, []);
    assert.deepEqual(resB.data.practiceVerdicts, {});

    // Teachers cannot bypass privacy when viewing other teacher profiles
    const resTch = await teacherA('/api/users/tch_b/profile');
    assert.equal(resTch.status, 200);
    assert.equal(resTch.data.isPrivateHidden, true);
  });

  test('co-manager teacher gets student-profile visibility only after accepting class invite', async () => {
    const inv = await teacherA(`/api/classes/${classAId}/co-managers`, { method: 'POST', body: { username: 'tch_b', kind: 'co' } });
    assert.equal(inv.status, 200);
    assert.equal(inv.data.invited, true);

    const beforeAccept = await teacherB('/api/users/sv_a/profile');
    assert.equal(beforeAccept.status, 200);
    assert.equal(beforeAccept.data.isPrivateHidden, true, 'Pending co-manager invite must not grant profile visibility');

    assert.equal((await teacherB(`/api/classes/${classAId}/invite/accept`, { method: 'POST' })).status, 200);

    const afterAccept = await teacherB('/api/users/sv_a/profile');
    assert.equal(afterAccept.status, 200);
    assert.equal(afterAccept.data.isPrivateHidden, false, 'Active co-manager in class_staff must see student details');
    assert.equal(afterAccept.data.recent.length, 1);
  });

  test('GET /api/classes/:id/export-dossier maps Python submissions to .py (not .cpp) in ZIP entries', async () => {
    const users = (await admin('/api/admin/users')).data;
    const svAId = users.find((u) => u.username === 'sv_a').id;

    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      const insertAc = db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, ?, ?, 'AC', 15, 2048, 1, 1, ?, ?)`,
      );
      const now = Date.now();
      insertAc.run(svAId, 'P01', 'print(int(input()) * 2)\n', 'py', now);
      insertAc.run(svAId, 'ADM_PUB', 'print(1)\n', 'pypy3', now + 1);
      insertAc.run(svAId, 'TCH_A1', 'int main(){return 0;}\n', 'c', now + 2);
    } finally {
      db.close();
    }

    const res = await teacherA.raw(`/api/classes/${classAId}/export-dossier`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/zip/i);

    const buf = Buffer.from(await res.arrayBuffer());
    const eocdPos = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.notEqual(eocdPos, -1, 'ZIP End of Central Directory must be present');
    const totalEntries = buf.readUInt16LE(eocdPos + 10);
    let pos = buf.readUInt32LE(eocdPos + 16);
    const names = [];
    const contents = new Map();
    for (let i = 0; i < totalEntries; i++) {
      assert.equal(buf.readUInt32LE(pos), 0x02014b50, 'Central directory signature must match');
      const method = buf.readUInt16LE(pos + 10);
      const compSize = buf.readUInt32LE(pos + 20);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const localOffset = buf.readUInt32LE(pos + 42);
      const entryName = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
      names.push(entryName);
      const localNameLen = buf.readUInt16LE(localOffset + 26);
      const localExtraLen = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compSlice = buf.subarray(dataStart, dataStart + compSize);
      const text = (method === 8 ? zlib.inflateRawSync(compSlice) : compSlice).toString('utf8');
      contents.set(entryName, text);
      pos += 46 + nameLen + extraLen + commentLen;
    }

    const p01PyEntry = names.find((n) => n.endsWith('/P01_AC.py'));
    assert.ok(p01PyEntry, `Expected .py entry for P01, got: ${names.join(', ')}`);
    assert.equal(names.some((n) => n.endsWith('/P01_AC.cpp')), false, 'P01 with lang=py must not be exported as .cpp');
    assert.equal(contents.get(p01PyEntry).startsWith('# MiniJudge Submission Backup'), true, 'Python dossier entry must use # comments');
    assert.equal(contents.get(p01PyEntry).startsWith('/**'), false, 'Python dossier entry must not use /** block comments');
    assert.equal(names.some((n) => n.endsWith('/ADM_PUB_AC.py')), true, `Expected .py entry for pypy3 ADM_PUB, got: ${names.join(', ')}`);
    assert.equal(names.some((n) => n.endsWith('/ADM_PUB_AC.cpp')), false, 'ADM_PUB with lang=pypy3 must not be exported as .cpp');
    const tchCEntry = names.find((n) => n.endsWith('/TCH_A1_AC.c'));
    assert.ok(tchCEntry, `Expected .c entry for TCH_A1, got: ${names.join(', ')}`);
    assert.equal(contents.get(tchCEntry).startsWith('/**'), true, 'C dossier entry must keep /** block comments');

    // TA in class still receives 403 on dossier export
    const taRes = await studentTa.raw(`/api/classes/${classAId}/export-dossier`);
    assert.equal(taRes.status, 403);
  });

  test('Multi-tenant teacher isolation: hidden test masking, contest classIds binding, per-class dashboard, and scoped rejudge', async () => {
    // 1. Admin adds a reference solution to ADM_PUB; Teacher A previews ADM_PUB -> solution and non-sample tests are masked, raw test endpoint returns 403
    assert.equal(
      (await admin('/api/admin/problems/ADM_PUB', {
        method: 'PUT',
        body: { title: 'Admin Public Problem', status: 'pub', visibility: 'public', solution: 'int main(){return 42;}' },
      })).status,
      200,
    );
    const tchPreview = await teacherA('/api/admin/problems/ADM_PUB');
    assert.equal(tchPreview.status, 200);
    assert.equal(tchPreview.data.solution, '', 'Non-owner teacher must not see reference solution of shared/system problem');
    assert.equal((await teacherA('/api/admin/problems/ADM_PUB/tests/1')).status, 403, 'Non-owner teacher must not read hidden test case');

    // 2. Teacher A creates a contest bound to Class A (classIds: [classAId])
    const now = Date.now();
    const contestRes = await teacherA('/api/admin/contests', {
      method: 'POST',
      body: {
        title: 'Kiem tra Lop A',
        startAt: now - 60_000,
        endAt: now + 3600_000,
        status: 'draft',
        visibility: 'public',
        settings: { code: '', classIds: [classAId] },
      },
    });
    assert.equal(contestRes.status, 201);
    const contestAId = contestRes.data.id;
    assert.deepEqual(contestRes.data.settings.classIds, [classAId]);

    assert.equal(
      (await teacherA(`/api/admin/contests/${contestAId}/problems`, {
        method: 'PUT',
        body: { problems: [{ problemId: 'ADM_PUB', subtasks: [{ name: 'All', tests: '1', points: 100 }] }] },
      })).status,
      200,
    );
    assert.equal(
      (await teacherA(`/api/admin/contests/${contestAId}`, {
        method: 'PUT',
        body: { status: 'published', visibility: 'public', settings: { code: '', classIds: [classAId] } },
      })).status,
      200,
    );

    // Enrolled student sv_a sees and can access Contest A; outsider sv_other cannot
    const svAContests = await studentA('/api/contests');
    assert.equal(svAContests.data.contests.some((c) => c.id === contestAId), true, 'Enrolled student in Class A must see class-bound contest');
    const svOtherContests = await studentOther('/api/contests');
    assert.equal(svOtherContests.data.contests.some((c) => c.id === contestAId), false, 'Outsider student must not see Class A contest');
    assert.equal((await studentOther(`/api/contests/${contestAId}`)).status, 403, 'Outsider student must get 403 on Class A contest');

    // Co-teacher B (active co-manager of Class A) can also manage Contest A
    const tchBContest = await teacherB(`/api/admin/contests/${contestAId}`);
    assert.equal(tchBContest.status, 200, 'Co-teacher of Class A must be able to manage Class A contest');

    // 3. Teacher B dashboard supports both combined (all classes) and per-class (?classId=...) analytics
    const dashAll = await teacherB('/api/admin/dashboard?range=7d');
    assert.equal(dashAll.status, 200);
    assert.equal(dashAll.data.classId, 'all');

    const dashClassA = await teacherB(`/api/admin/dashboard?range=7d&classId=${classAId}`);
    assert.equal(dashClassA.status, 200);
    assert.equal(dashClassA.data.classId, classAId);
    assert.equal(dashClassA.data.kpis.users, 1, 'Class A has 1 approved student (sv_a)');

    const dashClassB = await teacherB(`/api/admin/dashboard?range=7d&classId=${classBId}`);
    assert.equal(dashClassB.status, 200);
    assert.equal(dashClassB.data.classId, classBId);
    assert.equal(dashClassB.data.kpis.users, 0, 'Class B has 0 approved students (only 1 pending)');
    assert.equal(dashClassB.data.pendingRequests, 1, 'Class B has 1 pending request');

    // 4. Role Portal Boundaries: Admin privacy on TCH_A1, Class Contests endpoint, TA zero-trust timed/contest block
    assert.equal(
      (await teacherA('/api/admin/problems/TCH_A1/tests/new', { method: 'POST', body: { input: '9\n', output: '9\n' } })).status,
      200,
    );
    assert.equal(
      (await teacherA('/api/admin/problems/TCH_A1', {
        method: 'PUT',
        body: { title: 'Still Owned By Teacher A', status: 'pub', visibility: 'public', solution: 'int main(){return 9;}' },
      })).status,
      200,
    );

    // Admin system scope hides TCH_A1, audit metadata hides teacher private solution/tests
    const sysProbs = await admin('/api/admin/problems?scope=system');
    assert.equal(sysProbs.status, 200);
    assert.equal(sysProbs.data.some((p) => p.id === 'TCH_A1'), false, 'System catalog scope must hide teacher custom problem');
    const admInspectTch = await admin('/api/admin/problems/TCH_A1');
    assert.equal(admInspectTch.status, 200);
    assert.equal(admInspectTch.data.solution, '', 'Admin must not see teacher reference solution');
    assert.equal((await admin('/api/admin/problems/TCH_A1/tests/1')).status, 403, 'Admin must not read teacher hidden test content');

    // Admin cannot export private student code ZIP dossier, while gradebook CSV remains readable
    assert.equal((await admin.raw(`/api/classes/${classAId}/export-dossier`)).status, 403, 'Admin must not download class code dossier ZIP');
    assert.equal((await admin.raw(`/api/classes/${classAId}/export-gradebook`)).status, 200, 'Admin can read class gradebook CSV');

    // GET /api/classes/:id/contests works for Owner/Co/Admin, 403 for TA
    const clsAContests = await teacherA(`/api/classes/${classAId}/contests`);
    assert.equal(clsAContests.status, 200);
    assert.equal(clsAContests.data.some((c) => c.id === contestAId), true);
    assert.equal((await teacherB(`/api/classes/${classAId}/contests`)).status, 200);
    assert.equal((await admin(`/api/classes/${classAId}/contests`)).status, 200);
    assert.equal((await studentTa(`/api/classes/${classAId}/contests`)).status, 403, 'TA must get 403 on class contests');

    // Class-scoped course sharing for Co-Teacher
    const privCourse = await teacherA('/api/admin/courses', { method: 'POST', body: { name: 'Khoa Rieng A', visibility: 'public' } });
    assert.equal(privCourse.status, 200);
    const sharedCourse = await teacherA('/api/admin/courses', { method: 'POST', body: { name: 'Khoa Lop A', visibility: 'public', classIds: [classAId] } });
    assert.equal(sharedCourse.status, 200);
    const tchBCourses = await teacherB('/api/admin/courses');
    assert.equal(tchBCourses.data.some((c) => c.name === 'Khoa Lop A'), true, 'Co-teacher sees course attached to shared Class A');
    assert.equal(tchBCourses.data.some((c) => c.name === 'Khoa Rieng A'), false, 'Co-teacher must NOT see unrelated private course of Teacher A');

    // TA receives notification from TA assignment and is blocked from contest submissions in class
    const taNotifs = await studentTa('/api/notifications');
    assert.equal(taNotifs.status, 200);
    assert.equal(taNotifs.data.items.some((n) => n.type === 'class_ta_assign'), true, 'TA must receive class assignment notification');

    const db2 = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    let contestSubId = 0;
    try {
      const svAId = (await admin('/api/admin/users')).data.find((u) => u.username === 'sv_a').id;
      const ins = db2.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at, contest_id)
         VALUES (?, 'ADM_PUB', 'int main(){return 0;}', 'AC', 5, 1024, 1, 1, 'c', ?, ?)`,
      ).run(svAId, Date.now(), contestAId);
      contestSubId = Number(ins.lastInsertRowid);
    } finally {
      db2.close();
    }
    const taSubs = await studentTa(`/api/classes/${classAId}/submissions`);
    assert.equal(taSubs.status, 200);
    assert.equal(taSubs.data.some((s) => s.id === contestSubId), false, 'TA must not see contest submission in class submissions list');
    assert.equal((await studentTa(`/api/classes/${classAId}/submissions/${contestSubId}`)).status, 403, 'TA must get 403 reading contest submission detail');

    // Admin users endpoint exposes classCount and courseCount metadata for teachers
    const usersMeta = (await admin('/api/admin/users')).data;
    const tchAMeta = usersMeta.find((u) => u.username === 'tch_a');
    assert.ok(tchAMeta);
    assert.equal(Number(tchAMeta.classCount) >= 1, true);
    assert.equal(Number(tchAMeta.courseCount) >= 2, true);
  });
});
