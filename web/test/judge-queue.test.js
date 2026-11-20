import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, test } from 'node:test';

import { createJudgeQueue } from '../lib/judge-queue.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-queue-'));
const db = new DatabaseSync(path.join(tmp, 'queue.db'));
after(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

db.exec(`
  CREATE TABLE submissions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    problem_id   TEXT,
    source       TEXT,
    contest_id   INTEGER,
    lang         TEXT,
    verdict      TEXT DEFAULT 'PENDING',
    time_ms      INTEGER,
    memory_kb    INTEGER,
    tests_passed INTEGER,
    test_count   INTEGER,
    tests_json   TEXT,
    compile_log  TEXT,
    fail_output  TEXT
  );
`);

describe('Judge Queue & Concurrency Tracking', () => {
  test('getQueueStatus accurately reports running vs waiting queue positions', async () => {
    let unblockFirst;
    let unblockSecond;
    let unblockThird;
    const firstPromise = new Promise((res) => { unblockFirst = res; });
    const secondPromise = new Promise((res) => { unblockSecond = res; });
    const thirdPromise = new Promise((res) => { unblockThird = res; });

    const mockClient = {
      judge: async (problemId) => {
        if (problemId === 'P1') {
          await firstPromise;
        } else if (problemId === 'P2') {
          await secondPromise;
        } else if (problemId === 'P3') {
          await thirdPromise;
        }
        return { verdict: 'AC', tests: [] };
      },
    };

    // Insert 4 submissions
    const ins = db.prepare('INSERT INTO submissions (problem_id, source) VALUES (?, ?)');
    ins.run('P1', 'code1'); // id 1
    ins.run('P2', 'code2'); // id 2
    ins.run('P3', 'code3'); // id 3
    ins.run('P4', 'code4'); // id 4

    // Concurrency = 2: P1 and P2 will run, P3 and P4 will wait in queue
    const queue = createJudgeQueue({ db, client: mockClient, concurrency: 2 });
    queue.push(1);
    queue.push(2);
    queue.push(3);
    queue.push(4);

    // Let microtasks run
    await new Promise((r) => setImmediate(r));

    // P1 & P2 should be currently running (position = 0, running = true)
    const st1 = queue.getQueueStatus(1);
    const st2 = queue.getQueueStatus(2);
    assert.equal(st1.running, true);
    assert.equal(st1.position, 0);
    assert.equal(st2.running, true);
    assert.equal(st2.position, 0);

    // P3 is first in waiting queue (position = 1, running = false)
    const st3 = queue.getQueueStatus(3);
    assert.equal(st3.running, false);
    assert.equal(st3.position, 1);
    assert.equal(st3.total, 4);

    // P4 is second in waiting queue (position = 2, running = false)
    const st4 = queue.getQueueStatus(4);
    assert.equal(st4.running, false);
    assert.equal(st4.position, 2);
    assert.equal(st4.total, 4);

    // Complete P1 -> P3 should be promoted to running!
    unblockFirst();
    await new Promise((r) => setTimeout(r, 50));

    const st3After = queue.getQueueStatus(3);
    assert.equal(st3After.running, true);
    assert.equal(st3After.position, 0);

    // P4 is now first in waiting queue (position = 1)
    const st4After = queue.getQueueStatus(4);
    assert.equal(st4After.running, false);
    assert.equal(st4After.position, 1);
    assert.equal(st4After.total, 3);

    // Clean up
    unblockSecond();
    unblockThird();
    await new Promise((r) => setTimeout(r, 50));
  });
});
