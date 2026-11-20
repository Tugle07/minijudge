import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5800 + Math.floor(Math.random() * 500);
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
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-friends-'));
  fs.cpSync(path.join(WEB, 'test', 'fixtures', 'problems'), path.join(dataDir, 'problems'), { recursive: true });
  server = spawn(process.execPath, [path.join(WEB, 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DATA_DIR: dataDir,
      PROBLEMS_DIR: path.join(dataDir, 'problems'),
      REGISTER_CODE: 'LOP-FRIENDS',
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

describe('Friends & Notifications API', () => {
  const userA = client();
  const userB = client();
  const userC = client();
  const anon = client();

  const ids = {};
  let abFriendshipId = 0;
  let bReqNotifId = 0;

  test('setup users A, B, C with full names and verify auth guards', async () => {
    assert.equal((await anon('/api/users/search?q=sv')).status, 401);
    assert.equal((await anon('/api/friends')).status, 401);
    assert.equal((await anon('/api/notifications')).status, 401);

    const regA = await userA('/api/register', { method: 'POST', body: { username: 'sv_alpha', password: 'pw-user-123', code: 'LOP-FRIENDS' } });
    assert.equal(regA.status, 201);
    assert.equal(regA.data.unreadNotifications, 0);

    const regB = await userB('/api/register', { method: 'POST', body: { username: 'sv_beta', password: 'pw-user-123', code: 'LOP-FRIENDS' } });
    assert.equal(regB.status, 201);

    const regC = await userC('/api/register', { method: 'POST', body: { username: 'sv_gamma', password: 'pw-user-123', code: 'LOP-FRIENDS' } });
    assert.equal(regC.status, 201);

    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      db.prepare('UPDATE users SET full_name = ? WHERE username = ?').run('Trần Văn Alpha', 'sv_alpha');
      db.prepare('UPDATE users SET full_name = ? WHERE username = ?').run('Nguyễn Minh Beta', 'sv_beta');
      db.prepare('UPDATE users SET full_name = ? WHERE username = ?').run('Lê Hoàng Gamma', 'sv_gamma');
      for (const row of db.prepare('SELECT id, username FROM users').all()) {
        ids[row.username] = row.id;
      }
    } finally {
      db.close();
    }

    assert.ok(ids.sv_alpha > 0 && ids.sv_beta > 0 && ids.sv_gamma > 0);
  });

  test('1. User A searches by fullName substring AND by username/ID; excludes self and secrets', async () => {
    // Search by Vietnamese fullName substring (case-insensitive)
    const byName = await userA('/api/users/search?q=' + encodeURIComponent('minh beta'));
    assert.equal(byName.status, 200);
    assert.equal(byName.data.users.length, 1);
    const b = byName.data.users[0];
    assert.equal(b.id, ids.sv_beta);
    assert.equal(b.username, 'sv_beta');
    assert.equal(b.fullName, 'Nguyễn Minh Beta');
    assert.equal(b.role, 'student');
    assert.equal(b.taClasses, 0);
    assert.equal(b.solved, 0);
    assert.equal(b.friendStatus, 'none');
    assert.equal(b.friendshipId, null);
    // Must never expose sensitive fields
    for (const secretKey of ['pass_hash', 'passHash', 'salt', 'password', 'email', 'token_hash']) {
      assert.equal(Object.hasOwn(b, secretKey), false, `Must not expose ${secretKey}`);
    }

    // Search by username substring should exclude self (sv_alpha)
    const byUsername = await userA('/api/users/search?q=sv_');
    assert.equal(byUsername.status, 200);
    const foundUsernames = byUsername.data.users.map((u) => u.username);
    assert.equal(foundUsernames.includes('sv_alpha'), false, 'Self must be excluded from search');
    assert.equal(foundUsernames.includes('sv_beta'), true);
    assert.equal(foundUsernames.includes('sv_gamma'), true);

    // Search by numeric ID
    const byId = await userA(`/api/users/search?q=${ids.sv_beta}`);
    assert.equal(byId.status, 200);
    assert.equal(byId.data.users.some((u) => u.id === ids.sv_beta && u.username === 'sv_beta'), true);

    // Searching own ID must still exclude self
    const bySelfId = await userA(`/api/users/search?q=${ids.sv_alpha}`);
    assert.equal(bySelfId.status, 200);
    assert.equal(bySelfId.data.users.some((u) => u.id === ids.sv_alpha), false);
  });

  test('2. Self-friend request -> 400; A sends request to B -> 201 pending; duplicate A->B -> 409', async () => {
    const selfReq = await userA('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_alpha } });
    assert.equal(selfReq.status, 400);

    const selfByName = await userA('/api/friends/request', { method: 'POST', body: { username: 'sv_alpha' } });
    assert.equal(selfByName.status, 400);

    const reqAB = await userA('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_beta } });
    assert.equal(reqAB.status, 201);
    assert.equal(reqAB.data.status, 'pending');
    assert.ok(reqAB.data.friendshipId > 0);
    abFriendshipId = reqAB.data.friendshipId;

    // Duplicate A->B
    const dupAB = await userA('/api/friends/request', { method: 'POST', body: { username: 'sv_beta' } });
    assert.equal(dupAB.status, 409);

    // Search status reflects pending_sent for A and pending_received for B
    const aView = await userA(`/api/users/search?q=${ids.sv_beta}`);
    const aFoundB = aView.data.users.find((u) => u.id === ids.sv_beta);
    assert.equal(aFoundB.friendStatus, 'pending_sent');
    assert.equal(aFoundB.friendshipId, abFriendshipId);

    const bView = await userB(`/api/users/search?q=${ids.sv_alpha}`);
    const bFoundA = bView.data.users.find((u) => u.id === ids.sv_alpha);
    assert.equal(bFoundA.friendStatus, 'pending_received');
    assert.equal(bFoundA.friendshipId, abFriendshipId);
  });

  test('3. B checks GET /api/notifications, GET /api/me, and fresh POST /api/login for unreadNotifications === 1', async () => {
    const notifRes = await userB('/api/notifications');
    assert.equal(notifRes.status, 200);
    assert.equal(notifRes.data.unreadCount, 1);
    assert.equal(notifRes.data.items.length, 1);

    const item = notifRes.data.items[0];
    bReqNotifId = item.id;
    assert.equal(item.type, 'friend_request');
    assert.equal(item.actorId, ids.sv_alpha);
    assert.equal(item.actorUsername, 'sv_alpha');
    assert.equal(item.actorName, 'Trần Văn Alpha');
    assert.equal(item.refId, String(abFriendshipId));
    assert.equal(item.readAt, null);
    assert.ok(item.title.length > 0);
    assert.ok(item.createdAt > 0);

    const meB = await userB('/api/me');
    assert.equal(meB.status, 200);
    assert.equal(meB.data.user.unreadNotifications, 1);

    const freshLoginB = await client()('/api/login', { method: 'POST', body: { username: 'sv_beta', password: 'pw-user-123' } });
    assert.equal(freshLoginB.status, 200);
    assert.equal(freshLoginB.data.unreadNotifications, 1);
  });

  test('4. Non-recipient C (and requester A) calling POST /api/friends/:id/accept or /reject receives 403', async () => {
    const cAccept = await userC(`/api/friends/${abFriendshipId}/accept`, { method: 'POST' });
    assert.ok(cAccept.status === 403 || cAccept.status === 404, `Expected 403 or 404, got ${cAccept.status}`);
    assert.equal(cAccept.status, 403);

    const aAccept = await userA(`/api/friends/${abFriendshipId}/accept`, { method: 'POST' });
    assert.equal(aAccept.status, 403);

    const cReject = await userC(`/api/friends/${abFriendshipId}/reject`, { method: 'POST' });
    assert.equal(cReject.status, 403);
  });

  test('5. B accepts -> status accepted; A receives friend_accepted notification; A & B appear in GET /api/friends', async () => {
    const acc = await userB(`/api/friends/${abFriendshipId}/accept`, { method: 'POST' });
    assert.equal(acc.status, 200);
    assert.equal(acc.data.status, 'accepted');
    assert.equal(acc.data.friendshipId, abFriendshipId);

    // B's friend_request notification should be marked read on accept
    const bNotifs = await userB('/api/notifications');
    assert.equal(bNotifs.status, 200);
    assert.equal(bNotifs.data.unreadCount, 0);
    assert.ok(bNotifs.data.items[0].readAt > 0);

    // A receives friend_accepted notification
    const aNotifs = await userA('/api/notifications');
    assert.equal(aNotifs.status, 200);
    assert.equal(aNotifs.data.unreadCount, 1);
    assert.equal(aNotifs.data.items.length, 1);
    assert.equal(aNotifs.data.items[0].type, 'friend_accepted');
    assert.equal(aNotifs.data.items[0].actorId, ids.sv_beta);
    assert.equal(aNotifs.data.items[0].actorUsername, 'sv_beta');
    assert.equal(aNotifs.data.items[0].actorName, 'Nguyễn Minh Beta');
    assert.equal(aNotifs.data.items[0].refId, String(abFriendshipId));

    // A & B appear in each other's GET /api/friends
    const aFriends = await userA('/api/friends');
    assert.equal(aFriends.status, 200);
    assert.equal(aFriends.data.friends.length, 1);
    assert.equal(aFriends.data.incoming.length, 0);
    assert.equal(aFriends.data.outgoing.length, 0);
    assert.equal(aFriends.data.friends[0].id, ids.sv_beta);
    assert.equal(aFriends.data.friends[0].username, 'sv_beta');
    assert.equal(aFriends.data.friends[0].fullName, 'Nguyễn Minh Beta');
    assert.equal(aFriends.data.friends[0].friendshipId, abFriendshipId);

    const bFriends = await userB('/api/friends');
    assert.equal(bFriends.status, 200);
    assert.equal(bFriends.data.friends.length, 1);
    assert.equal(bFriends.data.incoming.length, 0);
    assert.equal(bFriends.data.outgoing.length, 0);
    assert.equal(bFriends.data.friends[0].id, ids.sv_alpha);
    assert.equal(bFriends.data.friends[0].username, 'sv_alpha');
  });

  test('6. Post-accept unfriend DELETE /api/friends/:bId removes both sides cleanly', async () => {
    const del = await userA(`/api/friends/${ids.sv_beta}`, { method: 'DELETE' });
    assert.equal(del.status, 200);

    const aFriends = await userA('/api/friends');
    assert.equal(aFriends.data.friends.length, 0);

    const bFriends = await userB('/api/friends');
    assert.equal(bFriends.data.friends.length, 0);

    // Deleting again returns 404
    const delAgain = await userA(`/api/friends/${ids.sv_beta}`, { method: 'DELETE' });
    assert.equal(delAgain.status, 404);
  });

  test('7. Mark read (POST /api/notifications/:id/read and POST /api/notifications/read) sets unreadCount === 0', async () => {
    // Also test reject + mutual auto-accept notifications so A has multiple unread notifications
    const reqCA = await userC('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_alpha } });
    assert.equal(reqCA.status, 201);
    const reqBC = await userB('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_gamma } });
    assert.equal(reqBC.status, 201);

    // C rejects B's request
    const rejBC = await userC(`/api/friends/${reqBC.data.friendshipId}/reject`, { method: 'POST' });
    assert.equal(rejBC.status, 200);
    assert.equal((await userC('/api/notifications')).data.unreadCount, 0);

    // A currently has 2 unread notifications (friend_accepted from B + friend_request from C)
    const aBefore = await userA('/api/notifications');
    assert.equal(aBefore.status, 200);
    assert.equal(aBefore.data.unreadCount, 2);
    const firstId = aBefore.data.items[0].id;

    // Mark single notification read
    const readOne = await userA(`/api/notifications/${firstId}/read`, { method: 'POST' });
    assert.equal(readOne.status, 200);
    assert.equal(readOne.data.unreadCount, 1);

    // C cannot mark A's notification read
    const cReadA = await userC(`/api/notifications/${firstId}/read`, { method: 'POST' });
    assert.equal(cReadA.status, 403);

    // Mark all read
    const readAll = await userA('/api/notifications/read', { method: 'POST' });
    assert.equal(readAll.status, 200);
    assert.equal(readAll.data.unreadCount, 0);

    const aAfter = await userA('/api/notifications');
    assert.equal(aAfter.status, 200);
    assert.equal(aAfter.data.unreadCount, 0);
    assert.ok(aAfter.data.items.every((it) => it.readAt !== null));
    assert.equal((await userA('/api/me')).data.user.unreadNotifications, 0);

    // Mutual pending auto-accept: C->A is pending, now A sends request to C -> auto-accepts
    const autoAccept = await userA('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_gamma } });
    assert.equal(autoAccept.status, 200);
    assert.equal(autoAccept.data.status, 'accepted');
    assert.equal(autoAccept.data.friendshipId, reqCA.data.friendshipId);

    const cNotifs = await userC('/api/notifications');
    assert.equal(cNotifs.data.unreadCount, 1);
    assert.equal(cNotifs.data.items[0].type, 'friend_accepted');
    assert.equal(cNotifs.data.items[0].actorId, ids.sv_alpha);
  });

  test('8. Outgoing request cancel via DELETE and solved/activeDays counts on friends & search', async () => {
    // Seed 1 AC practice submission for sv_gamma
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, 'P01', 'int main(){return 0;}', 'AC', 10, 1024, 1, 1, 'c', ?)`,
      ).run(ids.sv_gamma, Date.now());
    } finally {
      db.close();
    }

    // A's GET /api/friends shows sv_gamma with solved=1, activeDays=1
    const aFriends = await userA('/api/friends');
    assert.equal(aFriends.status, 200);
    const gammaFriend = aFriends.data.friends.find((f) => f.id === ids.sv_gamma);
    assert.ok(gammaFriend);
    assert.equal(gammaFriend.solved, 1);
    assert.equal(gammaFriend.activeDays, 1);

    // Search reflects solved=1
    const searchGamma = await userB(`/api/users/search?q=${ids.sv_gamma}`);
    assert.equal(searchGamma.data.users.find((u) => u.id === ids.sv_gamma).solved, 1);

    // B sends request to A -> B cancels outgoing via DELETE /api/friends/:aId
    await userB('/api/notifications/read', { method: 'POST' });
    const reqBA = await userB('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_alpha } });
    assert.equal(reqBA.status, 201);
    assert.equal((await userA('/api/notifications')).data.unreadCount, 1);

    const bFriendsBefore = await userB('/api/friends');
    assert.equal(bFriendsBefore.data.outgoing.length, 1);

    const cancelRes = await userB(`/api/friends/${ids.sv_alpha}`, { method: 'DELETE' });
    assert.equal(cancelRes.status, 200);

    const bFriendsAfter = await userB('/api/friends');
    assert.equal(bFriendsAfter.data.outgoing.length, 0);
    assert.equal((await userA('/api/notifications')).data.unreadCount, 0);
  });

  test('9. GET /api/problems annotates friendSolved and friendSolvedCount for accepted friends practice AC only', async () => {
    // Unfriend sv_gamma so sv_alpha starts with zero accepted friends (even though sv_gamma solved P01)
    assert.equal((await userA(`/api/friends/${ids.sv_gamma}`, { method: 'DELETE' })).status, 200);

    // Publish course_meta community access so fixture sets (ch01->P01, ch07->P02, ch08->P03/P13) are visible to students
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    try {
      const courseMeta = JSON.stringify({
        'Kỹ Thuật Lập Trình - [ C ]': { isCommunity: true, visibility: 'public' },
      });
      db.prepare("INSERT INTO settings (key, value) VALUES ('course_meta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(courseMeta);

      // Seed sv_beta: AC practice on P01, AC inside a contest on P02, and WA practice on P03
      const now = Date.now();
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, 'P01', 'int main(){return 0;}', 'AC', 10, 1024, 1, 1, 'c', ?)`,
      ).run(ids.sv_beta, now);
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, contest_id, created_at)
         VALUES (?, 'P02', 'int main(){return 0;}', 'AC', 10, 1024, 1, 1, 'c', 999, ?)`,
      ).run(ids.sv_beta, now);
      db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, 'P03', 'int main(){return 0;}', 'WA', 10, 1024, 0, 1, 'c', ?)`,
      ).run(ids.sv_beta, now);
    } finally {
      db.close();
    }

    // Before becoming friends, sv_alpha sees friendSolved === false on P01
    const beforeFriends = await userA('/api/problems');
    assert.equal(beforeFriends.status, 200);
    const p01Before = beforeFriends.data.problems.find((p) => p.id === 'P01');
    assert.ok(p01Before, 'P01 must be accessible in GET /api/problems');
    assert.strictEqual(p01Before.friendSolved, false);
    assert.strictEqual(p01Before.friendSolvedCount, 0);

    // Pending friend request must NOT count as accepted friend
    const reqBA = await userB('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_alpha } });
    assert.equal(reqBA.status, 201);
    const pendingView = await userA('/api/problems');
    const p01Pending = pendingView.data.problems.find((p) => p.id === 'P01');
    assert.strictEqual(p01Pending.friendSolved, false);
    assert.strictEqual(p01Pending.friendSolvedCount, 0);

    // Accept B -> A now sees P01 friendSolved === true and friendSolvedCount >= 1
    assert.equal((await userA(`/api/friends/${reqBA.data.friendshipId}/accept`, { method: 'POST' })).status, 200);
    const afterAccept = await userA('/api/problems');
    assert.equal(afterAccept.status, 200);
    const p01After = afterAccept.data.problems.find((p) => p.id === 'P01');
    assert.strictEqual(p01After.friendSolved, true);
    assert.ok(p01After.friendSolvedCount >= 1);
    assert.strictEqual(p01After.friendSolvedCount, 1);

    // Contest AC (P02) and non-AC practice (P03) must NOT mark friendSolved
    const p02After = afterAccept.data.problems.find((p) => p.id === 'P02');
    const p03After = afterAccept.data.problems.find((p) => p.id === 'P03');
    assert.strictEqual(p02After.friendSolved, false);
    assert.strictEqual(p02After.friendSolvedCount, 0);
    assert.strictEqual(p03After.friendSolved, false);
    assert.strictEqual(p03After.friendSolvedCount, 0);

    // Preserve existing fields on returned problem objects
    for (const key of ['id', 'title', 'difficulty', 'tags', 'courses', 'setTitles', 'setId', 'solved', 'acRate', 'my', 'isLibrary']) {
      assert.equal(Object.hasOwn(p01After, key), true, `Missing existing field ${key}`);
    }

    // Re-adding sv_gamma (who also solved P01 AC in test 8) bumps friendSolvedCount to 2
    const reqAC = await userA('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_gamma } });
    assert.equal(reqAC.status, 201);
    assert.equal((await userC(`/api/friends/${reqAC.data.friendshipId}/accept`, { method: 'POST' })).status, 200);
    const twoFriends = await userA('/api/problems');
    const p01Two = twoFriends.data.problems.find((p) => p.id === 'P01');
    assert.strictEqual(p01Two.friendSolved, true);
    assert.strictEqual(p01Two.friendSolvedCount, 2);
  });

  test('10. PATCH /api/me/profile validates fullName (2..60 chars, 400 on invalid, 200 on valid) and persists on /api/me', async () => {
    const unauth = await anon('/api/me/profile', { method: 'PATCH', body: { fullName: 'Hợp Lệ' } });
    assert.equal(unauth.status, 401);

    for (const bad of ['', '   ', 'A', 'X'.repeat(61), 123, null]) {
      const r = await userA('/api/me/profile', { method: 'PATCH', body: { fullName: bad } });
      assert.equal(r.status, 400, `Expected 400 for fullName=${JSON.stringify(bad)}`);
      assert.ok(r.data.fields?.fullName || r.data.error);
    }

    const minValid = await userA('/api/me/profile', { method: 'PATCH', body: { fullName: 'An' } });
    assert.equal(minValid.status, 200);
    assert.equal(minValid.data.fullName, 'An');

    const maxValid = await userA('/api/me/profile', { method: 'PATCH', body: { fullName: 'B'.repeat(60) } });
    assert.equal(maxValid.status, 200);
    assert.equal(maxValid.data.fullName, 'B'.repeat(60));

    const normValid = await userA('/api/me/profile', { method: 'PATCH', body: { fullName: '  Trần   Văn   Alpha Mới  ' } });
    assert.equal(normValid.status, 200);
    assert.equal(normValid.data.fullName, 'Trần Văn Alpha Mới');

    const me = await userA('/api/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.user.fullName, 'Trần Văn Alpha Mới');

    const prof = await userA('/api/me/profile');
    assert.equal(prof.status, 200);
    assert.equal(prof.data.fullName, 'Trần Văn Alpha Mới');
  });

  test('11. GET /api/me/profile retains 182-day activity + returns byLang/friendsCount/taClasses; /api/users/:username/profile returns friendStatus & friendshipId', async () => {
    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    const now = Date.now();
    try {
      const ins = db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, created_at)
         VALUES (?, ?, 'int main(){return 0;}', ?, 12, 1024, ?, 1, ?, ?)`,
      );
      ins.run(ids.sv_alpha, 'P01', 'AC', 1, 'c', now - 40_000);
      ins.run(ids.sv_alpha, 'P02', 'AC', 1, 'cpp', now - 30_000);
      ins.run(ids.sv_alpha, 'P03', 'WA', 0, 'python', now - 20_000);
    } finally {
      db.close();
    }

    const meProf = await userA('/api/me/profile');
    assert.equal(meProf.status, 200);
    assert.equal(meProf.data.activity.length, 182);
    assert.equal(meProf.data.activeDays, 1);
    assert.ok(meProf.data.bestDay.count >= 3);
    assert.equal(typeof meProf.data.byLang, 'object');
    assert.equal(meProf.data.byLang.c, 1);
    assert.equal(meProf.data.byLang.cpp, 1);
    assert.equal(meProf.data.byLang.py, 1);
    assert.equal(meProf.data.friendsCount, 2);
    assert.equal(meProf.data.taClasses, 0);

    // sv_beta and sv_gamma are NOT friends yet -> friendStatus === 'none'
    const noneView = await userB('/api/users/sv_gamma/profile');
    assert.equal(noneView.status, 200);
    assert.equal(noneView.data.friendStatus, 'none');
    assert.equal(noneView.data.friendshipId, null);
    assert.equal(noneView.data.activity.length, 182);
    assert.equal(typeof noneView.data.byLang, 'object');
    assert.equal(noneView.data.byLang.c, 1);
    assert.equal(noneView.data.friendsCount, 1);

    // sv_beta sends request to sv_gamma -> pending_sent for beta, pending_received for gamma
    const reqBC = await userB('/api/friends/request', { method: 'POST', body: { targetUserId: ids.sv_gamma } });
    assert.equal(reqBC.status, 201);
    const fid = reqBC.data.friendshipId;

    const sentView = await userB('/api/users/sv_gamma/profile');
    assert.equal(sentView.data.friendStatus, 'pending_sent');
    assert.equal(sentView.data.friendshipId, fid);

    const recvView = await userC('/api/users/sv_beta/profile');
    assert.equal(recvView.data.friendStatus, 'pending_received');
    assert.equal(recvView.data.friendshipId, fid);

    // sv_gamma accepts -> accepted for both
    assert.equal((await userC(`/api/friends/${fid}/accept`, { method: 'POST' })).status, 200);
    const accView = await userB('/api/users/sv_gamma/profile');
    assert.equal(accView.data.friendStatus, 'accepted');
    assert.equal(accView.data.friendshipId, fid);
  });

  test('12. GET /api/me/submissions supports pagination + verdict/lang/q filters scoped to req.user, while GET /api/submissions remains Array', async () => {
    assert.equal((await anon('/api/me/submissions')).status, 401);

    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    const now = Date.now();
    try {
      const ins = db.prepare(
        `INSERT INTO submissions (user_id, problem_id, source, verdict, time_ms, memory_kb, tests_passed, test_count, lang, contest_id, created_at)
         VALUES (?, ?, ?, ?, 15, 1024, ?, 1, ?, ?, ?)`,
      );
      for (let i = 0; i < 10; i++) {
        ins.run(ids.sv_alpha, 'P01', 'int main(){return 0;}', 'AC', 1, 'c', null, now + i * 100);
      }
      ins.run(ids.sv_alpha, 'P02', 'print(1)', 'CE', 0, 'py', null, now + 2000);
      // Contest submission should not mix into practice /api/me/submissions
      ins.run(ids.sv_alpha, 'P01', 'int main(){return 0;}', 'AC', 1, 'c', 999, now + 3000);
    } finally {
      db.close();
    }

    // Total practice submissions for sv_alpha: 3 from test 11 + 11 here = 14
    const page1 = await userA('/api/me/submissions?page=1&limit=10');
    assert.equal(page1.status, 200);
    assert.equal(page1.data.total, 14);
    assert.equal(page1.data.page, 1);
    assert.equal(page1.data.pages, 2);
    assert.equal(page1.data.rows.length, 10);
    assert.equal(Object.hasOwn(page1.data.rows[0], 'source'), false, 'List endpoint must not leak source');

    const page2 = await userA('/api/me/submissions?page=2&limit=10');
    assert.equal(page2.status, 200);
    assert.equal(page2.data.page, 2);
    assert.equal(page2.data.rows.length, 4);

    const onlyAc = await userA('/api/me/submissions?page=1&limit=10&verdict=AC');
    assert.equal(onlyAc.status, 200);
    assert.equal(onlyAc.data.total, 12);
    assert.equal(onlyAc.data.pages, 2);
    assert.equal(onlyAc.data.rows.length, 10);
    assert.ok(onlyAc.data.rows.every((r) => r.verdict === 'AC'));

    const onlyPy = await userA('/api/me/submissions?lang=py');
    assert.equal(onlyPy.status, 200);
    assert.equal(onlyPy.data.total, 2);
    assert.ok(onlyPy.data.rows.every((r) => r.lang === 'py'));

    const byTitle = await userA('/api/me/submissions?q=' + encodeURIComponent('Đoạn con'));
    assert.equal(byTitle.status, 200);
    assert.equal(byTitle.data.total, 2);
    assert.ok(byTitle.data.rows.every((r) => r.problemId === 'P02'));

    // Strictly scoped to req.user (sv_beta sees only sv_beta's 2 practice submissions, never sv_alpha's)
    const betaSubs = await userB('/api/me/submissions');
    assert.equal(betaSubs.status, 200);
    assert.equal(betaSubs.data.total, 2);
    assert.ok(betaSubs.data.rows.every((r) => r.problemId === 'P01' || r.problemId === 'P03'));

    // Non-authorized user cannot view sv_alpha's submissions via /api/users/:username/submissions
    const forbidOther = await userC('/api/users/sv_alpha/submissions');
    assert.equal(forbidOther.status, 403);

    // Backwards compatibility: GET /api/submissions continues returning an Array
    const legacyArr = await userA('/api/submissions');
    assert.equal(legacyArr.status, 200);
    assert.equal(Array.isArray(legacyArr.data), true);
  });

  test('13. GET /api/home returns resume: { lastAttempt, upcomingDeadlines } (latest unsolved attempt + <=2 enrolled assignments due within 48h)', async () => {
    const beforeHome = await userB('/api/home');
    assert.equal(beforeHome.status, 200);
    assert.ok(beforeHome.data.resume && typeof beforeHome.data.resume === 'object', 'GET /api/home must return resume object');
    assert.equal(beforeHome.data.resume.lastAttempt, null);
    assert.deepEqual(beforeHome.data.resume.upcomingDeadlines, []);

    // sv_beta opens P03 (unsolved) -> records problem_attempts row
    const probView = await userB('/api/problems/P03');
    assert.equal(probView.status, 200);

    const db = new DatabaseSync(path.join(dataDir, 'minijudge.db'));
    const now = Date.now();
    try {
      // Seed an already-AC problem_attempts row for P01 with newer started_at (must be ignored because ac_at is set)
      db.prepare(
        `INSERT INTO problem_attempts (user_id, problem_id, started_at, ac_at, duration_ms)
         VALUES (?, 'P01', ?, ?, 60000)
         ON CONFLICT(user_id, problem_id) DO UPDATE SET started_at = excluded.started_at, ac_at = excluded.ac_at`,
      ).run(ids.sv_beta, now + 5000, now + 6000);

      // Create enrolled Class 1 (approved) and non-enrolled Class 2 (pending)
      const c1 = db.prepare(
        "INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, created_at) VALUES ('Lớp KTLT 01', ?, 'KTLT01', 'HK1', 'C', ?)",
      ).run(ids.sv_alpha, now);
      const c1Id = Number(c1.lastInsertRowid);

      const c2 = db.prepare(
        "INSERT INTO classrooms (name, teacher_id, class_code, semester, subject, created_at) VALUES ('Lớp Chờ Duyệt', ?, 'WAIT02', 'HK1', 'C', ?)",
      ).run(ids.sv_alpha, now);
      const c2Id = Number(c2.lastInsertRowid);

      db.prepare("INSERT INTO classroom_students (classroom_id, user_id, joined_at, status) VALUES (?, ?, ?, 'approved')").run(c1Id, ids.sv_beta, now);
      db.prepare("INSERT INTO classroom_students (classroom_id, user_id, joined_at, status) VALUES (?, ?, ?, 'pending')").run(c2Id, ids.sv_beta, now);

      const insAssign = db.prepare(
        `INSERT INTO classroom_assignments (classroom_id, title, problem_set_id, deadline, is_timed, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
      );
      insAssign.run(c1Id, 'Bài tuần 3 (30h)', 'ch08', now + 30 * 3600_000, now);
      insAssign.run(c1Id, 'Bài tuần 1 (6h)', 'ch01', now + 6 * 3600_000, now);
      insAssign.run(c1Id, 'Bài tuần 2 (24h)', 'ch07', now + 24 * 3600_000, now);
      insAssign.run(c1Id, 'Bài tuần 4 (72h - ngoài 48h)', 'ch01', now + 72 * 3600_000, now);
      insAssign.run(c1Id, 'Bài cũ (đã quá hạn)', 'ch01', now - 3600_000, now);
      insAssign.run(c2Id, 'Bài lớp chưa duyệt (2h)', 'ch01', now + 2 * 3600_000, now);
    } finally {
      db.close();
    }

    const afterHome = await userB('/api/home');
    assert.equal(afterHome.status, 200);
    assert.ok(afterHome.data.resume, 'resume object must exist');
    assert.ok(afterHome.data.resume.lastAttempt, 'lastAttempt must return latest unsolved problem_attempts row');
    assert.equal(afterHome.data.resume.lastAttempt.problemId, 'P03');
    assert.ok(afterHome.data.resume.lastAttempt.title.length > 0);
    assert.ok(afterHome.data.resume.lastAttempt.startedAt > 0);

    const deadlines = afterHome.data.resume.upcomingDeadlines;
    assert.equal(Array.isArray(deadlines), true);
    assert.equal(deadlines.length, 2, 'upcomingDeadlines must cap at 2 items');
    assert.deepEqual(
      deadlines.map((d) => d.title),
      ['Bài tuần 1 (6h)', 'Bài tuần 2 (24h)'],
      'upcomingDeadlines must return earliest 2 approved enrolled assignments due within 48h',
    );
    assert.equal(deadlines[0].className, 'Lớp KTLT 01');
    assert.equal(deadlines[0].problemSetId, 'ch01');
    assert.equal(typeof deadlines[0].solvedCount, 'number');
    assert.equal(typeof deadlines[0].totalCount, 'number');
    assert.ok(deadlines[0].classroomId > 0);
  });
});

describe('Problemset Pure Filter Helpers & Static Checks', () => {
  test('parseProblemFilters & serializeProblemFilters work without DOM and round-trip cleanly', async () => {
    assert.equal(typeof globalThis.window, 'undefined');
    assert.equal(typeof globalThis.document, 'undefined');

    const { parseProblemFilters, serializeProblemFilters } = await import('../public/js/views/problems.js');
    assert.equal(typeof parseProblemFilters, 'function');
    assert.equal(typeof serializeProblemFilters, 'function');

    const sampleHash = '#/problems?scope=friends&tags=Mang,Chuoi&diff=2&sort=acRate:desc&hide=1&page=2';
    const parsed = parseProblemFilters(sampleHash);
    assert.equal(parsed.scope, 'friends');
    assert.deepEqual(parsed.tags, ['Mang', 'Chuoi']);
    assert.equal(parsed.difficulty, 'Trung bình');
    assert.deepEqual(parsed.sort, { key: 'acRate', dir: 'desc' });
    assert.equal(parsed.hideSolved, true);
    assert.equal(parsed.page, 2);
    assert.equal(parsed.pageSize, 30);
    assert.equal(parsed.query, '');
    assert.equal(parsed.course, '');
    assert.equal(parsed.status, '');
    assert.equal(parsed.topic, '');

    // Round-trip back through serializeProblemFilters -> parseProblemFilters
    const serialized = serializeProblemFilters(parsed);
    assert.ok(serialized.startsWith('#/problems?'));
    assert.deepEqual(parseProblemFilters(serialized), parsed);

    // Default state serializes cleanly to '#/problems' and parses back to defaults
    const defaults = parseProblemFilters('#/problems');
    assert.equal(defaults.scope, 'all');
    assert.equal(defaults.topic, '');
    assert.deepEqual(defaults.tags, []);
    assert.equal(defaults.difficulty, '');
    assert.deepEqual(defaults.sort, { key: 'id', dir: 'asc' });
    assert.equal(defaults.hideSolved, false);
    assert.equal(defaults.page, 1);
    assert.equal(defaults.pageSize, 30);
    assert.equal(serializeProblemFilters(defaults), '#/problems');

    // Invalid params sanitize safely; Vietnamese query/tags/course & pageSize round-trip
    const invalid = parseProblemFilters('#/problems?scope=bogus&sort=evil:up&page=-3&pageSize=999');
    assert.equal(invalid.scope, 'all');
    assert.equal(invalid.topic, '');
    assert.deepEqual(invalid.sort, { key: 'id', dir: 'asc' });
    assert.equal(invalid.page, 1);
    assert.equal(invalid.pageSize, 30);

    const richState = {
      scope: 'enrolled',
      query: 'tổng hai số',
      course: 'Kỹ Thuật Lập Trình - [ C ]',
      difficulty: 'Khó',
      status: 'tried',
      topic: 'mang-1d',
      tags: ['Mảng 1 chiều', 'Chuỗi'],
      hideSolved: true,
      sort: { key: 'solved', dir: 'desc' },
      page: 3,
      pageSize: 50,
    };
    assert.deepEqual(parseProblemFilters(serializeProblemFilters(richState)), richState);
  });

  test('filterAndSortProblems handles multi-tag intersection, 4 scopes, and % AC sorting', async () => {
    const { filterAndSortProblems } = await import('../public/js/views/problems.js');
    const sample = [
      { id: 'P01', title: 'Tổng', difficulty: 'Dễ', tags: ['Mang', 'CoBan'], courses: ['KTLT'], setTitles: ['Ch01'], setId: 'ch01', solved: 10, acRate: 50, my: 'ac', isLibrary: false, friendSolved: true, friendSolvedCount: 2 },
      { id: 'P02', title: 'Xâu', difficulty: 'Trung bình', tags: ['Mang', 'Chuoi'], courses: ['Thư viện đề'], setTitles: [], setId: null, solved: 30, acRate: 90, my: '', isLibrary: true, friendSolved: false, friendSolvedCount: 0 },
      { id: 'P03', title: 'Sắp xếp', difficulty: 'Khó', tags: ['Mang', 'Chuoi', 'Sort'], courses: ['KTLT', 'Thư viện đề'], setTitles: ['Ch02'], setId: 'ch02', solved: 5, acRate: 25, my: 'tried', isLibrary: true, friendSolved: true, friendSolvedCount: 1 },
    ];

    // Multi-tag intersection: ['Mang', 'Chuoi'] matches P02 & P03 (not P01)
    const multi = filterAndSortProblems(sample, { tags: ['Mang', 'Chuoi'], sort: { key: 'acRate', dir: 'desc' } });
    assert.deepEqual(multi.map((p) => p.id), ['P02', 'P03']);

    // Canonical topic filter: 'chuoi' matches P02 & P03 (which have tag 'Chuoi')
    const topicFiltered = filterAndSortProblems(sample, { topic: 'chuoi' });
    assert.deepEqual(topicFiltered.map((p) => p.id), ['P02', 'P03']);

    // Scope: enrolled -> P01, P03 (P02 has no set/course)
    assert.deepEqual(filterAndSortProblems(sample, { scope: 'enrolled' }).map((p) => p.id), ['P01', 'P03']);
    // Scope: library -> P02, P03
    assert.deepEqual(filterAndSortProblems(sample, { scope: 'library' }).map((p) => p.id), ['P02', 'P03']);
    // Scope: friends -> P01, P03
    assert.deepEqual(filterAndSortProblems(sample, { scope: 'friends' }).map((p) => p.id), ['P01', 'P03']);

    // Hide solved + status=tried
    assert.deepEqual(filterAndSortProblems(sample, { hideSolved: true }).map((p) => p.id), ['P02', 'P03']);
    assert.deepEqual(filterAndSortProblems(sample, { status: 'tried' }).map((p) => p.id), ['P03']);
    assert.deepEqual(filterAndSortProblems(sample, { status: 'idle' }).map((p) => p.id), ['P02']);
  });

  test('render resets stale filters on account switch (ownerUsername) and renders 0/0 without 352 fallback', async () => {
    const { render } = await import('../public/js/views/problems.js');
    const origWindow = globalThis.window;
    const origDoc = globalThis.document;
    const origLoc = globalThis.location;
    const origHist = globalThis.history;
    const origFetch = globalThis.fetch;

    const listeners = [];
    const replacedHashes = [];
    globalThis.window = {
      addEventListener: (ev, fn) => listeners.push({ ev, fn }),
      removeEventListener: (ev, fn) => {
        const idx = listeners.findIndex((x) => x.ev === ev && x.fn === fn);
        if (idx >= 0) listeners.splice(idx, 1);
      },
      scrollTo: () => {},
    };
    globalThis.document = { activeElement: null };
    globalThis.location = { hash: '#/problems?scope=friends&tags=Mang' };
    globalThis.history = {
      replaceState: (_s, _t, url) => {
        replacedHashes.push(url);
        globalThis.location.hash = url;
      },
    };
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ problems: [], totalCount: 0, classSize: 0 }),
    });

    const fakeRoot = {
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ top: 0 }),
    };

    try {
      // Mount as User A with scoped filter query (cleanup returns synchronously before fetch settles)
      const cleanupA = render({
        view: fakeRoot,
        user: { username: 'user_alpha' },
        query: new URLSearchParams('scope=friends&tags=Mang'),
      });
      assert.equal(typeof cleanupA, 'function');
      await new Promise((r) => setTimeout(r, 0));

      assert.ok(fakeRoot.innerHTML.includes('(0)'), 'Empty list must show (0) instead of hardcoded 352');
      assert.ok(fakeRoot.innerHTML.includes('0/0'), 'Empty list must show 0/0 stats');
      assert.equal(fakeRoot.innerHTML.includes('352'), false);
      assert.ok(fakeRoot.innerHTML.includes('Bạn bè đã giải'));
      assert.ok(fakeRoot.innerHTML.includes('Lớp &amp; Khóa học của tôi'));
      assert.ok(fakeRoot.innerHTML.includes('Thư viện đề 🏛️'));
      assert.ok(fakeRoot.innerHTML.includes('🎲 Gợi ý 1 bài'));
      assert.ok(fakeRoot.innerHTML.includes('Đang lọc:'));
      assert.ok(fakeRoot.innerHTML.includes('Xóa bộ lọc'));
      cleanupA();

      // Switch to User B with clean '#/problems' (empty query) -> stale User A filters MUST reset
      globalThis.location.hash = '#/problems';
      const cleanupB = render({
        view: fakeRoot,
        user: { username: 'user_beta' },
        query: new URLSearchParams(''),
      });
      await new Promise((r) => setTimeout(r, 0));

      assert.equal(globalThis.location.hash, '#/problems');
      assert.equal(fakeRoot.innerHTML.includes('Đang lọc:'), false, 'Account switch must clear active filters from previous user');
      cleanupB();
      assert.equal(listeners.length, 0, 'Cleanup must remove keydown listeners');
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDoc;
      globalThis.location = origLoc;
      globalThis.history = origHist;
      globalThis.fetch = origFetch;
    }
  });

  test('immediate cleanup before pending /api/problems resolves aborts stale render and removes keydown listener', async () => {
    const { render } = await import('../public/js/views/problems.js');
    const origWindow = globalThis.window;
    const origDoc = globalThis.document;
    const origLoc = globalThis.location;
    const origHist = globalThis.history;
    const origFetch = globalThis.fetch;

    const listeners = [];
    const replacedHashes = [];
    let resolveFetch;
    let rejectFetch;

    globalThis.window = {
      addEventListener: (ev, fn) => listeners.push({ ev, fn }),
      removeEventListener: (ev, fn) => {
        const idx = listeners.findIndex((x) => x.ev === ev && x.fn === fn);
        if (idx >= 0) listeners.splice(idx, 1);
      },
      scrollTo: () => {},
    };
    globalThis.document = { activeElement: null };
    globalThis.location = { hash: '#/problems' };
    globalThis.history = {
      replaceState: (_s, _t, url) => {
        replacedHashes.push(url);
      },
    };
    globalThis.fetch = () =>
      new Promise((resolve, reject) => {
        resolveFetch = resolve;
        rejectFetch = reject;
      });

    const fakeRoot = {
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ top: 0 }),
    };

    try {
      // Case 1: Late resolve after synchronous unmount must NOT overwrite navigated view
      const cleanup1 = render({ view: fakeRoot, user: { username: 'user_alpha' }, query: new URLSearchParams('') });
      assert.equal(typeof cleanup1, 'function', 'render() must return cleanup synchronously');
      assert.ok(fakeRoot.innerHTML.includes('probset-loading'));
      assert.equal(listeners.length, 1);

      // Navigate away mid-flight
      cleanup1();
      assert.equal(listeners.length, 0, 'Cleanup must immediately remove keydown listener');
      fakeRoot.innerHTML = '<main class="home">Navigated Away</main>';
      globalThis.location.hash = '#/home';

      resolveFetch({
        ok: true,
        status: 200,
        json: async () => ({
          problems: [{ id: 'P01', title: 'Stale', difficulty: 'Dễ', tags: [], courses: [], setTitles: [], setId: null, solved: 0, acRate: 0, my: '', isLibrary: false, friendSolved: false, friendSolvedCount: 0 }],
        }),
      });
      await new Promise((r) => setTimeout(r, 10));

      assert.equal(fakeRoot.innerHTML, '<main class="home">Navigated Away</main>');
      assert.equal(replacedHashes.length, 0);
      assert.equal(listeners.length, 0);

      // Case 2: Late rejection after synchronous unmount must NOT render .probset-error
      globalThis.location.hash = '#/problems';
      const cleanup2 = render({ view: fakeRoot, user: { username: 'user_alpha' }, query: new URLSearchParams('') });
      assert.equal(listeners.length, 1);
      cleanup2();
      assert.equal(listeners.length, 0);
      fakeRoot.innerHTML = '<main class="profile">Profile View</main>';
      globalThis.location.hash = '#/profile';

      rejectFetch(new Error('network aborted'));
      await new Promise((r) => setTimeout(r, 10));

      assert.equal(fakeRoot.innerHTML, '<main class="profile">Profile View</main>');
      assert.equal(listeners.length, 0);
    } finally {
      globalThis.window = origWindow;
      globalThis.document = origDoc;
      globalThis.location = origLoc;
      globalThis.history = origHist;
      globalThis.fetch = origFetch;
    }
  });

  test('Neo-Brutalist CSS tokens, mobile select grid bounds, mobile % AC + solve link, and cache-busters are properly configured', () => {
    const problemsJs = fs.readFileSync(path.join(WEB, 'public/js/views/problems.js'), 'utf8');
    const pagesCss = fs.readFileSync(path.join(WEB, 'public/css/pages.css'), 'utf8');
    const mainJs = fs.readFileSync(path.join(WEB, 'public/js/main.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(WEB, 'public/index.html'), 'utf8');

    assert.equal(problemsJs.includes('352'), false, 'Must not hardcode 352 in problems.js');
    const probsetStart = pagesCss.indexOf('/* ---------- Kho bài tập');
    const probsetEnd = pagesCss.indexOf('/* ---------- Đăng nhập:', probsetStart);
    assert.ok(probsetStart >= 0 && probsetEnd > probsetStart);
    const probsetCss = pagesCss.slice(probsetStart, probsetEnd);
    assert.ok(probsetCss.includes('--ink'));
    assert.ok(probsetCss.includes('--hard'));
    assert.ok(probsetCss.includes('Bricolage Grotesque'));
    assert.doesNotMatch(probsetCss, /#[0-9a-fA-F]{3,8}\b/, 'No hardcoded hex colors in .probset* styles');

    // Mobile <=800px toolbar grid bounds prevent long <option> strings from overflowing 360px-412px screens
    const mobile800Match = probsetCss.match(/@media\s*\(max-width:\s*800px\)\s*\{([\s\S]*?)@media\s*\(max-width:\s*640px\)/);
    assert.ok(mobile800Match, 'Missing @media (max-width: 800px) block');
    const mobile800 = mobile800Match[1];
    assert.match(mobile800, /\.probset-toolbar\s*\{[^}]*display:\s*grid/);
    assert.match(mobile800, /\.probset-select\s*\{[^}]*min-width:\s*0/);
    assert.match(mobile800, /\.probset-select\s+select\s*\{[^}]*width:\s*100%[^}]*max-width:\s*100%[^}]*min-width:\s*0/);
    assert.match(mobile800, /\.probset-check\s*\{[^}]*min-width:\s*0/);

    assert.match(probsetCss, /@media\s*\(max-width:\s*640px\)[\s\S]*td:nth-child\(6\)\s*\{[^}]*grid-area:\s*ac/);
    assert.match(probsetCss, /@media\s*\(max-width:\s*640px\)[\s\S]*td:nth-child\(7\)\s*\{[^}]*grid-area:\s*act/);

    assert.match(mainJs, /\.\/views\/problems\.js\?v=\w+/);
    assert.match(mainJs, /\.\/views\/profile\.js\?v=\w+/);
    assert.match(indexHtml, /css\/pages\.css\?v=\w+/);
    assert.match(indexHtml, /js\/main\.js\?v=\w+/);
  });
});

