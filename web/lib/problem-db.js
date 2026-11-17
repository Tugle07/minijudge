import fs from 'node:fs';
import path from 'node:path';

import { ID_RE } from './problems.js';

/* Đề + test lưu trong SQLite (nguồn gốc duy nhất). Judge không được thấy database, nên web chép
 * ("trải") từng bài ra thư mục trên volume để judge đọc. Mỗi bài đã trải có file `.rev` ghi số
 * phiên bản; khác với database thì bài đó được trải lại.
 * scope 'repo' = thư viện đề gốc (trước đây nằm trong git, problem_id '' = index.txt, sets.json),
 * scope 'custom' = bài tạo/chỉnh trên trang Admin. */
const REV_FILE = '.rev';
const ROOT_FILES = ['index.txt', 'sets.json'];

const skip = (name) => name.startsWith('.') || name === 'sol';

function listFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip(d.name)) continue;
    const rel = prefix ? `${prefix}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...listFiles(path.join(dir, d.name), rel));
    else if (d.isFile()) out.push(rel);
  }
  return out;
}

const problemDirs = (root) =>
  fs.existsSync(root)
    ? fs
        .readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory() && ID_RE.test(d.name) && fs.existsSync(path.join(root, d.name, 'problem.txt')))
        .map((d) => d.name)
    : [];

export function createProblemDb(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS problem_files (
      scope      TEXT NOT NULL,
      problem_id TEXT NOT NULL,
      path       TEXT NOT NULL,
      data       BLOB NOT NULL,
      PRIMARY KEY (scope, problem_id, path)
    );
    CREATE TABLE IF NOT EXISTS problem_revs (
      scope      TEXT NOT NULL,
      problem_id TEXT NOT NULL,
      rev        INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (scope, problem_id)
    );
  `);
  const q = {
    revs: db.prepare('SELECT problem_id, rev FROM problem_revs WHERE scope = ?'),
    files: db.prepare('SELECT path, data FROM problem_files WHERE scope = ? AND problem_id = ?'),
    delFiles: db.prepare('DELETE FROM problem_files WHERE scope = ? AND problem_id = ?'),
    delRev: db.prepare('DELETE FROM problem_revs WHERE scope = ? AND problem_id = ?'),
    putFile: db.prepare('INSERT INTO problem_files (scope, problem_id, path, data) VALUES (?, ?, ?, ?)'),
    bump: db.prepare(`INSERT INTO problem_revs (scope, problem_id, rev, updated_at) VALUES (?, ?, 1, ?)
      ON CONFLICT(scope, problem_id) DO UPDATE SET rev = rev + 1, updated_at = excluded.updated_at RETURNING rev`),
  };

  const tx = (fn) => {
    db.exec('BEGIN');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };

  const writeRev = (dir, rev) => fs.writeFileSync(path.join(dir, REV_FILE), String(rev));

  /* Ghi toàn bộ file của bài (đang nằm ở `dir`) vào database, thay bản cũ. */
  function save(scope, id, dir) {
    const files = id === '' ? ROOT_FILES.filter((f) => fs.existsSync(path.join(dir, f))) : listFiles(dir);
    const rev = tx(() => {
      q.delFiles.run(scope, id);
      for (const f of files) q.putFile.run(scope, id, f, fs.readFileSync(path.join(dir, ...f.split('/'))));
      return q.bump.get(scope, id, Date.now()).rev;
    });
    if (id !== '') writeRev(dir, rev);
    return rev;
  }

  function remove(scope, id) {
    tx(() => {
      q.delFiles.run(scope, id);
      q.delRev.run(scope, id);
    });
  }

  /* Trải bài từ database ra thư mục: ghi đủ file, xóa file thừa (trừ file ẩn và thư mục sol). */
  function writeOut(scope, id, dir) {
    const rows = q.files.all(scope, id);
    const keep = new Set(rows.map((r) => r.path));
    fs.mkdirSync(dir, { recursive: true });
    if (id !== '') for (const f of listFiles(dir)) if (!keep.has(f)) fs.rmSync(path.join(dir, ...f.split('/')), { force: true });
    for (const r of rows) {
      const file = path.join(dir, ...r.path.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, r.data);
    }
  }

  /* Đồng bộ một thư mục gốc với database lúc khởi động:
   * - bài có trong database mà thư mục cũ/thiếu → trải lại;
   * - thư mục bài chưa có trong database (dữ liệu cũ trước khi chuyển) → nhập vào database. */
  function sync(scope, root) {
    fs.mkdirSync(root, { recursive: true });
    try {
      fs.chmodSync(root, 0o750);
    } catch {}
    const revs = new Map(q.revs.all(scope).map((r) => [r.problem_id, r.rev]));
    let written = 0;
    let imported = 0;
    for (const [id, rev] of revs) {
      if (id === '') {
        writeOut(scope, '', root);
        continue;
      }
      const dir = path.join(root, id);
      const cur = fs.existsSync(path.join(dir, REV_FILE)) ? fs.readFileSync(path.join(dir, REV_FILE), 'utf8').trim() : '';
      if (cur === String(rev)) continue;
      writeOut(scope, id, dir);
      writeRev(dir, rev);
      written += 1;
    }
    for (const id of problemDirs(root)) {
      if (revs.has(id)) continue;
      save(scope, id, path.join(root, id));
      imported += 1;
    }
    if (!revs.has('') && ROOT_FILES.some((f) => fs.existsSync(path.join(root, f)))) save(scope, '', root);
    if (written || imported) console.log(`Đề (${scope}): trải ${written} bài từ database, nhập ${imported} bài vào database`);
    return { written, imported };
  }

  return { save, remove, sync };
}

/* Mọi thay đổi bài tự tạo qua store đều được ghi lại vào database (chỉ ghi ở lời gọi ngoài cùng). */
export function persistStore(store, pdb, customDir) {
  const SAVE = ['copyFrom', 'create', 'saveMeta', 'addTests', 'writeTest', 'appendTest', 'reorderTests'];
  let depth = 0;
  const wrap = (name, after) => {
    const fn = store[name];
    store[name] = function (...args) {
      const id = name === 'copyFrom' ? args[1] : args[0];
      depth += 1;
      try {
        const r = fn.apply(this, args);
        if (depth === 1) after(id);
        return r;
      } finally {
        depth -= 1;
      }
    };
  };
  for (const name of SAVE) wrap(name, (id) => pdb.save('custom', id, path.join(customDir, id)));
  wrap('remove', (id) => pdb.remove('custom', id));
  return store;
}
