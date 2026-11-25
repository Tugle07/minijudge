/**
 * Migrate problem_id cũ -> mới trong SQLite database theo problems/id-migration.json.
 *
 * Chạy:
 *   node scripts/migrate-problem-ids.js [duong_dan_db]
 * Mặc định: web/data/minijudge.db
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIGRATION_PATH = path.join(ROOT, 'problems', 'id-migration.json');
const DB_PATH = path.resolve(process.argv[2] || path.join(ROOT, 'web', 'data', 'minijudge.db'));

if (!fs.existsSync(MIGRATION_PATH)) {
  console.error(`Không tìm thấy ${MIGRATION_PATH}`);
  process.exit(1);
}
if (!fs.existsSync(DB_PATH)) {
  console.log(`Database chưa tồn tại tại ${DB_PATH} — không cần migrate.`);
  process.exit(0);
}

const mapping = JSON.parse(fs.readFileSync(MIGRATION_PATH, 'utf8'));
const pairs = Object.entries(mapping).filter(([oldId, newId]) => oldId !== newId);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = OFF;');
db.exec('BEGIN;');

try {
  const updSubs = db.prepare('UPDATE submissions SET problem_id = ? WHERE problem_id = ?');
  const updMeta = db.prepare('UPDATE problem_meta SET id = ? WHERE id = ?');
  const updFiles = db.prepare('UPDATE problem_files SET problem_id = ? WHERE problem_id = ?');
  const updRevs = db.prepare('UPDATE problem_revs SET problem_id = ? WHERE problem_id = ?');
  const updContest = db.prepare('UPDATE contest_problems SET problem_id = ? WHERE problem_id = ?');
  const updAttempts = db.prepare('UPDATE problem_attempts SET problem_id = ? WHERE problem_id = ?');

  // Pha 1: đổi sang tên tạm __MIG__<newId> để tránh đụng PRIMARY KEY khi hoán đổi (vd C01_03 <-> C02_01)
  for (const [oldId, newId] of pairs) {
    const tmp = `__MIG__${newId}`;
    updSubs.run(tmp, oldId);
    updMeta.run(tmp, oldId);
    updFiles.run(tmp, oldId);
    updRevs.run(tmp, oldId);
    updContest.run(tmp, oldId);
    updAttempts.run(tmp, oldId);
  }

  // Pha 2: đổi từ __MIG__<newId> sang <newId>
  for (const [, newId] of pairs) {
    const tmp = `__MIG__${newId}`;
    updSubs.run(newId, tmp);
    updMeta.run(newId, tmp);
    updFiles.run(newId, tmp);
    updRevs.run(newId, tmp);
    updContest.run(newId, tmp);
    updAttempts.run(newId, tmp);
  }

  // Cập nhật danh sách problems trong problem_sets
  const sets = db.prepare('SELECT id, data FROM problem_sets').all();
  const updSet = db.prepare('UPDATE problem_sets SET data = ? WHERE id = ?');
  for (const row of sets) {
    const data = JSON.parse(row.data);
    if (Array.isArray(data.problems)) {
      data.problems = data.problems.map((p) => mapping[p] || p);
      if (row.id === 'ch09' && !data.problems.includes('C09_10')) {
        data.problems.push('C09_10');
      }
      updSet.run(JSON.stringify(data), row.id);
    }
  }

  db.exec('COMMIT;');
  console.log(`Đã migrate thành công ${pairs.length} mã bài trong ${DB_PATH}`);
} catch (err) {
  db.exec('ROLLBACK;');
  console.error('Lỗi migrate database:', err);
  process.exit(1);
} finally {
  db.exec('PRAGMA foreign_keys = ON;');
  db.close();
}