describe('Task 4: Profile Helpers, Privacy, Role Badges & Neo-Brutalist UI Checks', () => {
  test('resolveInitialTab enforces ?tab= precedence over #/classes and gates by tab availability', async () => {
    const { resolveInitialTab } = await import('../public/js/views/profile.js');
    assert.equal(typeof resolveInitialTab, 'function');

    // #/classes opens classes when available
    assert.equal(
      resolveInitialTab({ ctxPage: 'classes', hash: '#/classes', availability: { hasClassesTab: true } }),
      'classes',
    );
    // Explicit ?tab=overview overrides #/classes
    assert.equal(
      resolveInitialTab({
        ctxPage: 'classes',
        hash: '#/classes?tab=overview',
        query: new URLSearchParams('tab=overview'),
        availability: { hasClassesTab: true },
      }),
      'overview',
    );
    // ?tab=friends and ?tab=history open on self, fall back to overview when unavailable
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile?tab=friends',
        query: new URLSearchParams('tab=friends'),
        availability: { hasFriendsTab: true },
      }),
      'friends',
    );
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile/other?tab=friends',
        query: new URLSearchParams('tab=friends'),
        availability: { hasFriendsTab: false },
      }),
      'overview',
    );
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile?tab=history',
        query: new URLSearchParams('tab=history'),
        availability: { hasHistoryTab: true },
      }),
      'history',
    );
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile/other?tab=history',
        query: new URLSearchParams('tab=history'),
        availability: { hasHistoryTab: false },
      }),
      'overview',
    );
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile?tab=unsolved',
        query: new URLSearchParams('tab=unsolved'),
        availability: { hasUnsolvedTab: true },
      }),
      'unsolved',
    );
    assert.equal(
      resolveInitialTab({
        ctxPage: 'profile',
        hash: '#/profile?tab=contests',
        query: new URLSearchParams('tab=contests'),
        availability: { hasContestsTab: true },
      }),
      'contests',
    );
  });

  test('profile.js renders role-accurate badges, suppresses student flavor on GV/Admin, renders byLang/friends/history & privacy tooltip', async () => {
    const { render } = await import('../public/js/views/profile.js');
    const origLoc = globalThis.location;
    const origHist = globalThis.history;
    const origFetch = globalThis.fetch;

    const activity = Array(182).fill(0);
    activity[181] = 2;

    let profilePayload;
    globalThis.location = { hash: '#/profile' };
    globalThis.history = { replaceState: () => {} };
    globalThis.fetch = async (url) => {
      if (url === '/api/me/profile' || url.startsWith('/api/users/')) {
        return { ok: true, status: 200, json: async () => profilePayload };
      }
      if (url === '/api/my-classes') return { ok: true, status: 200, json: async () => [] };
      if (url === '/api/classroom/status') return { ok: true, status: 200, json: async () => ({ connected: false }) };
      if (url === '/api/friends') return { ok: true, status: 200, json: async () => ({ friends: [], incoming: [], outgoing: [] }) };
      if (url.startsWith('/api/me/submissions')) return { ok: true, status: 200, json: async () => ({ total: 0, page: 1, pages: 1, rows: [] }) };
      return { ok: true, status: 200, json: async () => ({}) };
    };

    const fakeRoot = {
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => [],
    };

    try {
      // 1. Teacher self-profile: must show "Giảng viên", must suppress "Tân thủ C" & "Mẹo: nhập MSSV" & "Soi bạn học"
      profilePayload = {
        id: 10,
        username: 'gv_tuan',
        fullName: 'Thầy Tuấn',
        role: 'teacher',
        taClasses: 0,
        avatar: '',
        createdAt: Date.now() - 86_400_000,
        isSelf: true,
        isAdminViewer: false,
        isPrivateHidden: false,
        friendsCount: 3,
        solved: 0,
        tried: 0,
        submissions: 2,
        acRate: 50,
        streak: 1,
        verdicts: { AC: 1, WA: 1 },
        byLang: { c: 1, py: 1 },
        activity,
        activityEnd: Date.now(),
        activeDays: 1,
        longestStreak: 1,
        bestDay: { at: Date.now(), count: 2 },
        unsolved: [],
        unsolvedTotal: 0,
        recent: [],
        practiceVerdicts: { AC: 1, WA: 1 },
        contests: [],
        sets: [],
      };
      const cleanTeacher = await render({ view: fakeRoot, page: 'profile', user: { username: 'gv_tuan', role: 'teacher' }, query: new URLSearchParams('') });
      assert.ok(fakeRoot.innerHTML.includes('Giảng viên'));
      assert.equal(fakeRoot.innerHTML.includes('Tân thủ C'), false, 'GV profile must not show student coder rank');
      assert.equal(fakeRoot.innerHTML.includes('Mẹo:'), false, 'GV profile must not show student MSSV tip');
      assert.equal(fakeRoot.innerHTML.includes('Soi bạn học'), false, 'Lookup moved into Friends tab');
      assert.ok(fakeRoot.innerHTML.includes('Đổi tên hiển thị'));
      assert.ok(fakeRoot.innerHTML.includes('Bạn bè'));
      assert.ok(fakeRoot.innerHTML.includes('Lịch sử nộp bài'));
      assert.ok(fakeRoot.innerHTML.includes('Ngôn ngữ lập trình'));
      assert.ok(fakeRoot.innerHTML.includes('Python 3'));
      cleanTeacher?.();

      // 2. Admin self-profile: must show "Quản trị viên", suppress "Tân thủ C"
      profilePayload = { ...profilePayload, username: 'adm_root', fullName: 'Admin Hệ Thống', role: 'admin' };
      const cleanAdmin = await render({ view: fakeRoot, page: 'profile', user: { username: 'adm_root', role: 'admin' }, query: new URLSearchParams('') });
      assert.ok(fakeRoot.innerHTML.includes('Quản trị viên'));
      assert.equal(fakeRoot.innerHTML.includes('Tân thủ C'), false, 'Admin profile must not show student coder rank');
      cleanAdmin?.();

      // 3. Student TA other-profile: shows "Sinh viên · Trợ giảng 2 lớp", contextual friend button, and updated privacy tooltip
      globalThis.location.hash = '#/profile/sv_ta';
      profilePayload = {
        ...profilePayload,
        id: 22,
        username: 'sv_ta',
        fullName: 'Nguyễn Trợ Giảng',
        role: 'student',
        taClasses: 2,
        isSelf: false,
        friendStatus: 'pending_received',
        friendshipId: 77,
        solved: 1,
        unsolvedTotal: 1,
        unsolved: [{ problemId: 'P02', title: 'Bài 2', verdict: 'WA', tries: 1, testsPassed: 0, testCount: 1, createdAt: Date.now() }],
        recent: [{ problemId: 'P02', title: 'Bài 2', verdict: 'WA', testsPassed: 0, testCount: 1, createdAt: Date.now() }],
      };
      const cleanTa = await render({ view: fakeRoot, page: 'profile', arg: 'sv_ta', user: { username: 'gv_tuan', role: 'teacher' }, query: new URLSearchParams('') });
      assert.ok(fakeRoot.innerHTML.includes('Sinh viên · Trợ giảng 2 lớp'));
      assert.ok(fakeRoot.innerHTML.includes('Đồng ý'));
      assert.ok(fakeRoot.innerHTML.includes('Từ chối'));
      assert.ok(fakeRoot.innerHTML.includes('Chỉ bạn, Giảng viên lớp và Admin mới nhìn thấy'));
      assert.equal(fakeRoot.innerHTML.includes('Chỉ bạn và Admin mới nhìn thấy'), false);
      cleanTa?.();
    } finally {
      globalThis.location = origLoc;
      globalThis.history = origHist;
      globalThis.fetch = origFetch;
    }
  });

  test('Task 4 CSP & Neo-Brutalist CSS checks: zero inline handlers in profile.js and zero hardcoded hex in new .pf-* CSS', () => {
    const profileJs = fs.readFileSync(path.join(WEB, 'public/js/views/profile.js'), 'utf8');
    const pagesCss = fs.readFileSync(path.join(WEB, 'public/css/pages.css'), 'utf8');
    const mainJs = fs.readFileSync(path.join(WEB, 'public/js/main.js'), 'utf8');

    assert.doesNotMatch(profileJs, /\son[a-z]+=/i, 'profile.js must not contain inline event handlers');
    assert.ok(mainJs.includes('updateUserFullName'));

    const t4Start = pagesCss.indexOf('/* ---------- Hồ sơ Task 4:');
    const t4End = pagesCss.indexOf('/* ---------- Bài nộp của tôi / Xếp hạng ---------- */', t4Start);
    assert.ok(t4Start >= 0 && t4End > t4Start);
    const t4Css = pagesCss.slice(t4Start, t4End);
    assert.ok(t4Css.includes('--ink'));
    assert.ok(t4Css.includes('--hard'));
    assert.doesNotMatch(t4Css, /#[0-9a-fA-F]{3,8}\b/, 'New .pf-* CSS must not use hardcoded hex colors');
    assert.doesNotMatch(profileJs, /await\s+navigator\.clipboard\.writeText[\s\S]{0,120}\bev\.currentTarget\b/, 'Must capture ev.currentTarget before await');
  });

  test('Submission code modal captures copy button before await so clearing ev.currentTarget after dispatch still updates label', async () => {
    const { render } = await import('../public/js/views/profile.js');
    const origLoc = globalThis.location;
    const origHist = globalThis.history;
    const origDoc = globalThis.document;
    const origFetch = globalThis.fetch;
    const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    let copiedText = '';
    const toastEl = { textContent: '', hidden: true };
    const copyBtn = { textContent: 'Sao chép code', listeners: {}, addEventListener(ev, fn) { this.listeners[ev] = fn; } };
    const subModal = { showModal() {}, close() {}, addEventListener() {} };
    const subModalMeta = { textContent: '' };
    const subModalBody = {
      innerHTML: '',
      querySelector: (sel) => (sel === '[data-sub-copy]' ? copyBtn : null),
    };
    const historyPane = {
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    };

    const activity = Array(182).fill(0);
    globalThis.location = { hash: '#/profile?tab=history' };
    globalThis.history = { replaceState: () => {} };
    globalThis.document = { getElementById: (id) => (id === 'toast' ? toastEl : null) };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: {
        clipboard: {
          writeText: async (txt) => {
            await new Promise((r) => setTimeout(r, 0));
            copiedText = txt;
          },
        },
      },
    });

    globalThis.fetch = async (url) => {
      if (url === '/api/me/profile') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 1,
            username: 'sv_alpha',
            fullName: 'Alpha',
            role: 'student',
            taClasses: 0,
            avatar: '',
            createdAt: Date.now(),
            isSelf: true,
            isAdminViewer: false,
            isPrivateHidden: false,
            friendsCount: 0,
            solved: 1,
            tried: 1,
            submissions: 1,
            acRate: 100,
            streak: 1,
            verdicts: { AC: 1 },
            byLang: { c: 1 },
            activity,
            activityEnd: Date.now(),
            activeDays: 1,
            longestStreak: 1,
            bestDay: { at: Date.now(), count: 1 },
            unsolved: [],
            unsolvedTotal: 0,
            recent: [],
            practiceVerdicts: { AC: 1 },
            contests: [],
            sets: [],
          }),
        };
      }
      if (url === '/api/my-classes') return { ok: true, status: 200, json: async () => [] };
      if (url === '/api/classroom/status') return { ok: true, status: 200, json: async () => ({ connected: false }) };
      if (url === '/api/friends') return { ok: true, status: 200, json: async () => ({ friends: [], incoming: [], outgoing: [] }) };
      if (url.startsWith('/api/me/submissions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            total: 1,
            page: 1,
            pages: 1,
            rows: [{ id: 55, problemId: 'P01', title: 'Tổng hai số', verdict: 'AC', lang: 'c', timeMs: 10, memoryKb: 1024, testsPassed: 1, testCount: 1, createdAt: Date.now() }],
          }),
        };
      }
      if (url === '/api/submissions/55') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 55,
            problemId: 'P01',
            verdict: 'AC',
            lang: 'c',
            timeMs: 10,
            memoryKb: 1024,
            testsPassed: 1,
            testCount: 1,
            source: 'int main(){return 0;}',
            createdAt: Date.now(),
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    const fakeRoot = {
      innerHTML: '',
      querySelector(sel) {
        if (sel === '[data-pane="history"]') return historyPane;
        if (sel === '[data-sub-modal]') return subModal;
        if (sel === '[data-sub-modal-meta]') return subModalMeta;
        if (sel === '[data-sub-modal-body]') return subModalBody;
        return null;
      },
      querySelectorAll: () => [],
    };

    try {
      const cleanup = await render({
        view: fakeRoot,
        page: 'profile',
        user: { username: 'sv_alpha', role: 'student' },
        query: new URLSearchParams('tab=history'),
      });
      await new Promise((r) => setTimeout(r, 10));

      assert.equal(typeof historyPane.listeners.click, 'function');
      historyPane.listeners.click({
        target: {
          closest: (sel) => (sel === '[data-sub-view]' ? { dataset: { subView: '55' } } : null),
        },
      });
      await new Promise((r) => setTimeout(r, 10));

      assert.equal(typeof copyBtn.listeners.click, 'function');
      const clickEvt = { currentTarget: copyBtn };
      const pendingCopy = copyBtn.listeners.click(clickEvt);
      // Browsers clear event.currentTarget to null immediately after synchronous dispatch returns
      clickEvt.currentTarget = null;
      await pendingCopy;

      assert.equal(copiedText, 'int main(){return 0;}');
      assert.equal(copyBtn.textContent, 'Đã sao chép ✓');
      assert.equal(toastEl.hidden, true, `Unexpected error toast: ${toastEl.textContent}`);
      cleanup?.();
    } finally {
      globalThis.location = origLoc;
      globalThis.history = origHist;
      globalThis.document = origDoc;
      globalThis.fetch = origFetch;
      if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
      else delete globalThis.navigator;
    }
  });
});

