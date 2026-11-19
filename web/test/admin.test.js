import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* Test tích hợp khu Admin: tạo bài trên web → thêm test → kiểm tra lời giải → xuất bản → đưa vào khối
 * → sinh viên nộp được; chấm lại, khóa tài khoản, đặt lại mật khẩu, cài đặt đăng ký. */
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4400 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const DOUBLE = '#include <stdio.h>\nint main(void){long long x;scanf("%lld",&x);printf("%lld\\n",2*x);return 0;}\n';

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

async function waitVerdict(api, id) {
  for (let i = 0; i < 100; i++) {
    const { data } = await api(`/api/submissions/${id}`);
    if (data.verdict !== 'PENDING') return data;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('judge timeout');
}

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minijudge-admin-'));
  /* Đề mẫu chép ra thư mục tạm: server nạp đề vào database rồi trải lại ra thư mục này. */
  fs.cpSync(path.join(WEB, 'test', 'fixtures', 'problems'), path.join(dataDir, 'problems'), { recursive: true });
  server = spawn(process.execPath, [path.join(WEB, 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, PROBLEMS_DIR: path.join(dataDir, 'problems'), REGISTER_CODE: 'LOP-A', ADMIN_USERS: 'admin', BACKUP: '0', JUDGE_URL: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes('MiniJudge web') && resolve());
    server.on('exit', (c) => reject(new Error(`server exited ${c}`)));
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

describe('Admin', () => {
  const admin = client();
  const student = client();

  test('ADMIN_USERS được cấp quyền Admin, sinh viên thì không', async () => {
    const a = await admin('/api/register', { method: 'POST', body: { username: 'admin', password: 'matkhau-admin', code: 'LOP-A' } });
    assert.equal(a.data.role, 'admin');
    const s = await student('/api/register', { method: 'POST', body: { username: 'sv_a', password: 'matkhau-sv', code: 'LOP-A' } });
    assert.equal(s.data.role, 'student');
    assert.equal((await student('/api/admin/dashboard')).status, 403);
    const dash = await admin('/api/admin/dashboard?range=7d');
    assert.equal(dash.status, 200);
    assert.equal(dash.data.series.vals.length, 7);
    assert.equal(dash.data.judge.ok, true);
  });

  test('phân quyền lớp: GV chính, đồng quản trị (mời + đồng ý), trợ giảng, Admin chỉ xem', async () => {
    const owner = client();
    const co = client();
    const other = client();
    for (const [api, username] of [[owner, 'gv_chinh'], [co, 'gv_dong'], [other, 'gv_khac']]) {
      const reg = await api('/api/register', { method: 'POST', body: { username, password: 'matkhau-gv', code: 'LOP-A' } });
      assert.ok(reg.status < 300, `register ${username}: ${reg.status}`);
    }
    const ids = Object.fromEntries((await admin('/api/admin/users')).data.map((u) => [u.username, u.id]));
    for (const name of ['gv_chinh', 'gv_dong', 'gv_khac']) {
      assert.equal((await admin(`/api/admin/users/${ids[name]}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);
    }

    // Admin không tạo lớp; giảng viên tạo được.
    assert.equal((await admin('/api/classes', { method: 'POST', body: { name: 'Lớp của admin' } })).status, 403);
    const created = await owner('/api/classes', { method: 'POST', body: { name: 'Lớp thử', subject: 'KTLT' } });
    const classId = created.data.classroom.id;
    const code = created.data.classroom.class_code;
    assert.equal((await co(`/api/classes/${classId}`)).status, 403);

    // Mời đồng quản trị: chỉ GV chính; phải là giảng viên; chưa đồng ý thì chưa có quyền.
    assert.equal((await other(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'gv_khac' } })).status, 403);
    assert.equal((await owner(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'sv_a' } })).status, 400, 'sinh viên không làm đồng quản trị được');
    const invited = await owner(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'gv_dong' } });
    assert.equal(invited.status, 200);
    assert.equal(invited.data.invited, true);
    assert.equal((await co(`/api/classes/${classId}`)).status, 403, 'chưa đồng ý thì chưa có quyền');
    assert.deepEqual((await co('/api/my-class-invites')).data.map((v) => v.id), [classId]);
    assert.equal((await other(`/api/classes/${classId}/invite/accept`, { method: 'POST' })).status, 404, 'người khác không nhận thay được');
    assert.equal((await co(`/api/classes/${classId}/invite/accept`, { method: 'POST' })).status, 200);
    const detail = await co(`/api/classes/${classId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.myRole, 'co');
    assert.equal(detail.data.perms.editCo, false, 'đồng quản trị không mời đồng quản trị khác');
    assert.equal(detail.data.perms.deleteClass, false, 'đồng quản trị không xóa lớp');
    assert.equal((await co(`/api/classes/${classId}`, { method: 'DELETE' })).status, 403);
    assert.equal((await co(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'gv_khac' } })).status, 403);
    assert.ok((await co('/api/classes')).data.some((c) => c.id === classId));
    assert.equal((await other(`/api/classes/${classId}`)).status, 403);
    assert.ok(!(await other('/api/classes')).data.some((c) => c.id === classId));

    // Admin chỉ xem: xem lớp, thống kê, điểm, bài nộp; không duyệt, không giao bài, không phân quyền, không xóa.
    const adminView = await admin(`/api/classes/${classId}`);
    assert.equal(adminView.status, 200);
    assert.deepEqual(adminView.data.perms, { view: true, grades: true, assist: false, manage: false, deleteClass: false, editCo: false, editTa: false });
    assert.equal((await admin(`/api/classes/${classId}/export-gradebook`)).status, 200);
    assert.equal((await admin(`/api/classes/${classId}/submissions`)).status, 200);
    assert.equal((await admin(`/api/classes/${classId}/assignments`, { method: 'POST', body: { title: 'x', problemSetId: 'ch01' } })).status, 403);
    assert.equal((await admin(`/api/classes/${classId}/requests/approve-all`, { method: 'POST' })).status, 403);
    assert.equal((await admin(`/api/classes/${classId}/students/import`, { method: 'POST', body: { students: [] } })).status, 403);
    assert.equal((await admin(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'gv_khac', kind: 'ta' } })).status, 403);
    assert.equal((await admin(`/api/classes/${classId}`, { method: 'DELETE' })).status, 403);

    // Trợ giảng là sinh viên CÙNG lớp (vd. lớp trưởng), do đồng quản trị giao: xem lớp và bài nộp, duyệt, giao bài;
    // không xem điểm, không nhập DS, không phân quyền, không xóa lớp.
    assert.equal((await student('/api/classes/join', { method: 'POST', body: { classCode: code } })).status, 200);
    assert.equal((await owner(`/api/classes/${classId}/requests/${ids.sv_a}/approve`, { method: 'POST' })).status, 200);
    assert.equal((await co(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'sv_a', kind: 'ta' } })).status, 200);
    assert.equal((await student('/api/me')).data.user.taClasses, 1);
    assert.deepEqual((await student('/api/classes')).data.map((c) => [c.id, c.my_role]), [[classId, 'ta']]);
    const taView = await student(`/api/classes/${classId}`);
    assert.equal(taView.status, 200);
    assert.equal(taView.data.perms.grades, false);
    assert.equal((await student(`/api/classes/${classId}/submissions`)).status, 200);
    assert.equal((await student(`/api/classes/${classId}/requests`)).status, 200);
    assert.equal((await student(`/api/classes/${classId}/assignable-sets`)).status, 200);
    assert.equal((await student(`/api/classes/${classId}/assignments`, { method: 'POST', body: { title: 'Tuần 1', problemSetId: 'ch01' } })).status, 200);
    assert.equal((await student(`/api/classes/${classId}/export-gradebook`)).status, 403, 'trợ giảng không xem điểm');
    assert.equal((await student(`/api/classes/${classId}/export-dossier`)).status, 403, 'trợ giảng không tải hồ sơ có điểm');
    assert.equal((await student(`/api/classes/${classId}`, { method: 'DELETE' })).status, 403);
    assert.equal((await student(`/api/classes/${classId}/students/import`, { method: 'POST', body: { students: [] } })).status, 403);
    assert.equal((await student(`/api/classes/${classId}/co-managers`, { method: 'POST', body: { username: 'gv_khac', kind: 'ta' } })).status, 403);
    assert.equal((await student('/api/admin/sets')).status, 403, 'trợ giảng không vào được phần quản trị khác');

    // Đồng quản trị gỡ được trợ giảng; gỡ đồng quản trị chỉ GV chính.
    assert.equal((await co(`/api/classes/${classId}/co-managers/${ids.sv_a}`, { method: 'DELETE' })).status, 200);
    assert.equal((await student(`/api/classes/${classId}`)).status, 403);

    // Tính năng mới P1: Sửa & xóa bài đã giao
    const assList = (await owner(`/api/classes/${classId}`)).data.assignments;
    const aId = assList[0].id;
    assert.equal((await co(`/api/classes/${classId}/assignments/${aId}`, { method: 'PUT', body: { title: 'Tuần 1 - Đã sửa' } })).status, 200);
    assert.equal((await owner(`/api/classes/${classId}`)).data.assignments[0].title, 'Tuần 1 - Đã sửa');
    // Trợ giảng không xóa được bài đã giao (chỉ GV chính / Đồng QT)
    assert.equal((await student(`/api/classes/${classId}/assignments/${aId}`, { method: 'DELETE' })).status, 403);
    assert.equal((await co(`/api/classes/${classId}/assignments/${aId}`, { method: 'DELETE' })).status, 200);
    assert.equal((await owner(`/api/classes/${classId}`)).data.assignments.length, 0);

    // Tính năng mới P1: Gỡ sinh viên khỏi lớp
    // Sinh viên sv_a đang là thành viên lớp; gỡ khỏi lớp
    assert.equal((await co(`/api/classes/${classId}/students/${ids.sv_a}`, { method: 'DELETE' })).status, 200);
    assert.ok(!(await owner(`/api/classes/${classId}`)).data.students.some((s) => s.id === ids.sv_a));

    // Tính năng mới P1: Chuyển giao quyền sở hữu lớp (Owner -> active Co-manager)
    // Người không phải owner không chuyển giao được
    assert.equal((await co(`/api/classes/${classId}/transfer`, { method: 'POST', body: { targetUserId: ids.gv_dong } })).status, 403);
    // Chuyển cho người không phải co-manager bị từ chối
    assert.equal((await owner(`/api/classes/${classId}/transfer`, { method: 'POST', body: { targetUserId: ids.gv_khac } })).status, 400);
    // Owner chuyển giao cho gv_dong
    assert.equal((await owner(`/api/classes/${classId}/transfer`, { method: 'POST', body: { targetUserId: ids.gv_dong } })).status, 200);
    const coNowOwner = await co(`/api/classes/${classId}`);
    assert.equal(coNowOwner.data.myRole, 'owner');
    assert.equal(coNowOwner.data.perms.deleteClass, true);
    const oldOwnerNowCo = await owner(`/api/classes/${classId}`);
    assert.equal(oldOwnerNowCo.data.myRole, 'co');
    assert.equal(oldOwnerNowCo.data.perms.deleteClass, false);

    // Chuyển lại cho gv_chinh để tiếp tục test hạ quyền
    assert.equal((await co(`/api/classes/${classId}/transfer`, { method: 'POST', body: { targetUserId: ids.gv_chinh } })).status, 200);

    // Hạ đồng quản trị xuống Sinh viên thì mất quyền lớp; nâng lại thì có lại.
    assert.equal((await admin(`/api/admin/users/${ids.gv_dong}`, { method: 'PATCH', body: { role: 'student' } })).status, 200);
    assert.equal((await co(`/api/classes/${classId}`)).status, 403, 'đồng quản trị bị hạ xuống SV mất quyền');
    assert.ok(!(await co('/api/classes')).data.some((c) => c.id === classId));
    assert.equal((await admin(`/api/admin/users/${ids.gv_dong}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);
    assert.equal((await co(`/api/classes/${classId}`)).status, 200);
    assert.equal((await owner(`/api/classes/${classId}/co-managers/${ids.gv_dong}`, { method: 'DELETE' })).status, 200);
    assert.equal((await co(`/api/classes/${classId}`)).status, 403, 'gỡ xong thì mất quyền');

    // Hạ giảng viên chính xuống Sinh viên: mất quyền; Admin vẫn xem được.
    assert.equal((await admin(`/api/admin/users/${ids.gv_chinh}`, { method: 'PATCH', body: { role: 'student' } })).status, 200);
    assert.equal((await owner(`/api/classes/${classId}`)).status, 403);
    assert.equal((await admin(`/api/classes/${classId}`)).status, 200);
    assert.equal((await admin(`/api/admin/users/${ids.gv_chinh}`, { method: 'PATCH', body: { role: 'teacher' } })).status, 200);

    // Bắt đổi mật khẩu lần đầu: import sinh viên được gắn cờ must_change_pw = 1
    const imp = await owner(`/api/classes/${classId}/students/import`, {
      method: 'POST',
      body: { students: [{ mssv: 'sv_import_test', fullName: 'SV Import Test', dob: '01012005' }] }
    });
    assert.equal(imp.status, 200);
    assert.equal(imp.data.createdCount, 1);
    const impClient = client();
    const impLogin = await impClient('/api/login', { method: 'POST', body: { username: 'sv_import_test', password: imp.data.accountList[0].password } });
    assert.equal(impLogin.status, 200);
    assert.equal(impLogin.data.mustChangePw, true);
    // Đổi mật khẩu thì xóa cờ mustChangePw
    const pwChange = await impClient('/api/me/password', { method: 'POST', body: { current: imp.data.accountList[0].password, next: 'matkhau-moi-123' } });
    assert.equal(pwChange.status, 200);
    const meCheck = await impClient('/api/me');
    assert.equal(meCheck.data.user.mustChangePw, false);

    assert.equal((await owner(`/api/classes/${classId}`, { method: 'DELETE' })).status, 200, 'GV chính xóa được lớp');
  });

  test('tạo bài trên web, thêm test, kiểm tra lời giải, xuất bản', async () => {
    const created = await admin('/api/admin/problems', { method: 'POST', body: { id: 'x99' } });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, 'draft');
    assert.equal((await admin('/api/admin/problems/X99', { method: 'PUT', body: { title: 'Gấp đôi', status: 'pub' } })).status, 400);

    const files = [
      { name: '1.in', content: '3\n' }, { name: '1.out', content: '6\n' },
      { name: '2.in', content: '-5\n' }, { name: '2.out', content: '-10\n' },
      { name: 'le.in', content: 'mồ côi\n' },
    ];
    const up = await admin('/api/admin/problems/X99/tests', { method: 'POST', body: { files } });
    assert.equal(up.data.added, 2);
    const reordered = await admin('/api/admin/problems/X99/tests', { method: 'PUT', body: { order: [2, 1], samples: [1] } });
    assert.deepEqual(reordered.data.tests.map((t) => [t.input.trim(), t.sample]), [['-5', false], ['3', true]]);

    const check = await admin('/api/admin/problems/X99/check', { method: 'POST', body: { source: DOUBLE } });
    assert.equal(check.data.verdict, 'AC');
    const pub = await admin('/api/admin/problems/X99', {
      method: 'PUT',
      body: { title: 'Gấp đôi', statement: 'In ra $2x$.', difficulty: 'Dễ', timeMs: 1000, memoryMb: 128, solution: DOUBLE, status: 'pub' },
    });
    assert.equal(pub.data.status, 'pub');
    assert.equal(pub.data.tests[1].sample, true);
  });

  test('bài admin công bố sinh viên xem được; vào khối công khai thì nộp được', async () => {
    // Bài do admin (hệ thống) công bố là đề luyện tập chung: sinh viên xem được dù chưa nằm trong khối nào.
    assert.equal((await student('/api/problems/X99')).status, 200);
    const saved = await admin('/api/admin/sets/new', { method: 'PUT', body: { title: 'Tuần 9 — Thử', status: 'open', problems: ['X99', 'P01'] } });
    assert.equal(saved.status, 200);
    const home = await student('/api/home');
    assert.ok(home.data.sets.some((s) => s.id === saved.data.id));
    const p = await student('/api/problems/X99');
    assert.equal(p.data.samples[0].output, '6');
    const { data } = await student('/api/submissions', { method: 'POST', body: { problemId: 'X99', source: DOUBLE } });
    assert.equal((await waitVerdict(student, data.id)).verdict, 'AC');

    await admin(`/api/admin/sets/${saved.data.id}/status`, { method: 'PATCH', body: { status: 'hidden' } });
    // Ẩn khối (unlisted): không còn hiện ở trang chủ sinh viên nữa.
    assert.ok(!(await student('/api/home')).data.sets.some((s) => s.id === saved.data.id), 'khối ẩn không còn hiện ở trang chủ');
  });

  test('danh sách bài nộp, chấm lại', async () => {
    const list = await admin('/api/admin/submissions?user=sv_a');
    assert.equal(list.data.total, 1);
    const id = list.data.rows[0].id;
    const rj = await admin('/api/admin/rejudge', { method: 'POST', body: { ids: [id] } });
    assert.equal(rj.data.queued, 1);
    for (let i = 0; i < 100; i++) {
      const d = await admin(`/api/admin/submissions/${id}`);
      if (d.data.verdict !== 'PENDING') return assert.equal(d.data.verdict, 'AC');
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.fail('rejudge timeout');
  });

  test('sửa bài trong repo trên web, khôi phục bản gốc; xóa vào thùng rác, khôi phục, xóa vĩnh viễn', async () => {
    const orig = (await admin('/api/admin/problems/P02')).data;
    assert.equal(orig.origin, 'repo');
    const edited = await admin('/api/admin/problems/P02', { method: 'PUT', body: { title: 'Tên mới', statement: orig.statement, status: 'pub' } });
    assert.equal(edited.data.origin, 'custom');
    assert.equal(edited.data.overridesRepo, true);
    assert.equal(edited.data.testCount, orig.testCount);
    assert.equal((await student('/api/problems/P02')).data.title, 'Tên mới');
    const reverted = await admin('/api/admin/problems/P02/revert', { method: 'POST' });
    assert.equal(reverted.data.origin, 'repo');
    assert.equal(reverted.data.title, orig.title);

    assert.equal((await admin('/api/admin/problems/X99?permanent=1', { method: 'DELETE' })).status, 409, 'phải vào thùng rác trước');
    const trashed = await admin('/api/admin/problems/X99', { method: 'DELETE' });
    assert.equal(trashed.data.status, 'deleted');
    assert.deepEqual(trashed.data.sets, []);
    assert.equal((await student('/api/problems/X99')).status, 404);
    assert.equal((await admin('/api/admin/problems/X99', { method: 'PUT', body: { title: 'x' } })).status, 409);
    assert.equal((await admin('/api/admin/problems/X99/restore', { method: 'POST' })).data.status, 'draft');
    await admin('/api/admin/problems/X99', { method: 'DELETE' });
    assert.equal((await admin('/api/admin/problems/X99?permanent=1', { method: 'DELETE' })).status, 200);
    assert.equal((await admin('/api/admin/problems/X99')).status, 404);

    await admin('/api/admin/problems/P03', { method: 'DELETE' });
    assert.equal((await admin('/api/admin/problems/P03?permanent=1', { method: 'DELETE' })).status, 400, 'bài repo không xóa vĩnh viễn');
    assert.equal((await admin('/api/admin/problems/P03/restore', { method: 'POST' })).data.status, 'draft');
  });

  test('khóa tài khoản, đặt lại mật khẩu, tắt đăng ký', async () => {
    const users = (await admin('/api/admin/users')).data;
    const sv = users.find((u) => u.username === 'sv_a');
    assert.equal(sv.solved, 1);
    await admin(`/api/admin/users/${sv.id}`, { method: 'PATCH', body: { locked: true } });
    assert.equal((await student('/api/home')).status, 401);
    assert.equal((await client()('/api/login', { method: 'POST', body: { username: 'sv_a', password: 'matkhau-sv' } })).status, 403);
    await admin(`/api/admin/users/${sv.id}`, { method: 'PATCH', body: { locked: false } });
    const { tempPassword } = (await admin(`/api/admin/users/${sv.id}/reset-password`, { method: 'POST' })).data;
    assert.equal((await client()('/api/login', { method: 'POST', body: { username: 'sv_a', password: tempPassword } })).status, 200);

    const me = users.find((u) => u.username === 'admin');
    assert.equal((await admin(`/api/admin/users/${me.id}`, { method: 'PATCH', body: { role: 'student' } })).status, 400);

    await admin('/api/admin/settings', { method: 'PUT', body: { allowRegister: false, banner: 'Nghỉ lễ' } });
    const cfg = (await client()('/api/config')).data;
    assert.equal(cfg.allowRegister, false);
    assert.equal(cfg.banner, 'Nghỉ lễ');
    assert.equal((await client()('/api/register', { method: 'POST', body: { username: 'sv_b', password: 'matkhau-sv', code: 'LOP-A' } })).status, 403);
  });
});
