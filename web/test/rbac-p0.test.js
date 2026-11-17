import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5200 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const JUDGE_BIN = path.resolve(WEB, '..', 'build', process.platform === 'win32' ? 'judge-cli.exe' : 'judge-cli');
const JUDGE_URL = fs.existsSync(JUDGE_BIN) ? '' : 'http://127.0.0.1:1';

let server;
let dataDir;

function client() {
  let cookie = '';
  return async (url, { method = 'GET', body } = {}) => {
    const res = await fetch(BASE + url, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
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

    // Batch set_add against admin's set or against repo problem must fail 403
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId: 'ch01', ids: ['TCH_A1'] } })).status, 403);
    assert.equal((await teacherA('/api/admin/problems/batch', { method: 'POST', body: { action: 'set_add', setId: teacherASetId, ids: ['P01'] } })).status, 403);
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