describe('Task 5: Home Resume, Multi-lang Editor, Contest Filters & Light Auth Box', () => {
  test('home.js renders "Nhắc nhở bài tập" banner with XSS escaping and omits when upcomingDeadlines is empty', async () => {
    const { render, resumeStripHtml } = await import('../public/js/views/home.js');
    assert.equal(resumeStripHtml({ lastAttempt: null, upcomingDeadlines: [] }), '');
    assert.equal(resumeStripHtml({ lastAttempt: { problemId: 'P01' }, upcomingDeadlines: [] }), '');

    const xssHtml = resumeStripHtml({
      upcomingDeadlines: [
        {
          id: 9,
          classroomId: 4,
          className: 'Lớp <svg onload=alert(1)>',
          classCode: 'C1',
          title: 'Bài tập hạn gần <script>alert(1)</script>',
          problemSetId: 'ch01',
          deadline: Date.now() + 3 * 3600_000,
          isTimed: false,
          solvedCount: 1,
          totalCount: 4,
        },
      ],
    });
    assert.ok(xssHtml.includes('Nhắc nhở bài tập'));
    assert.ok(xssHtml.includes('Làm ngay'));
    assert.ok(xssHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(xssHtml.includes('&lt;svg onload=alert(1)&gt;'));
    assert.equal(xssHtml.includes('<script>'), false);
    assert.ok(xssHtml.includes('#/class/4'));
    assert.ok(xssHtml.includes('1/4 bài'));

    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        summary: { solved: 2, tried: 3, streak: 1 },
        sets: [{ id: 'ch01', title: 'Chương 1', group: 'KTLT', count: 5, ac: 2 }],
        banner: '',
        coursesMeta: {},
        resume: {
          lastAttempt: { problemId: 'P02', title: 'Đoạn con', startedAt: Date.now(), status: 'tried', setId: 'ch01', setTitle: 'Chương 1' },
          upcomingDeadlines: [
            {
              id: 1,
              classroomId: 2,
              className: 'KTLT',
              classCode: 'K67',
              title: 'Bài tập Đoạn con',
              problemSetId: 'ch01',
              deadline: Date.now() + 3600_000,
              isTimed: false,
              solvedCount: 0,
              totalCount: 2,
            },
          ],
        },
      }),
    });

    const fakeRoot = {
      innerHTML: '',
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      removeEventListener(ev, fn) { if (this.listeners[ev] === fn) delete this.listeners[ev]; },
      querySelector(sel) {
        if (sel === '[data-grid]') return { innerHTML: '' };
        return null;
      },
      querySelectorAll: () => [],
    };
    try {
      const cleanup = await render({ view: fakeRoot, user: { username: 'sv_alpha' } });
      assert.ok(fakeRoot.innerHTML.includes('Nhắc nhở bài tập'));
      assert.ok(fakeRoot.innerHTML.includes('Bài tập Đoạn con'));
      cleanup?.();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test('editor.js defaults lang to c, disables C snippets & GCC lint for py/pypy3, and dynamically updates aria-label', async () => {
    const { editorConfigForLang, mountEditor } = await import('../public/js/editor.js');
    assert.deepEqual(editorConfigForLang(), {
      lang: 'c',
      isPython: false,
      useCSnippets: true,
      useGccLiveLint: true,
      ariaLabel: 'Trình soạn code C',
    });
    assert.deepEqual(editorConfigForLang('py'), {
      lang: 'py',
      isPython: true,
      useCSnippets: false,
      useGccLiveLint: false,
      ariaLabel: 'Trình soạn code Python 3',
    });
    assert.deepEqual(editorConfigForLang('pypy3'), {
      lang: 'pypy3',
      isPython: true,
      useCSnippets: false,
      useGccLiveLint: false,
      ariaLabel: 'Trình soạn code PyPy 3',
    });
    assert.deepEqual(editorConfigForLang('cpp14'), {
      lang: 'cpp14',
      isPython: false,
      useCSnippets: true,
      useGccLiveLint: true,
      ariaLabel: 'Trình soạn code C++14',
    });

    // Mount fallback plainEditor (no document.createRange in Node) with omitted lang -> defaults to C, then switches dynamically
    const taMock = {
      value: '',
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener() {},
      focus() {},
    };
    const container = {
      _html: '',
      get innerHTML() { return this._html; },
      set innerHTML(v) {
        this._html = v;
        const m = v.match(/aria-label="([^"]+)"/);
        if (m) taMock.attrs['aria-label'] = m[1];
      },
      firstElementChild: taMock,
    };

    const edDefault = await mountEditor(container, { value: 'int main(){}', onChange: () => {} });
    assert.equal(edDefault.lang, 'c');
    assert.equal(taMock.attrs['aria-label'], 'Trình soạn code C');
    edDefault.setLang('py');
    assert.equal(edDefault.lang, 'py');
    assert.equal(taMock.attrs['aria-label'], 'Trình soạn code Python 3');
    edDefault.setLang('pypy3');
    assert.equal(taMock.attrs['aria-label'], 'Trình soạn code PyPy 3');
    edDefault.setLang('cpp');
    assert.equal(taMock.attrs['aria-label'], 'Trình soạn code C++');

    // Mount directly with pypy3
    const edPy = await mountEditor(container, { value: 'print(1)', lang: 'pypy3', onChange: () => {} });
    assert.equal(edPy.lang, 'pypy3');
    assert.equal(taMock.attrs['aria-label'], 'Trình soạn code PyPy 3');
  });

  test('problem.js passes lang to mountEditor and dynamically updates .assist-toggle without C copy on py/pypy3', async () => {
    const { assistToggleMeta, render } = await import('../public/js/views/problem.js');
    assert.equal(assistToggleMeta('c').title, 'Gợi ý từ khóa và hàm C khi gõ');
    assert.equal(assistToggleMeta('py').title.includes('hàm C'), false);
    assert.equal(assistToggleMeta('pypy3').title.includes('hàm C'), false);
    assert.ok(assistToggleMeta('py').label.includes('Python'));

    const origFetch = globalThis.fetch;
    const origWin = globalThis.window;
    const origDoc = globalThis.document;
    const origLoc = globalThis.location;
    const origLS = globalThis.localStorage;
    const origInnerH = globalThis.innerHeight;

    const listeners = {};
    const taMock = {
      value: '',
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener() {},
      focus() {},
    };
    const editorHost = {
      _html: '',
      get innerHTML() { return this._html; },
      set innerHTML(v) {
        this._html = v;
        const m = v.match(/aria-label="([^"]+)"/);
        if (m) taMock.attrs['aria-label'] = m[1];
      },
      firstElementChild: taMock,
    };
    const assistWrap = { title: '' };
    const assistLbl = { textContent: '' };
    const diagPills = { hidden: false };
    const langSel = {
      value: 'py',
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
    };
    const fakeRoot = {
      innerHTML: '',
      prepend() {},
      addEventListener(ev, fn) { listeners[ev] = fn; },
      removeEventListener(ev, fn) { if (listeners[ev] === fn) delete listeners[ev]; },
      querySelector(sel) {
        if (sel === '[data-editor]') return editorHost;
        if (sel === '[data-lang]') return langSel;
        if (sel === '[data-assist-wrap]') return assistWrap;
        if (sel === '[data-assist-label]') return assistLbl;
        if (sel === '[data-diag-pills]') return diagPills;
        if (sel === '[data-split]') return { style: { setProperty() {}, getPropertyValue: () => '46%' } };
        if (sel === '.pane-right') return { style: { setProperty() {} }, querySelector: () => null };
        if (sel === '[data-sep]') return { addEventListener() {} };
        if (sel === '[data-file]') return { addEventListener() {} };
        if (sel === '[data-run-input]') return { value: '' };
        if (sel === '[data-run-result]') return { innerHTML: '' };
        return null;
      },
      querySelectorAll: () => [],
    };

    globalThis.window = {};
    globalThis.localStorage = { getItem: () => null, setItem() {} };
    globalThis.location = { hash: '#/problem/P01' };
    globalThis.innerHeight = 900;
    globalThis.document = {
      addEventListener() {},
      removeEventListener() {},
      body: { classList: { add() {}, remove() {} } },
    };
    globalThis.fetch = async (url) => {
      if (url.startsWith('/api/problems/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'P01',
            title: 'Python Test',
            timeMs: 1000,
            memoryMb: 256,
            tests: 2,
            difficulty: 'Dễ',
            statement: 'In ra tổng',
            samples: [{ input: '1 2', output: '3' }],
            allowedLangs: ['c', 'cpp', 'py', 'pypy3'],
            defaultLang: 'py',
          }),
        };
      }
      if (url.startsWith('/api/submissions')) return { ok: true, status: 200, json: async () => [] };
      if (url.startsWith('/api/my-problem-assignment-status')) return { ok: true, status: 200, json: async () => ({ isTimed: false }) };
      return { ok: true, status: 200, json: async () => ({}) };
    };

    try {
      const cleanup = await render({ view: fakeRoot, arg: 'P01', user: { username: 'sv_alpha' }, query: new URLSearchParams('') });
      assert.equal(fakeRoot.innerHTML.includes('Gợi ý từ khóa và hàm C khi gõ'), false, 'Python problem must not show C-only assist tooltip');
      assert.ok(fakeRoot.innerHTML.includes('Gợi ý từ Python'));
      assert.equal(taMock.attrs['aria-label'], 'Trình soạn code Python 3');

      // Dynamically switch from py -> c via <select data-lang>
      langSel.value = 'c';
      langSel.listeners.change({ target: { value: 'c' } });
      assert.equal(assistWrap.title, 'Gợi ý từ khóa và hàm C khi gõ');
      assert.equal(assistLbl.textContent, 'Gợi ý code');
      assert.equal(diagPills.hidden, false);
      assert.equal(taMock.attrs['aria-label'], 'Trình soạn code C');

      // Switch back to pypy3
      langSel.value = 'pypy3';
      langSel.listeners.change({ target: { value: 'pypy3' } });
      assert.equal(assistWrap.title.includes('hàm C'), false);
      assert.equal(diagPills.hidden, true);
      assert.equal(taMock.attrs['aria-label'], 'Trình soạn code PyPy 3');

      cleanup?.();
    } finally {
      globalThis.fetch = origFetch;
      globalThis.window = origWin;
      globalThis.document = origDoc;
      globalThis.location = origLoc;
      globalThis.localStorage = origLS;
      globalThis.innerHeight = origInnerH;
    }
  });

  test('contests.js renders 4 status pills and filters contest groups interactively', async () => {
    const { render } = await import('../public/js/views/contests.js');
    const origFetch = globalThis.fetch;
    const now = Date.now();
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        now,
        contests: [
          { id: 1, title: 'Đang Thi', phase: 'running', startAt: now - 10000, endAt: now + 60000, problemCount: 2, allowed: true, joined: false, finished: false, canSeeBoard: false },
          { id: 2, title: 'Sắp Thi', phase: 'upcoming', startAt: now + 60000, endAt: now + 120000, problemCount: 2, allowed: true, joined: false, finished: false, canSeeBoard: false },
          { id: 3, title: 'Đã Xong', phase: 'ended', startAt: now - 120000, endAt: now - 60000, problemCount: 2, allowed: true, joined: false, finished: true, canSeeBoard: true },
        ],
      }),
    });

    const listEl = {
      innerHTML: '',
      listeners: {},
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      removeEventListener(ev, fn) { if (this.listeners[ev] === fn) delete this.listeners[ev]; },
      querySelectorAll: () => [],
    };
    const fakeRoot = {
      innerHTML: '',
      querySelector: (sel) => (sel === '[data-list]' ? listEl : null),
    };

    try {
      const cleanup = await render({ view: fakeRoot, user: { username: 'sv_alpha', role: 'student' } });
      for (const lbl of ['Tất cả', 'Đang diễn ra', 'Sắp mở', 'Đã kết thúc']) {
        assert.ok(listEl.innerHTML.includes(lbl), `Missing filter pill ${lbl}`);
      }
      assert.ok(listEl.innerHTML.includes('Đang Thi'));
      assert.ok(listEl.innerHTML.includes('Sắp Thi'));
      assert.ok(listEl.innerHTML.includes('Đã Xong'));

      // Filter to 'running'
      listEl.listeners.click({
        target: { closest: (sel) => (sel === '[data-contest-filter]' ? { dataset: { contestFilter: 'running' } } : null) },
      });
      assert.ok(listEl.innerHTML.includes('Đang Thi'));
      assert.equal(listEl.innerHTML.includes('Sắp Thi'), false);
      assert.equal(listEl.innerHTML.includes('Đã Xong'), false);

      // Filter to 'upcoming' ('Sắp mở')
      listEl.listeners.click({
        target: { closest: (sel) => (sel === '[data-contest-filter]' ? { dataset: { contestFilter: 'upcoming' } } : null) },
      });
      assert.ok(listEl.innerHTML.includes('Sắp Thi'));
      assert.equal(listEl.innerHTML.includes('Đang Thi'), false);

      cleanup?.();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  test('Task 5 CSS & CSP checks: light .auth-box tokens, no mjpop on .ov-stat, problem.css :has(>.split) & contest.js draft pill', () => {
    const pagesCss = fs.readFileSync(path.join(WEB, 'public/css/pages.css'), 'utf8');
    const themeCss = fs.readFileSync(path.join(WEB, 'public/css/theme.css'), 'utf8');
    const problemCss = fs.readFileSync(path.join(WEB, 'public/css/problem.css'), 'utf8');
    const contestJs = fs.readFileSync(path.join(WEB, 'public/js/views/contest.js'), 'utf8');
    const homeJs = fs.readFileSync(path.join(WEB, 'public/js/views/home.js'), 'utf8');
    const contestsJs = fs.readFileSync(path.join(WEB, 'public/js/views/contests.js'), 'utf8');
    const editorJs = fs.readFileSync(path.join(WEB, 'public/js/editor.js'), 'utf8');
    const problemJs = fs.readFileSync(path.join(WEB, 'public/js/views/problem.js'), 'utf8');

    // .auth-box uses var(--bg2) and has no #0d121e anywhere
    assert.equal(pagesCss.includes('#0d121e'), false, 'pages.css must not hardcode #0d121e on .auth-box');
    const authBoxBlock = pagesCss.match(/\.auth-box\s*\{[^}]+\}/)?.[0] || '';
    assert.ok(authBoxBlock.includes('var(--bg2)'));
    assert.ok(authBoxBlock.includes('var(--fg)'));

    // theme.css removes .ov-stat from mjpop collision
    const mjpopRule = themeCss.match(/@keyframes mjpop[\s\S]*?\n\}/)?.[0] || '';
    const mjpopSelectorLine = themeCss.match(/\.set-grid > \*,[^\n]+/)?.[0] || '';
    assert.equal(mjpopSelectorLine.includes('.ov-stat'), false, 'mjpop selector must not animate .ov-stat');
    assert.ok(mjpopRule.length > 0);

    // problem.css carried Plan 1 fix: #view:has(> .split) flex layout prevents outer overflow on timed banner
    assert.match(problemCss, /#view:has\(>\s*\.split\)\s*\{[^}]*height:\s*calc\(100dvh\s*-\s*var\(--h-header\)\)[^}]*overflow:\s*hidden/s);
    assert.match(problemCss, /#view:has\(>\s*\.split\)\s*>\s*\.split\s*\{[^}]*flex:\s*1\s+1\s+0[^}]*min-height:\s*0/s);

    // contest.js header draft/sync pill + lang passed to mountEditor
    assert.ok(contestJs.includes('Lưu nháp cục bộ'));
    assert.ok(contestJs.includes('data-exam-sync'));
    assert.match(contestJs, /mountEditor\(editorHost,\s*\{[\s\S]{0,200}lang:\s*state\.lang/);

    // Zero inline event handlers across all modified view files
    for (const [name, src] of [['home.js', homeJs], ['contests.js', contestsJs], ['contest.js', contestJs], ['editor.js', editorJs], ['problem.js', problemJs]]) {
      assert.doesNotMatch(src, /\son[a-z]+=/i, `${name} must not contain inline event handlers`);
    }
  });
});
