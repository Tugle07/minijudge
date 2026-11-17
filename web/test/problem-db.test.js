import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, test } from 'node:test';

import { createProblemDb, persistStore } from '../lib/problem-db.js';
import { createProblemStore } from '../lib/problem-store.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-pdb-'));
const db = new DatabaseSync(path.join(tmp, 'mj.db'));
after(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

describe('Đề lưu trong database', () => {
  const pdb = createProblemDb(db);
  const repo = path.join(tmp, 'repo');
  const custom = path.join(tmp, 'custom');

  test('thư mục cũ được nhập vào database, mất thư mục thì trải lại đúng nội dung', () => {
    write(path.join(repo, 'index.txt'), 'A1\n');
    write(path.join(repo, 'A1', 'problem.txt'), 'title=Cộng\ntests=1\n');
    write(path.join(repo, 'A1', 'tests', '1.in'), '1 2\n');
    write(path.join(repo, 'A1', 'tests', '1.out'), '3\n');
    write(path.join(repo, 'A1', 'sol', 'main.c'), 'bí mật');
    assert.deepEqual(pdb.sync('repo', repo), { written: 0, imported: 1 });
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM problem_files WHERE path LIKE 'sol/%'").get().n, 0);

    fs.rmSync(path.join(repo, 'A1'), { recursive: true });
    fs.rmSync(path.join(repo, 'index.txt'));
    assert.deepEqual(pdb.sync('repo', repo), { written: 1, imported: 0 });
    assert.equal(fs.readFileSync(path.join(repo, 'A1', 'tests', '1.out'), 'utf8'), '3\n');
    assert.equal(fs.readFileSync(path.join(repo, 'index.txt'), 'utf8'), 'A1\n');
    assert.deepEqual(pdb.sync('repo', repo), { written: 0, imported: 0 }, 'đã khớp thì không ghi lại');
  });

  test('sửa bài qua trang Admin được lưu vào database; xóa bài thì xóa khỏi database', () => {
    const store = persistStore(createProblemStore(custom), pdb, custom);
    store.create('B1');
    store.addTests('B1', [
      { name: '1.in', content: '5\n' },
      { name: '1.out', content: '10\n' },
    ]);
    store.writeTest('B1', 1, { input: '6\n', output: '12\n' });
    const rows = () => db.prepare("SELECT path, data FROM problem_files WHERE scope = 'custom' AND problem_id = 'B1'").all();
    const out = rows().find((r) => r.path === 'tests/1.out');
    assert.equal(Buffer.from(out.data).toString(), '12\n');

    fs.writeFileSync(path.join(custom, 'B1', 'tests', '1.out'), 'sửa tay ngoài web\n');
    fs.writeFileSync(path.join(custom, 'B1', '.rev'), '0');
    pdb.sync('custom', custom);
    assert.equal(fs.readFileSync(path.join(custom, 'B1', 'tests', '1.out'), 'utf8'), '12\n', 'database là bản gốc');

    store.remove('B1');
    assert.equal(rows().length, 0);
    assert.equal(fs.existsSync(path.join(custom, 'B1')), false);
  });
});
