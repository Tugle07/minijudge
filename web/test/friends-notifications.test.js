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
});
