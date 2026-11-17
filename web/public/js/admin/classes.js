import { api } from '../api.js';
import { esc, toast } from '../ui.js';
import { confirmDialog, fmtAgo } from './kit.js';

export async function render(ctx) {
  let classes = [];
  let googleStatus = { connected: false };
  let currentClass = null;
  let classDashboard = null;
  let classSubs = null; // bài nộp của lớp (tab Bài nộp), tải khi mở tab
  let subFilter = { student: '', problem: '', verdict: '' };
  let invites = []; // lời mời làm đồng quản trị đang chờ mình
  let activeTab = 'dashboard'; // Mặc định mở Dashboard lớp học
  let gradeSearch = '';

  if (location.hash.includes('connected=1')) {
    toast('Đã kết nối thành công với Google Classroom!');
  }

  const isDetail = () => {
    const parts = location.hash.split('/');
    return parts.length >= 3 && parts[1] === 'classes' && parts[2];
  };

  const getClassId = () => {
    const parts = location.hash.split('/');
    return parts[2] ? Number(parts[2].split('?')[0]) : null;
  };

  async function loadData() {
    try {
      googleStatus = await api('/api/classroom/status');
    } catch {
      googleStatus = { connected: false };
    }

    const detailId = getClassId();
    if (detailId) {
      try {
        const [clsData, dashData] = await Promise.all([
          api(`/api/classes/${detailId}`),
          api(`/api/classes/${detailId}/dashboard`).catch(() => null)
        ]);
        if (currentClass?.classroom?.id !== clsData?.classroom?.id) classSubs = null;
        currentClass = clsData;
        classDashboard = dashData;
        if (currentClass?.pendingRequests?.length && activeTab === 'dashboard') {
          activeTab = 'students';
        }
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
        location.hash = '#/classes';
        return;
      }
    } else {
      currentClass = null;
      classDashboard = null;
      classSubs = null;
      try {
        classes = await api('/api/classes');
      } catch (err) {
        classes = [];
      }
      invites = await api('/api/my-class-invites').catch(() => []);
    }
    draw();
  }

  function draw() {
    if (isDetail() && currentClass) {
      renderClassDetail();
    } else {
      renderClassList();
    }
  }

  // ==========================================
  // 1. GIAO DIỆN DANH SÁCH LỚP HỌC
  // ==========================================
  function renderClassList() {
    const studentTA = ctx.me?.role === 'student';
    const readOnlyAdmin = ctx.me?.role === 'admin';
    for (const c of ['no-grades', 'no-manage', 'no-assist', 'no-delete']) ctx.page.classList.remove(c);
    ctx.page.classList.toggle('no-create', studentTA || readOnlyAdmin);
    if (ctx.setHead && studentTA) {
      ctx.setHead({ crumb: 'Lớp trợ giảng', title: 'Lớp tôi trợ giảng', actions: '' });
    } else if (ctx.setHead) {
      ctx.setHead({
        crumb: 'Quản lý lớp',
        title: 'Quản lý Lớp học',
        actions: `
          ${googleStatus.connected ? `
            <div style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;gap:8px;padding:0 12px;background:color-mix(in oklch, var(--ac) 12%, transparent);border:1px solid color-mix(in oklch, var(--ac) 30%, transparent);border-radius:var(--r-sm);font-size:13px;line-height:1">
              <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 6px #10b981;flex-shrink:0"></span>
              <span style="color:var(--fg);font-weight:600;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(googleStatus.email)}">${esc(googleStatus.email)}</span>
              <button data-disconnect-google title="Ngắt kết nối Google Classroom" style="height:22px;padding:0 7px;border-radius:6px;border:1px solid color-mix(in oklch, var(--re) 30%, transparent);background:transparent;color:var(--re);cursor:pointer;font-size:11.5px;font-weight:600;display:inline-flex;align-items:center;line-height:1;margin-left:2px" onmouseover="this.style.background='color-mix(in oklch, var(--re) 12%, transparent)'" onmouseout="this.style.background='transparent'">Ngắt</button>
            </div>
            <button class="btn-line" data-import-google-class style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap;font-size:13.5px;font-weight:600;padding:0 14px;border-radius:var(--r-sm);cursor:pointer;box-shadow:none">
              <span style="font-size:14px">📥</span> Nhập lớp Classroom
            </button>
          ` : ''}
          <button class="btn-dark" data-new-class style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap;font-size:13.5px;font-weight:600;padding:0 16px;border-radius:var(--r-sm);cursor:pointer;box-shadow:none">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Tạo Lớp Học Mới
          </button>
        `
      });
    }

    const googleCard = !studentTA && !readOnlyAdmin && !googleStatus.connected
      ? `
        <div style="background:var(--bg2);border:1px dashed var(--line);border-radius:var(--r-lg);padding:18px 24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">
          <div style="display:flex;align-items:center;gap:14px">
            <span style="font-size:26px">🔗</span>
            <div>
              <div style="font-weight:700;font-size:15px;color:var(--fg)">Kết nối Google Classroom</div>
              <div class="faint" style="font-size:13px">Liên kết các lớp học để sinh viên làm bài xong hệ thống tự động đánh dấu <b>ĐÃ NỘP</b> và đẩy code minh chứng</div>
            </div>
          </div>
          <button class="btn-primary" data-connect-google style="background:#1a73e8;border-color:#1a73e8;font-size:13px;border-radius:var(--r-sm);white-space:nowrap">
            Kết nối Google Classroom
          </button>
        </div>
      `
      : '';

    const classCards = classes.length
      ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(350px, 1fr));gap:20px">
          ${classes.map(c => `
            <div class="class-card" data-my-role="${esc(c.my_role || '')}" style="background:var(--bg2);border:1px solid var(--line);border-radius:var(--r-lg);padding:22px;display:flex;flex-direction:column;gap:16px;box-shadow:var(--shadow)">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
                <div style="flex:1;min-width:0">
                  <span style="font-size:11.5px;font-weight:700;letter-spacing:0.5px;color:var(--ac);text-transform:uppercase;display:block;margin-bottom:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.semester || 'Học kỳ')} · ${esc(c.subject || 'Lập trình')}</span>
                  <h3 style="margin:0;font-size:17.5px;font-weight:700;color:var(--fg);line-height:1.35;word-break:break-word">${esc(c.name)}</h3>
                </div>
                <span class="mono" style="padding:4px 9px;border-radius:var(--r-xs);background:var(--bg3);font-size:12px;font-weight:700;color:var(--fg2);border:1px solid var(--line2);white-space:nowrap;flex-shrink:0;letter-spacing:0.5px">${esc(c.class_code)}</span>
              </div>
              
              <div style="display:flex;align-items:center;gap:14px;font-size:13px;color:var(--fg2);flex-wrap:wrap">
                ${c.is_community ? '<span style="padding:2px 8px;border-radius:99px;background:#0284c718;color:#0284c7;border:1px solid #0284c744;font-size:12px;font-weight:700;white-space:nowrap">🌐 Lớp Cộng Đồng</span>' : ''}
                <span style="white-space:nowrap">👥 <b>${c.student_count || 0}</b> sinh viên</span>
                <span style="white-space:nowrap">📚 <b>${c.assignment_count || 0}</b> bài tập</span>
                ${c.pending_count ? `<span style="padding:2px 8px;border-radius:99px;background:#f59e0b18;color:#d97706;border:1px solid #f59e0b44;font-size:12px;font-weight:700;white-space:nowrap">🔔 ${c.pending_count} chờ duyệt</span>` : ''}
                ${c.google_course_id ? '<span style="color:#16a34a;font-weight:600;font-size:12px;white-space:nowrap" title="Đã liên kết Google Classroom">🔗 Classroom</span>' : ''}
              </div>

              <div class="faint" style="font-size:12.5px;display:flex;align-items:center;gap:6px">
                <span style="white-space:nowrap">Mã vào lớp:</span>
                <code style="font-weight:700;color:var(--ac);font-size:13px;letter-spacing:0.5px;white-space:nowrap">${esc(c.class_code)}</code>
              </div>

              <div style="margin-top:auto;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px">
                ${c.pending_count ? `
                  <a class="btn-primary" href="#/classes/${c.id}" style="background:#f59e0b;border-color:#f59e0b;color:#fff;text-align:center;text-decoration:none;font-size:13px;font-weight:700;height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:var(--r-sm);white-space:nowrap">
                    🔔 Duyệt ${c.pending_count} sinh viên vào lớp →
                  </a>
                ` : ''}
                
                <a class="btn-primary" href="#/classes/${c.id}" style="width:100%;height:38px;display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;font-size:13.5px;font-weight:600;border-radius:var(--r-sm);white-space:nowrap;box-sizing:border-box">
                  Vào quản lý lớp →
                </a>

                <div style="display:flex;align-items:center;gap:8px">
                  <a class="btn-ghost" href="/#/class/${c.id}" target="_blank" title="Vào lớp học sinh viên (Xem giao diện bài tập & kiểm tra)" style="flex:1;min-width:0;height:36px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:600;text-decoration:none;border-radius:var(--r-sm);border:1px solid var(--line2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                    🏫 Vào lớp
                  </a>
                  <a class="btn-ghost" href="/api/classes/${c.id}/export-gradebook" target="_blank" title="Xuất Bảng Điểm (.xlsx/.csv)" style="height:36px;width:38px;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;border-radius:var(--r-sm);border:1px solid var(--line2);font-size:15px">
                    📊
                  </a>
                  <a class="btn-ghost" href="/api/classes/${c.id}/export-dossier" target="_blank" title="Tải Toàn bộ Hồ sơ Minh chứng (ZIP Code + Bảng điểm)" style="height:36px;width:38px;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;border-radius:var(--r-sm);border:1px solid var(--line2);font-size:15px">
                    📦
                  </a>
                  <button class="btn-ghost danger" data-delete-class="${c.id}" title="Xóa lớp học" style="height:36px;width:38px;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;border-radius:var(--r-sm);border:1px solid var(--line2);font-size:15px">
                    🗑️
                  </button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `
      : `
        <div style="background:var(--bg2);border:1px solid var(--line);border-radius:var(--r-lg);padding:40px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px">
          <span style="font-size:48px">🏫</span>
          <div style="font-weight:700;font-size:17px">${studentTA ? 'Bạn chưa được phân công trợ giảng lớp nào' : readOnlyAdmin ? 'Chưa có lớp học nào trong hệ thống' : 'Chưa có lớp học nào'}</div>
          <div class="faint" style="font-size:14px;max-width:460px">${studentTA ? 'Khi giảng viên phân công bạn làm trợ giảng cho một lớp học, lớp sẽ xuất hiện tại đây.' : readOnlyAdmin ? 'Khi giảng viên tạo lớp học mới, danh sách lớp toàn hệ thống sẽ xuất hiện tại đây.' : 'Tạo lớp học đầu tiên của bạn để nhập danh sách sinh viên, giao bài tập tự luyện và liên kết với Google Classroom.'}</div>
          ${!studentTA && !readOnlyAdmin ? '<button class="btn-primary" data-new-class style="margin-top:8px;border-radius:var(--r-sm)">Tạo Lớp Học Ngay</button>' : ''}
        </div>
      `;

    ctx.page.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:22px">
        ${invites.map((v) => `
          <div style="background:color-mix(in oklch, var(--ac) 8%, var(--bg2));border:1px solid color-mix(in oklch, var(--ac) 35%, transparent);border-radius:var(--r-lg);padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
            <div style="font-size:14px">📨 <b>${esc(v.owner_name || v.owner_username)}</b> mời bạn làm <b>đồng quản trị</b> lớp <b>${esc(v.name)}</b> <span class="mono faint">(${esc(v.class_code)})</span></div>
            <div style="display:flex;gap:8px">
              <button class="btn-ghost" data-invite-decline="${v.id}" style="height:34px;padding:0 14px">Từ chối</button>
              <button class="btn-primary" data-invite-accept="${v.id}" style="height:34px;padding:0 16px">Đồng ý</button>
            </div>
          </div>`).join('')}
        ${googleCard}
        <div style="display:flex;align-items:center;justify-content:space-between">
          <h2 style="margin:0;font-size:19px;font-weight:700">Danh sách Lớp học (${classes.length})</h2>
        </div>
        ${classCards}
      </div>
    `;
  }

  // ==========================================
  // 2. GIAO DIỆN CHI TIẾT LỚP HỌC (5 TABS)
  // ==========================================
  function renderClassDetail() {
    const c = currentClass.classroom;
    const students = currentClass.students || [];
    const pendingRequests = currentClass.pendingRequests || [];
    const managers = currentClass.managers || [];
    const perms = currentClass.perms || {};
    const assignments = currentClass.assignments || [];
    ctx.page.classList.remove('no-create');
    ctx.page.classList.toggle('no-grades', !perms.grades);
    ctx.page.classList.toggle('no-manage', !perms.manage);
    ctx.page.classList.toggle('no-assist', !perms.assist);
    ctx.page.classList.toggle('no-delete', !perms.deleteClass);
    if (!perms.grades && activeTab === 'gradebook') activeTab = 'submissions';
    if (!perms.manage && activeTab === 'google') activeTab = 'dashboard';
    if (activeTab === 'submissions' && classSubs === null) queueMicrotask(loadClassSubs);

    if (ctx.setHead) {
      ctx.setHead({
        crumb: `<a href="#/classes" style="color:inherit;text-decoration:none">Quản lý lớp</a> / <span class="mono">${esc(c.class_code)}</span>`,
        title: c.name,
        actions: `
          <a class="btn-dark" href="/#/class/${c.id}" target="_blank" style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:600;padding:0 14px;border-radius:var(--r-sm);text-decoration:none;box-shadow:none">
            🏫 Vào lớp học ↗
          </a>
          <a class="btn-line" href="/api/classes/${c.id}/export-gradebook" target="_blank" style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:500;padding:0 14px;border-radius:var(--r-sm);text-decoration:none;border:1px solid var(--line2);background:var(--bg2);color:var(--fg);box-shadow:none">
            📊 Bảng Điểm
          </a>
          <a class="btn-line" href="/api/classes/${c.id}/export-dossier" target="_blank" style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:500;padding:0 14px;border-radius:var(--r-sm);text-decoration:none;border:1px solid var(--line2);background:var(--bg2);color:var(--fg);box-shadow:none">
            📦 Hồ Sơ ZIP
          </a>
          <a class="btn-line" href="#/classes" style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13.5px;font-weight:500;padding:0 14px;border-radius:var(--r-sm);text-decoration:none;border:1px solid var(--line2);background:var(--bg2);color:var(--fg);box-shadow:none">
            ← Quay lại
          </a>
        `
      });
    }

    const tabsHeader = `
      <div class="ed-tabs" role="tablist" style="margin-bottom:20px;border-bottom:1px solid var(--line);display:flex;gap:8px;flex-wrap:wrap">
        <button class="seg-btn ${activeTab === 'dashboard' ? 'on' : ''}" data-tab="dashboard" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'dashboard' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'dashboard' ? 'var(--fg)' : 'var(--fg2)'}">
          📈 Thống kê & Dashboard
        </button>
        <button class="seg-btn ${activeTab === 'students' ? 'on' : ''}" data-tab="students" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'students' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'students' ? 'var(--fg)' : 'var(--fg2)'};display:inline-flex;align-items:center;gap:6px">
          👥 Sinh viên (${students.length})
          ${pendingRequests.length ? `<span style="padding:1px 6px;border-radius:10px;background:#f59e0b;color:#fff;font-size:11px;font-weight:700">${pendingRequests.length}</span>` : ''}
        </button>
        <button class="seg-btn ${activeTab === 'submissions' ? 'on' : ''}" data-tab="submissions" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'submissions' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'submissions' ? 'var(--fg)' : 'var(--fg2)'}">
          📝 Bài nộp
        </button>
        <button class="seg-btn ${activeTab === 'assignments' ? 'on' : ''}" data-tab="assignments" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'assignments' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'assignments' ? 'var(--fg)' : 'var(--fg2)'}">
          📚 Bài tập & Kiểm tra (${assignments.length})
        </button>
        <button class="seg-btn ${activeTab === 'gradebook' ? 'on' : ''}" data-tab="gradebook" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'gradebook' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'gradebook' ? 'var(--fg)' : 'var(--fg2)'}">
          📊 Bảng điểm & Minh chứng
        </button>
        <button class="seg-btn ${activeTab === 'google' ? 'on' : ''}" data-tab="google" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'google' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'google' ? 'var(--fg)' : 'var(--fg2)'}">
          🔗 Google Classroom ${c.google_course_id ? '🟢' : '⚪'}
        </button>
        <button class="seg-btn ${activeTab === 'teachers' ? 'on' : ''}" data-tab="teachers" style="padding:10px 18px;font-weight:600;font-size:14px;border:none;background:transparent;cursor:pointer;border-bottom:2px solid ${activeTab === 'teachers' ? 'var(--ac)' : 'transparent'};color:${activeTab === 'teachers' ? 'var(--fg)' : 'var(--fg2)'}">
          🧑‍🏫 Giảng viên (${managers.length})
        </button>
      </div>
    `;

    let tabContent = '';

    // ==========================================
    // TAB 0: DASHBOARD LỚP HỌC (THỐNG KÊ CHI TIẾT)
    // ==========================================
    if (activeTab === 'dashboard') {
      const stats = classDashboard?.stats || {
        totalStudents: students.length,
        activeStudents: students.filter(s => (s.solved_count || 0) > 0).length,
        idleStudents: students.filter(s => (s.solved_count || 0) === 0).length,
        activeRate: students.length > 0 ? Math.round((students.filter(s => (s.solved_count || 0) > 0).length / students.length) * 100) : 0,
        assignmentCount: assignments.length,
        totalSubs: students.reduce((acc, s) => acc + (s.total_subs || 0), 0),
        totalSolved: students.reduce((acc, s) => acc + (s.solved_count || 0), 0)
      };

      const hardest = classDashboard?.hardest || [];
      const assignStats = classDashboard?.assignments || [];

      tabContent = `
        <div style="display:flex;flex-direction:column;gap:20px">
          <!-- HÀNG 1: 4 THẺ KPI -->
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:16px">
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px">
              <span class="faint" style="font-size:13px;font-weight:600">Sĩ số lớp</span>
              <span style="font-size:28px;font-weight:800;color:var(--fg)">${stats.totalStudents} <small style="font-size:14px;font-weight:500">sinh viên</small></span>
              <span class="faint" style="font-size:12px">Mã lớp: <code style="color:var(--ac);font-weight:700">${esc(c.class_code)}</code></span>
            </div>
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px">
              <span class="faint" style="font-size:13px;font-weight:600">Đã làm bài (Tích cực)</span>
              <span style="font-size:28px;font-weight:800;color:#16a34a">${stats.activeStudents} <small style="font-size:14px;font-weight:500">(${stats.activeRate}%)</small></span>
              <span class="faint" style="font-size:12px">Đã có ít nhất 1 bài giải AC</span>
            </div>
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px">
              <span class="faint" style="font-size:13px;font-weight:600">Chưa nộp bài nào</span>
              <span style="font-size:28px;font-weight:800;color:${stats.idleStudents > 0 ? 'var(--wa)' : 'var(--fg3)'}">${stats.idleStudents} <small style="font-size:14px;font-weight:500">sinh viên</small></span>
              <span class="faint" style="font-size:12px">Cần nhắc nhở tham gia làm bài</span>
            </div>
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px">
              <span class="faint" style="font-size:13px;font-weight:600">Tổng lượt nộp bài</span>
              <span style="font-size:28px;font-weight:800;color:var(--ac)">${stats.totalSubs || 0} <small style="font-size:14px;font-weight:500">lần nộp</small></span>
              <span class="faint" style="font-size:12px">Đã giải quyết <b>${stats.totalSolved || 0}</b> lượt AC</span>
            </div>
          </div>

          <!-- HÀNG 2: BÀI TẬP RỚT NHIỀU NHẤT & TIẾN ĐỘ BÀI TẬP TUẦN -->
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 460px), 1fr));gap:20px">
            <!-- CỘT 1: CẢNH BÁO BÀI TẬP RỚT NHIỀU NHẤT -->
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:14px">
              <div style="display:flex;align-items:center;justify-content:space-between">
                <div>
                  <h4 style="margin:0;font-size:15.5px;font-weight:700;display:flex;align-items:center;gap:6px">
                    <span>⚠️ Bài tập rớt nhiều nhất (Tỷ lệ AC thấp)</span>
                  </h4>
                  <div class="faint" style="font-size:12.5px">Cần lưu ý giảng giải lại trên lớp cho sinh viên</div>
                </div>
              </div>

              ${hardest.length ? `
                <div style="display:flex;flex-direction:column;gap:8px">
                  ${hardest.map(h => {
                    const rate = h.tries > 0 ? Math.round((h.acs / h.tries) * 100) : 0;
                    return `
                      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:var(--bg3);border-radius:8px;border:1px solid var(--line)">
                        <div style="display:flex;align-items:center;gap:10px">
                          <code style="font-weight:700;color:var(--ac)">${esc(h.problem_id)}</code>
                          <span style="font-size:13px;color:var(--fg2)">${h.tries} lần nộp · ${h.acs} AC</span>
                        </div>
                        <span style="font-size:13px;font-weight:700;color:var(--wa)">${rate}% AC</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : `
                <div style="padding:28px;text-align:center;color:var(--fg3);font-size:13px">
                  Chưa đủ dữ liệu bài nộp để thống kê bài tập khó.
                </div>
              `}
            </div>

            <!-- CỘT 2: TIẾN ĐỘ HOÀN THÀNH CÁC BÀI TẬP TUẦN -->
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:14px">
              <div>
                <h4 style="margin:0;font-size:15.5px;font-weight:700">Tiến độ bài tập đã giao (${assignments.length})</h4>
                <div class="faint" style="font-size:12.5px">Tỷ lệ sinh viên trong lớp đã hoàn thành</div>
              </div>

              ${assignments.length ? `
                <div style="display:flex;flex-direction:column;gap:12px;max-height:280px;overflow-y:auto">
                  ${assignments.map(a => {
                    const matchStat = assignStats.find(as => as.id === a.id);
                    const acCount = matchStat?.ac_students || 0;
                    const pct = stats.totalStudents > 0 ? Math.round((acCount / stats.totalStudents) * 100) : 0;
                    return `
                      <div style="display:flex;flex-direction:column;gap:6px">
                        <div style="display:flex;justify-content:space-between;font-size:13px">
                          <span style="font-weight:600">${esc(a.title)} ${a.is_timed ? '<span style="color:var(--ac);font-size:11px">[⏱️ Tính giờ]</span>' : ''}</span>
                          <span class="mono faint">${acCount}/${stats.totalStudents} (${pct}%)</span>
                        </div>
                        <div style="height:6px;background:var(--bg3);border-radius:3px;overflow:hidden">
                          <div style="width:${pct}%;height:100%;background:var(--ac);border-radius:3px"></div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : `
                <div style="padding:28px;text-align:center;color:var(--fg3);font-size:13px">
                  Chưa giao bài tập nào. Bấm sang tab <b>Bài tập & Kiểm tra</b> để giao bài.
                </div>
              `}
            </div>
          </div>
        </div>
      `;
    }

    // ==========================================
    // TAB 1: SINH VIÊN (KÈM DUYỆT YÊU CẦU & RESET MẬT KHẨU)
    // ==========================================
    else if (activeTab === 'students') {
      const pendingBox = pendingRequests.length ? `
        <div style="background:color-mix(in oklch, var(--wa) 12%, transparent);border:1px solid color-mix(in oklch, var(--wa) 40%, transparent);border-radius:12px;padding:16px 20px;display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-size:22px">🔔</span>
              <div>
                <b style="font-size:15px;color:var(--fg)">Có ${pendingRequests.length} sinh viên xin tham gia lớp học</b>
                <div class="faint" style="font-size:12.5px">Sinh viên nhập đúng mã lớp <code>${esc(c.class_code)}</code> và đang chờ Thầy phê duyệt</div>
              </div>
            </div>
            <button class="btn-primary" data-approve-all style="background:#059669;border-color:#059669;font-size:13px;padding:6px 14px">
              ✓ Duyệt tất cả (${pendingRequests.length})
            </button>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px">
            ${pendingRequests.map(r => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--bg2);border-radius:8px;border:1px solid var(--line);gap:10px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:12px">
                  <b class="mono" style="color:var(--ac);font-size:14px">${esc(r.username)}</b>
                  <span style="font-weight:600;font-size:13.5px">${esc(r.full_name || 'Chưa cập nhật tên')}</span>
                  <span class="faint" style="font-size:12px">Xin vào: ${fmtAgo(r.requested_at)}</span>
                </div>
                <div style="display:flex;gap:6px">
                  <button class="btn-ghost" data-approve-req="${r.id}" style="color:#16a34a;font-size:12.5px;padding:4px 10px;border-color:#16a34a44">
                    ✓ Duyệt
                  </button>
                  <button class="btn-ghost danger" data-reject-req="${r.id}" style="font-size:12.5px;padding:4px 10px">
                    ✕ Từ chối
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';

      tabContent = `
        <div style="display:flex;flex-direction:column;gap:18px">
          ${pendingBox}

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
            <div>
              <h3 style="margin:0;font-size:16.5px;font-weight:700">Danh sách Sinh viên chính thức (${students.length})</h3>
              <div class="faint" style="font-size:13px">Mã lớp để sinh viên xin vào: <b class="mono" style="color:var(--ac);font-size:14px">${esc(c.class_code)}</b></div>
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn-primary" data-import-students style="display:inline-flex;align-items:center;gap:6px">
                📥 Nhập danh sách lớp (Excel/CSV)
              </button>
            </div>
          </div>

          <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;overflow:hidden;box-shadow:var(--shadow)">
            <table class="adm-table" style="width:100%;border-collapse:collapse;font-size:13.5px">
              <thead>
                <tr style="background:var(--bg3);border-bottom:1px solid var(--line);color:var(--fg2);font-weight:600;text-align:left">
                  <th style="padding:12px 16px;width:50px">STT</th>
                  <th style="padding:12px 16px;width:140px">MSSV</th>
                  <th style="padding:12px 16px">Họ và Tên</th>
                  <th style="padding:12px 16px;text-align:center;width:100px">Đã giải</th>
                  <th style="padding:12px 16px;text-align:center;width:100px">Tổng nộp</th>
                  <th style="padding:12px 16px;text-align:center;width:130px">Hoạt động cuối</th>
                  <th style="padding:12px 16px;text-align:center;width:130px">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${students.length ? students.map((s, idx) => `
                  <tr style="border-bottom:1px solid var(--line)">
                    <td style="padding:12px 16px;color:var(--fg3)">${idx + 1}</td>
                    <td style="padding:12px 16px"><b class="mono" style="color:var(--ac)">${esc(s.username)}</b></td>
                    <td style="padding:12px 16px;font-weight:600">${esc(s.full_name || 'Chưa cập nhật')}</td>
                    <td style="padding:12px 16px;text-align:center"><b style="color:var(--ac);font-size:14px">${s.solved_count || 0}</b></td>
                    <td style="padding:12px 16px;text-align:center;color:var(--fg2)">${s.total_subs || 0}</td>
                    <td style="padding:12px 16px;text-align:center;color:var(--fg3);font-size:12.5px">${fmtAgo(s.last_seen)}</td>
                    <td style="padding:12px 16px;text-align:center">
                      <div style="display:inline-flex;align-items:center;gap:4px">
                        <button class="btn-ghost" data-reset-pwd="${s.id}" data-username="${esc(s.username)}" data-name="${esc(s.full_name || '')}" style="font-size:12px;padding:4px 8px;display:inline-flex;align-items:center;gap:4px" title="Đổi / Reset mật khẩu cho sinh viên">
                          🔑 Đổi MK
                        </button>
                        ${perms.manage ? `<button class="btn-ghost danger" data-remove-student="${s.id}" data-student-name="${esc(s.full_name || s.username)}" style="font-size:12px;padding:4px 8px;display:inline-flex;align-items:center;gap:4px" title="Gỡ sinh viên khỏi lớp">✕ Gỡ</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') : `
                  <tr><td colspan="7" style="padding:32px;text-align:center;color:var(--fg3)">Lớp chưa có sinh viên nào. Bấm nút <b>"Nhập danh sách lớp"</b> hoặc gửi Mã lớp <b>${esc(c.class_code)}</b> cho sinh viên xin vào.</td></tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // ==========================================
    // TAB 2: BÀI TẬP & BÀI KIỂM TRA TÍNH GIỜ
    // ==========================================
    else if (activeTab === 'assignments') {
      tabContent = `
        <div style="display:flex;flex-direction:column;gap:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
            <div>
              <h3 style="margin:0;font-size:16.5px;font-weight:700">Bài tập tuần & Bài kiểm tra tính giờ (${assignments.length})</h3>
              <div class="faint" style="font-size:13px">Giao khối bài tập từ Ngân hàng đề hoặc cài đặt thành Bài kiểm tra tính giờ</div>
            </div>
            <button class="btn-primary" data-new-assignment style="display:inline-flex;align-items:center;gap:6px">
              ➕ Giao bài tập / Tạo bài kiểm tra
            </button>
          </div>

          ${assignments.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(320px, 1fr));gap:16px">
              ${assignments.map(a => `
                <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:12px;box-shadow:var(--shadow)">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                    <div style="font-weight:700;font-size:16px;color:var(--fg)">${esc(a.title)}</div>
                    ${a.is_timed ? `
                      <span style="padding:3px 8px;border-radius:6px;background:color-mix(in oklch, var(--ac) 15%, transparent);color:var(--ac);font-size:12px;font-weight:700;border:1px solid var(--line)">
                        ⏱️ ${a.duration_minutes || 45}p
                      </span>
                    ` : `
                      <span style="padding:3px 8px;border-radius:6px;background:var(--bg3);color:var(--fg2);font-size:12px">
                        Tuần
                      </span>
                    `}
                  </div>

                  <div style="font-size:13px;color:var(--fg2)">
                    <span>Khối bài: <b>${esc(a.problem_set_id)}</b></span>
                  </div>

                  <div class="faint" style="font-size:12.5px">
                    ${a.is_timed ? `
                      <div>Mở đề: ${a.start_at ? new Date(a.start_at).toLocaleString('vi-VN') : 'Mở tự do'}</div>
                      <div>Đóng đề: ${a.end_at ? new Date(a.end_at).toLocaleString('vi-VN') : 'Không giới hạn'}</div>
                    ` : `
                      <div>Hạn nộp: ${a.deadline ? new Date(a.deadline).toLocaleDateString('vi-VN') : 'Không giới hạn'}</div>
                    `}
                  </div>

                  <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">
                    <a class="btn-ghost" href="/#/set/${encodeURIComponent(a.problem_set_id)}" target="_blank" style="font-size:13px">Xem khối bài →</a>
                    <div style="display:flex;align-items:center;gap:6px">
                      <span class="faint" style="font-size:12px">${a.hide_solutions ? '🔒 Khóa test' : 'Mở test'}</span>
                      ${perms.assist ? `<button class="btn-ghost" data-edit-assignment="${a.id}" style="font-size:12px;padding:3px 7px" title="Sửa bài giao">✏️ Sửa</button>` : ''}
                      ${perms.manage ? `<button class="btn-ghost danger" data-delete-assignment="${a.id}" data-assign-title="${esc(a.title)}" style="font-size:12px;padding:3px 7px" title="Xóa bài giao">🗑️ Xóa</button>` : ''}
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:36px;text-align:center;color:var(--fg3)">
              Chưa giao bài tập nào cho lớp. Bấm <b>"Giao bài tập / Tạo bài kiểm tra"</b> để bắt đầu.
            </div>
          `}
        </div>
      `;
    }

    // ==========================================
    // TAB 3: BẢNG ĐIỂM & HỒ SƠ MINH CHỨNG
    // ==========================================
    else if (activeTab === 'gradebook') {
      const q = gradeSearch.toLowerCase().trim();
      const filtered = students.filter(s =>
        !q ||
        s.username.toLowerCase().includes(q) ||
        (s.full_name && s.full_name.toLowerCase().includes(q))
      );

      tabContent = `
        <div style="display:flex;flex-direction:column;gap:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
            <div>
              <h3 style="margin:0;font-size:16.5px;font-weight:700">Bảng Tổng Hợp Kết Quả & Hồ Sơ Minh Chứng</h3>
              <div class="faint" style="font-size:13px">Xuất Excel báo cáo học phần và tải toàn bộ code sinh viên để lưu trữ kiểm định</div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <a class="btn-primary" href="/api/classes/${c.id}/export-gradebook" target="_blank" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none">
                📊 Xuất Bảng Điểm (.xlsx/.csv)
              </a>
              <a class="btn-primary" href="/api/classes/${c.id}/export-dossier" target="_blank" style="display:inline-flex;align-items:center;gap:6px;background:#059669;border-color:#059669;text-decoration:none">
                📦 Tải Hồ Sơ Minh Chứng (ZIP)
              </a>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <input class="ctl" data-grade-search placeholder="Tìm theo MSSV hoặc Họ tên…" value="${esc(gradeSearch)}" style="flex:1 1 240px;max-width:340px" />
            <span class="count" style="margin-left:auto">${filtered.length} / ${students.length} sinh viên</span>
          </div>

          <div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;overflow:hidden;box-shadow:var(--shadow)">
            <table class="adm-table" style="width:100%;border-collapse:collapse;font-size:13.5px">
              <thead>
                <tr style="background:var(--bg3);border-bottom:1px solid var(--line);color:var(--fg2);font-weight:600;text-align:left">
                  <th style="padding:12px 16px;width:50px">STT</th>
                  <th style="padding:12px 16px;width:140px">MSSV</th>
                  <th style="padding:12px 16px">Họ và Tên</th>
                  <th style="padding:12px 16px;text-align:center;width:110px">Bài đã giải</th>
                  <th style="padding:12px 16px;text-align:center;width:110px">Tổng nộp</th>
                  <th style="padding:12px 16px;width:170px">Tiến độ hoàn thành</th>
                  <th style="padding:12px 16px;text-align:center;width:120px">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length ? filtered.map((s, idx) => {
                  const solved = s.solved_count || 0;
                  const total = s.total_subs || 0;
                  const percent = total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0;
                  const statusBadge = solved > 0
                    ? `<span style="padding:3px 8px;border-radius:5px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:12px;font-weight:600">Đã nộp bài</span>`
                    : `<span style="padding:3px 8px;border-radius:5px;background:var(--bg3);color:var(--fg3);border:1px solid var(--line);font-size:12px">Chưa nộp</span>`;
                  return `
                    <tr style="border-bottom:1px solid var(--line)">
                      <td style="padding:12px 16px;color:var(--fg3)">${idx + 1}</td>
                      <td style="padding:12px 16px"><b class="mono" style="color:var(--ac)">${esc(s.username)}</b></td>
                      <td style="padding:12px 16px;font-weight:600">${esc(s.full_name || 'Chưa cập nhật')}</td>
                      <td style="padding:12px 16px;text-align:center"><b style="color:var(--ac);font-size:14px">${solved}</b></td>
                      <td style="padding:12px 16px;text-align:center;color:var(--fg2)">${total}</td>
                      <td style="padding:12px 16px">
                        <div style="display:flex;align-items:center;gap:8px">
                          <div style="flex:1;height:7px;background:var(--bg3);border-radius:4px;overflow:hidden">
                            <div style="width:${percent}%;height:100%;background:var(--ac);border-radius:4px"></div>
                          </div>
                          <span class="mono faint" style="font-size:11.5px;min-width:32px">${percent}%</span>
                        </div>
                      </td>
                      <td style="padding:12px 16px;text-align:center">${statusBadge}</td>
                    </tr>
                  `;
                }).join('') : `
                  <tr><td colspan="7" style="padding:32px;text-align:center;color:var(--fg3)">Không tìm thấy sinh viên nào phù hợp.</td></tr>
                `}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    // ==========================================
    // TAB 4: GOOGLE CLASSROOM
    // ==========================================
    else if (activeTab === 'google') {
      tabContent = `
        <div style="display:flex;flex-direction:column;gap:20px;max-width:700px">
          <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:16px">
            <h3 style="margin:0;font-size:17px;font-weight:700">Liên kết với Lớp trên Google Classroom</h3>
            <p class="faint" style="margin:0;font-size:13.5px">
              Khi sinh viên trong lớp hoàn thành bài tập trên MiniJudge, hệ thống sẽ tự động gọi Google Classroom API để đánh dấu <b>ĐÃ NỘP (Turned in)</b> và đính kèm minh chứng mã nguồn sang Google Classroom của Thầy.
            </p>

            ${googleStatus.connected ? `
              <div style="display:flex;flex-direction:column;gap:12px;padding:16px;background:var(--bg3);border-radius:10px">
                <div style="font-size:13.5px">Trạng thái Google: <b>Đã kết nối (${esc(googleStatus.email)})</b></div>
                <div style="display:flex;align-items:center;gap:10px">
                  <select class="ctl" data-google-course-select style="flex:1">
                    <option value="">-- Đang tải danh sách lớp từ Google Classroom... --</option>
                  </select>
                  <button class="btn-primary" data-save-google-link>Lưu liên kết</button>
                </div>
                ${c.google_course_id ? `
                  <div style="margin-top:14px;padding-top:14px;border-top:1px dashed var(--line);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
                    <div>
                      <div style="font-weight:600;font-size:14px">Đồng bộ danh sách sinh viên từ Google Classroom</div>
                      <div class="faint" style="font-size:12.5px">Hệ thống sẽ kéo email và họ tên sinh viên trong lớp Google về MiniJudge, tự động tạo tài khoản hoặc ghép vào lớp nếu đã có tài khoản.</div>
                    </div>
                    <button class="btn-primary" data-sync-google-students style="font-size:13px;display:inline-flex;align-items:center;gap:6px">
                      👥 Đồng bộ sinh viên từ Classroom
                    </button>
                  </div>
                ` : ''}
              </div>
            ` : `
              <div style="padding:16px;background:var(--bg3);border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:12px">
                <span style="font-size:13.5px">Bạn chưa kết nối tài khoản Google Classroom.</span>
                <button class="btn-primary" data-connect-google>Kết nối ngay</button>
              </div>
            `}
          </div>
        </div>
      `;
    }

    // ==========================================
    // TAB: BÀI NỘP CỦA SINH VIÊN TRONG LỚP (kết quả chấm, không có điểm số)
    // ==========================================
    if (activeTab === 'submissions') {
      const VERDICT_COLOR = { AC: 'var(--ac)', WA: 'var(--wa)', TLE: '#d97706', MLE: '#d97706', RE: '#dc2626', CE: '#7c3aed', IE: 'var(--fg3)' };
      const rows = classSubs === null
        ? '<div class="faint" style="padding:24px;text-align:center">Đang tải bài nộp…</div>'
        : classSubs.length
          ? classSubs.map((s) => `
            <button class="sub-row" data-open-sub="${s.id}" style="display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) 70px 90px 80px;gap:10px;align-items:center;width:100%;text-align:left;padding:10px 12px;border:0;border-top:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer;font-size:13.5px">
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${esc(s.full_name || s.username)}</b> <span class="mono faint">@${esc(s.username)}</span></span>
              <span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.problem_id)}</span>
              <b style="color:${VERDICT_COLOR[s.verdict] || 'var(--fg2)'}">${esc(s.verdict || '…')}</b>
              <span class="mono faint">${s.tests_passed ?? 0}/${s.test_count ?? 0} test</span>
              <span class="faint" style="font-size:12px">${fmtAgo(s.created_at)}</span>
            </button>`).join('')
          : '<div class="faint" style="padding:24px;text-align:center">Chưa có bài nộp nào khớp bộ lọc.</div>';
      tabContent = `
        <div style="display:flex;flex-direction:column;gap:14px">
          <form data-sub-filter-form style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input class="ctl" name="student" placeholder="Tìm sinh viên (MSSV / tên)" value="${esc(subFilter.student)}" style="flex:1;min-width:180px" />
            <input class="ctl" name="problem" placeholder="Mã bài" value="${esc(subFilter.problem)}" style="width:140px" />
            <select class="ctl" name="verdict" style="width:auto">
              ${['', 'AC', 'WA', 'TLE', 'MLE', 'RE', 'CE'].map((v) => `<option value="${v}" ${subFilter.verdict === v ? 'selected' : ''}>${v || 'Mọi kết quả'}</option>`).join('')}
            </select>
            <button class="btn-primary" type="submit">Lọc</button>
          </form>
          <p class="faint" style="margin:0;font-size:12.5px">Bài nộp và kết quả chấm của sinh viên trong lớp (100 bài gần nhất theo bộ lọc). Bấm vào một dòng để xem code và từng test.</p>
          <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;overflow:hidden">${rows}</div>
        </div>
      `;
    }

    // ==========================================
    // TAB 5: GIẢNG VIÊN (giảng viên chính + đồng quản trị)
    // ==========================================
    if (activeTab === 'teachers') {
      const row = (m) => `
        <div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)">
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:14px">${esc(m.full_name || m.username)}</div>
            <div class="faint" style="font-size:12.5px"><span class="mono">@${esc(m.username)}</span>${m.last_seen ? ` · ${fmtAgo(m.last_seen)}` : ''}</div>
          </div>
          ${m.is_owner
            ? '<span style="padding:2px 9px;border-radius:6px;font-size:12px;font-weight:600;border:1px solid var(--ac);color:var(--ac)">Giảng viên chính</span>'
            : `<span style="padding:2px 9px;border-radius:6px;font-size:12px;font-weight:600;border:1px solid var(--line2);color:var(--fg2)">${m.kind === 'ta' ? `Trợ giảng${m.role === 'student' ? ' · SV' : ''}` : 'Đồng quản trị'}</span>
               ${m.status === 'pending' ? '<span style="padding:2px 9px;border-radius:6px;font-size:12px;font-weight:600;border:1px dashed #d97706;color:#d97706">Chờ đồng ý</span>' : ''}
               ${(m.kind === 'co' ? perms.editCo : perms.editTa) || m.username === ctx.me?.username ? `<button class="btn-ghost" data-remove-comanager="${m.id}" data-name="${esc(m.full_name || m.username)}" style="height:30px;padding:0 10px;font-size:12.5px;color:var(--wa)">${m.username === ctx.me?.username ? 'Rời lớp' : m.status === 'pending' ? 'Hủy lời mời' : 'Gỡ'}</button>` : ''}`}
        </div>`;
      tabContent = `
        <div style="display:flex;flex-direction:column;gap:20px;max-width:700px">
          <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:6px">
            <h3 style="margin:0;font-size:17px;font-weight:700">Giảng viên & trợ giảng</h3>
            <p class="faint" style="margin:0 0 6px;font-size:13.5px"><b>Đồng quản trị</b> (giảng viên, phải bấm đồng ý lời mời): quyền như giảng viên chính, trừ xóa lớp và mời/gỡ đồng quản trị. <b>Trợ giảng</b> (giảng viên hoặc sinh viên, kể cả lớp trưởng): xem bài nộp và kết quả, duyệt sinh viên, giao bài — không xem điểm số. Không ai xem được lớp khác.</p>
            ${managers.map(row).join('')}
          </div>
          ${perms.editCo || perms.editTa ? `
            <form data-add-comanager-form style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:18px 22px;display:flex;flex-direction:column;gap:10px">
              <b style="font-size:14px">Thêm người phụ trách lớp</b>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <input class="ctl" name="username" placeholder="Tên đăng nhập" autocomplete="off" style="flex:1;min-width:200px" />
                <select class="ctl" name="kind" style="width:auto">
                  <option value="ta">Trợ giảng</option>
                  ${perms.editCo ? '<option value="co">Mời đồng quản trị</option>' : ''}
                </select>
                <button class="btn-primary" type="submit">Thêm</button>
              </div>
              <span class="faint" style="font-size:12.5px">Đồng quản trị phải là tài khoản Giảng viên và chỉ có quyền sau khi bấm Đồng ý. Trợ giảng có hiệu lực ngay, vai trò tài khoản giữ nguyên.</span>
            </form>` : '<p class="faint" style="margin:0;font-size:13px">Chỉ giảng viên chính (và đồng quản trị, với trợ giảng) mới phân quyền được.</p>'}
          ${currentClass.myRole === 'owner' && managers.filter(m => m.kind === 'co' && m.status === 'active' && !m.is_owner).length ? `
            <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:18px 22px;display:flex;flex-direction:column;gap:10px">
              <b style="font-size:14px">Chuyển giao quyền sở hữu lớp</b>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                <select class="ctl" data-transfer-target style="flex:1;min-width:200px">
                  ${managers.filter(m => m.kind === 'co' && m.status === 'active' && !m.is_owner).map(m => `<option value="${m.id}">${esc(m.full_name || m.username)} (@${esc(m.username)})</option>`).join('')}
                </select>
                <button class="btn-ghost danger" data-transfer-ownership style="height:36px;padding:0 14px;font-size:13px;font-weight:600">🔄 Chuyển giao</button>
              </div>
              <span class="faint" style="font-size:12.5px">Bạn sẽ chuyển quyền Giảng viên chính cho người nhận và trở thành Đồng quản trị. Chỉ chuyển cho đồng quản trị đang hoạt động trong lớp.</span>
            </div>` : ''}
        </div>
      `;
    }

    ctx.page.innerHTML = `
      <div style="display:flex;flex-direction:column">
        ${tabsHeader}
        ${tabContent}
      </div>
    `;

    // Tải danh sách lớp Google nếu đang ở tab Google
    if (activeTab === 'google' && googleStatus.connected) {
      loadGoogleCourses(c.google_course_id);
    }
  }

  // Tải danh sách Google Courses
  async function loadGoogleCourses(selectedCourseId) {
    const sel = ctx.page.querySelector('[data-google-course-select]');
    if (!sel) return;
    try {
      const courses = await api('/api/classroom/google-courses');
      if (!courses.length) {
        sel.innerHTML = '<option value="">Không tìm thấy lớp học nào trên Google Classroom</option>';
        return;
      }
      sel.innerHTML = `
        <option value="">-- Chọn lớp Google Classroom để gắn kết --</option>
        ${courses.map(crs => `
          <option value="${esc(crs.id)}" ${crs.id === selectedCourseId ? 'selected' : ''}>
            ${esc(crs.name)} ${crs.section ? `(${esc(crs.section)})` : ''}
          </option>
        `).join('')}
      `;
    } catch (err) {
      sel.innerHTML = `<option value="">Lỗi: ${esc(err.message)}</option>`;
    }
  }

  // ==========================================
  // XỬ LÝ SỰ KIỆN CLICK & TƯƠNG TÁC
  // ==========================================
  const handleClick = async (e) => {
    const t = e.target;

    // Chuyển Tab
    const tabBtn = t.closest('[data-tab]');
    if (tabBtn) {
      activeTab = tabBtn.dataset.tab;
      draw();
      if (activeTab === 'submissions' && classSubs === null) loadClassSubs();
      return;
    }

    // Trả lời lời mời đồng quản trị
    const inviteBtn = t.closest('[data-invite-accept],[data-invite-decline]');
    if (inviteBtn) {
      const accept = inviteBtn.hasAttribute('data-invite-accept');
      const id = inviteBtn.dataset.inviteAccept || inviteBtn.dataset.inviteDecline;
      try {
        await api(`/api/classes/${id}/invite/${accept ? 'accept' : 'decline'}`, { method: 'POST' });
        toast(accept ? 'Đã nhận làm đồng quản trị' : 'Đã từ chối lời mời');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Xem chi tiết một bài nộp
    const subBtn = t.closest('[data-open-sub]');
    if (subBtn) {
      showSubmission(subBtn.dataset.openSub);
      return;
    }
    if (t.closest('[data-close-sub]') || t.classList.contains('sub-overlay')) {
      document.querySelector('.sub-overlay')?.remove();
      return;
    }

    // Gỡ đồng quản trị
    const rmBtn = t.closest('[data-remove-comanager]');
    if (rmBtn) {
      const ok = await confirmDialog({
        title: 'Gỡ người phụ trách lớp?',
        body: `${rmBtn.dataset.name} sẽ không còn quản lý lớp này nữa.`,
        cta: 'Gỡ',
      });
      if (!ok) return;
      try {
        const res = await api(`/api/classes/${currentClass.classroom.id}/co-managers/${rmBtn.dataset.removeComanager}`, { method: 'DELETE' });
        currentClass.managers = res.managers;
        toast('Đã gỡ');
        draw();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Kết nối Google Classroom
    if (t.closest('[data-connect-google]')) {
      try {
        const { url } = await api('/api/classroom/auth-url');
        location.href = url;
      } catch (err) {
        toast(`Lỗi tạo link kết nối: ${err.message}`);
      }
      return;
    }

    // Ngắt kết nối Google Classroom
    if (t.closest('[data-disconnect-google]')) {
      const ok = await confirmDialog({
        title: 'Ngắt kết nối Google Classroom?',
        body: 'Hệ thống sẽ ngừng tự động đồng bộ bài nộp lên Google Classroom cho đến khi bạn kết nối lại.',
        cta: 'Ngắt kết nối'
      });
      if (!ok) return;
      await api('/api/classroom/disconnect', { method: 'DELETE' });
      toast('Đã ngắt kết nối Google Classroom');
      loadData();
      return;
    }

    // Nhập lớp từ Google Classroom
    if (t.closest('[data-import-google-class]')) {
      showImportGoogleClassModal();
      return;
    }

    // Tạo lớp học mới
    if (t.closest('[data-new-class]')) {
      showNewClassModal();
      return;
    }

    // Xóa lớp học
    const delBtn = t.closest('[data-delete-class]');
    if (delBtn) {
      const delId = delBtn.dataset.deleteClass;
      const ok = await confirmDialog({
        title: 'Xóa lớp học này?',
        body: 'Mọi phân công bài tập và liên kết sinh viên trong lớp này sẽ bị xóa. Dữ liệu bài nộp độc lập của sinh viên vẫn được giữ lại.',
        cta: 'Xóa lớp'
      });
      if (!ok) return;
      await api(`/api/classes/${delId}`, { method: 'DELETE' });
      toast('Đã xóa lớp học');
      loadData();
      return;
    }

    // Nhập danh sách sinh viên
    if (t.closest('[data-import-students]')) {
      showImportModal();
      return;
    }

    // Giao bài tập / Tạo bài kiểm tra
    if (t.closest('[data-new-assignment]')) {
      showNewAssignmentModal();
      return;
    }

    // Đồng bộ sinh viên từ Google Classroom
    if (t.closest('[data-sync-google-students]')) {
      const classId = getClassId();
      if (!classId) return;
      const btn = t.closest('[data-sync-google-students]');
      btn.disabled = true;
      btn.textContent = 'Đang đồng bộ...';
      try {
        const res = await api(`/api/classes/${classId}/sync-google-students`, { method: 'POST' });
        toast(res.message || 'Đã đồng bộ sinh viên thành công!');
        await loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
        btn.disabled = false;
        btn.textContent = '👥 Đồng bộ sinh viên từ Classroom';
      }
      return;
    }

    // Lưu liên kết Google Classroom
    if (t.closest('[data-save-google-link]')) {
      const sel = ctx.page.querySelector('[data-google-course-select]');
      const googleCourseId = sel?.value || '';
      const c = currentClass.classroom;
      await api(`/api/classes/${c.id}/google-link`, {
        method: 'PATCH',
        body: { googleCourseId }
      });
      toast('Đã lưu liên kết Google Classroom');
      loadData();
      return;
    }

    // Duyệt 1 sinh viên xin vào lớp
    const approveBtn = t.closest('[data-approve-req]');
    if (approveBtn) {
      const uId = approveBtn.dataset.approveReq;
      const c = currentClass.classroom;
      try {
        await api(`/api/classes/${c.id}/requests/${uId}/approve`, { method: 'POST' });
        toast('Đã duyệt sinh viên vào lớp!');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Duyệt tất cả yêu cầu xin vào lớp
    if (t.closest('[data-approve-all]')) {
      const c = currentClass.classroom;
      try {
        const res = await api(`/api/classes/${c.id}/requests/approve-all`, { method: 'POST' });
        toast(`Đã duyệt thành công ${res.count} sinh viên vào lớp!`);
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Từ chối sinh viên xin vào lớp
    const rejectBtn = t.closest('[data-reject-req]');
    if (rejectBtn) {
      const uId = rejectBtn.dataset.rejectReq;
      const c = currentClass.classroom;
      try {
        await api(`/api/classes/${c.id}/requests/${uId}/reject`, { method: 'POST' });
        toast('Đã từ chối yêu cầu.');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Mở modal Reset Mật Khẩu
    const resetBtn = t.closest('[data-reset-pwd]');
    if (resetBtn) {
      const uId = resetBtn.dataset.resetPwd;
      const username = resetBtn.dataset.username;
      const fullName = resetBtn.dataset.name;
      showResetPasswordModal({ id: uId, username, full_name: fullName });
      return;
    }

    // Gỡ sinh viên khỏi lớp
    const removeStudentBtn = t.closest('[data-remove-student]');
    if (removeStudentBtn) {
      const studentId = removeStudentBtn.dataset.removeStudent;
      const studentName = removeStudentBtn.dataset.studentName || 'Sinh viên này';
      const ok = await confirmDialog({
        title: 'Gỡ sinh viên khỏi lớp?',
        body: `${studentName} sẽ bị gỡ khỏi danh sách lớp. Các bài nộp cá nhân của sinh viên không bị xóa.`,
        cta: 'Gỡ khỏi lớp',
      });
      if (!ok) return;
      try {
        await api(`/api/classes/${currentClass.classroom.id}/students/${studentId}`, { method: 'DELETE' });
        toast('Đã gỡ sinh viên khỏi lớp');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Xóa bài đã giao
    const deleteAssignBtn = t.closest('[data-delete-assignment]');
    if (deleteAssignBtn) {
      const assignId = deleteAssignBtn.dataset.deleteAssignment;
      const assignTitle = deleteAssignBtn.dataset.assignTitle || 'Bài tập';
      const ok = await confirmDialog({
        title: 'Xóa bài đã giao?',
        body: `Bài "${assignTitle}" sẽ bị xóa khỏi lớp. Sinh viên sẽ không còn thấy bài này trong danh sách bài giao.`,
        cta: 'Xóa bài',
      });
      if (!ok) return;
      try {
        await api(`/api/classes/${currentClass.classroom.id}/assignments/${assignId}`, { method: 'DELETE' });
        toast('Đã xóa bài giao');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Sửa bài đã giao
    const editAssignBtn = t.closest('[data-edit-assignment]');
    if (editAssignBtn) {
      const assignId = Number(editAssignBtn.dataset.editAssignment);
      const assign = currentClass.assignments?.find(a => a.id === assignId);
      if (assign) showEditAssignmentModal(assign);
      return;
    }

    // Chuyển giao quyền sở hữu lớp
    if (t.closest('[data-transfer-ownership]')) {
      const sel = ctx.page.querySelector('[data-transfer-target]');
      const targetId = sel?.value;
      if (!targetId) return toast('Chưa chọn người nhận chuyển giao');
      const targetName = sel.options[sel.selectedIndex]?.textContent || '';
      const ok = await confirmDialog({
        title: 'Chuyển giao quyền sở hữu lớp?',
        body: `Bạn sẽ chuyển quyền Giảng viên chính của lớp này cho ${targetName.trim()}. Bạn sẽ tiếp tục là Đồng quản trị của lớp.`,
        cta: 'Chuyển giao',
      });
      if (!ok) return;
      try {
        await api(`/api/classes/${currentClass.classroom.id}/transfer`, {
          method: 'POST',
          body: { targetUserId: Number(targetId) }
        });
        toast('Đã chuyển giao quyền sở hữu lớp thành công!');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }
  };

  const handleInput = (e) => {
    if (e.target.matches('[data-grade-search]')) {
      gradeSearch = e.target.value;
      draw();
    }
  };

  ctx.page.addEventListener('click', handleClick);
  let subsLoading = false;
  async function loadClassSubs() {
    if (subsLoading) return;
    subsLoading = true;
    const q = new URLSearchParams(Object.entries(subFilter).filter(([, v]) => v));
    try {
      classSubs = await api(`/api/classes/${currentClass.classroom.id}/submissions?${q}`);
    } catch (err) {
      classSubs = [];
      toast(`Lỗi: ${err.message}`);
    }
    subsLoading = false;
    if (activeTab === 'submissions') draw();
  }

  async function showSubmission(id) {
    let s;
    try {
      s = await api(`/api/classes/${currentClass.classroom.id}/submissions/${id}`);
    } catch (err) {
      return toast(`Lỗi: ${err.message}`);
    }
    const tests = (s.tests || []).map((x, i) => `<span title="Test ${i + 1}" style="display:inline-block;min-width:34px;padding:2px 6px;margin:2px;border-radius:6px;font-size:11.5px;font-weight:700;text-align:center;background:var(--bg3);color:${x.verdict === 'AC' ? 'var(--ac)' : 'var(--wa)'}">${i + 1}·${esc(x.verdict || '')}</span>`).join('');
    const el = document.createElement('div');
    el.className = 'overlay sub-overlay';
    el.innerHTML = `
      <div class="dialog" style="width:min(820px,95vw);max-height:90vh;overflow:auto;padding:22px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
          <div>
            <b style="font-size:16px">${esc(s.full_name || s.username)}</b> <span class="mono faint">@${esc(s.username)}</span>
            <div class="faint" style="font-size:13px"><span class="mono">${esc(s.problem_id)}</span> · ${esc(s.lang)} · <b>${esc(s.verdict || '')}</b> · ${s.tests_passed ?? 0}/${s.test_count ?? 0} test · ${s.time_ms ?? 0} ms · ${fmtAgo(s.created_at)}</div>
          </div>
          <button class="btn-ghost" data-close-sub style="height:32px;padding:0 12px">Đóng</button>
        </div>
        ${tests ? `<div>${tests}</div>` : ''}
        ${s.compile_log ? `<pre class="mono" style="margin:0;padding:10px;border-radius:8px;background:var(--bg3);white-space:pre-wrap;font-size:12px;max-height:160px;overflow:auto">${esc(s.compile_log)}</pre>` : ''}
        <pre class="mono" style="margin:0;padding:12px;border-radius:8px;background:var(--bg3);white-space:pre;overflow:auto;font-size:12.5px;max-height:55vh">${esc(s.source || '')}</pre>
      </div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (ev) => {
      if (ev.target === el || ev.target.closest('[data-close-sub]')) el.remove();
    });
  }

  ctx.page.addEventListener('submit', async (e) => {
    const subForm = e.target.closest('[data-sub-filter-form]');
    if (subForm) {
      e.preventDefault();
      subFilter = { student: subForm.student.value.trim(), problem: subForm.problem.value.trim(), verdict: subForm.verdict.value };
      classSubs = null;
      draw();
      loadClassSubs();
      return;
    }
    const form = e.target.closest('[data-add-comanager-form]');
    if (!form) return;
    e.preventDefault();
    const username = form.username.value.trim();
    const kind = form.kind.value;
    if (!username) return;
    try {
      const res = await api(`/api/classes/${currentClass.classroom.id}/co-managers`, { method: 'POST', body: { username, kind } });
      currentClass.managers = res.managers;
      toast(kind === 'ta' ? 'Đã giao trợ giảng' : res.invited ? 'Đã gửi lời mời — chờ giảng viên đó đồng ý' : 'Đã cập nhật');
      draw();
    } catch (err) {
      toast(`Lỗi: ${err.message}`);
    }
  });
  ctx.page.addEventListener('input', handleInput);
  ctx.actions()?.addEventListener('click', handleClick);

  // Modal Nhập lớp từ Google Classroom
  async function showImportGoogleClassModal() {
    let courses = [];
    try {
      courses = await api('/api/classroom/google-courses');
    } catch (err) {
      return toast(`Lỗi tải danh sách lớp từ Google: ${err.message}`);
    }

    if (!courses.length) {
      return toast('Không tìm thấy lớp học nào trên Google Classroom của bạn.');
    }

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(600px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:24px">🌐</span>
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:700">Lớp học trên Google Classroom của bạn</h3>
            <div class="faint" style="font-size:13px">Chọn lớp để nhập thành lớp mới trên MiniJudge hoặc kết nối dữ liệu</div>
          </div>
        </div>
        
        <div style="display:flex;flex-direction:column;gap:12px;max-height:420px;overflow-y:auto">
          ${courses.map(crs => {
            const alreadyLinked = classes.find(c => c.google_course_id === crs.id);
            return `
              <div style="border:1px solid var(--line);border-radius:10px;padding:14px 16px;background:var(--bg3);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                <div>
                  <div style="font-weight:700;font-size:15px;color:var(--fg)">${esc(crs.name)}</div>
                  <div class="faint" style="font-size:12.5px">${esc(crs.section || 'Chưa có phân ban')} · Mã tham gia: <code>${esc(crs.enrollmentCode || '—')}</code></div>
                  ${alreadyLinked ? `<div style="font-size:12px;color:#16a34a;font-weight:600;margin-top:2px">✓ Đã liên kết với lớp "${esc(alreadyLinked.name)}"</div>` : ''}
                </div>
                <div style="display:flex;gap:6px">
                  ${alreadyLinked ? `
                    <span style="padding:4px 8px;border-radius:6px;background:#16a34a18;color:#16a34a;font-size:12px;font-weight:600">Đã nhập</span>
                  ` : `
                    <button class="btn-primary" data-import-this-course="${esc(crs.id)}" data-course-name="${esc(crs.name)}" data-course-section="${esc(crs.section || '')}" style="font-size:13px;padding:6px 14px">
                      ➕ Nhập vào MiniJudge
                    </button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button class="btn-ghost" data-cancel>Đóng</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();

    overlay.querySelectorAll('[data-import-this-course]').forEach(btn => {
      btn.onclick = async () => {
        const googleCourseId = btn.dataset.importThisCourse;
        const name = btn.dataset.courseName;
        const subject = btn.dataset.courseSection || 'KTLT';
        btn.disabled = true;
        btn.textContent = 'Đang nhập...';

        try {
          await api('/api/classes', {
            method: 'POST',
            body: {
              name,
              subject,
              semester: 'HK1 2026-2027',
              googleCourseId
            }
          });
          toast(`Đã nhập thành công lớp "${name}" vào MiniJudge!`);
          overlay.remove();
          loadData();
        } catch (err) {
          toast(`Lỗi: ${err.message}`);
          btn.disabled = false;
          btn.textContent = '➕ Nhập vào MiniJudge';
        }
      };
    });
  }

  // Modal Tạo lớp học mới
  function showNewClassModal() {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(500px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Tạo Lớp Học Mới</h3>
        
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tên lớp học *</label>
            <input class="ctl" data-class-name placeholder="VD: Kỹ Thuật Lập Trình - K68 - Nhóm 01" style="width:100%" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div>
              <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Môn học</label>
              <input class="ctl" data-class-subject placeholder="VD: KTLT hoặc DSA" style="width:100%" />
            </div>
            <div>
              <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Học kỳ</label>
              <input class="ctl" data-class-semester placeholder="VD: HK1 2026-2027" style="width:100%" />
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
          <button class="btn-ghost" data-cancel>Hủy</button>
          <button class="btn-primary" data-save>Tạo lớp</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();
    overlay.querySelector('[data-save]').onclick = async () => {
      const name = overlay.querySelector('[data-class-name]').value.trim();
      const subject = overlay.querySelector('[data-class-subject]').value.trim();
      const semester = overlay.querySelector('[data-class-semester]').value.trim();
      if (!name) return toast('Vui lòng nhập tên lớp học');

      try {
        await api('/api/classes', {
          method: 'POST',
          body: { name, subject, semester }
        });
        toast('Tạo lớp học thành công!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    };
  }

  // Modal Nhập danh sách sinh viên & Mật khẩu mặc định
  function showImportModal() {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(580px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Nhập Danh Sách Sinh Viên & Cấp Mật Khẩu</h3>
        
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">
              Dán danh sách MSSV (hoặc MSSV, Họ tên, Ngày sinh):
            </label>
            <textarea class="ctl" data-import-text rows="8" placeholder="Mỗi sinh viên 1 dòng. Hỗ trợ định dạng copy từ Excel:&#10;5951071001   Nguyễn Văn An   15/08/2005&#10;5951071002   Trần Thị Bình   20/11/2005&#10;Hoặc chỉ cần danh sách MSSV:&#10;5951071003&#10;5951071004" style="width:100%;font-family:monospace;font-size:13px;resize:vertical"></textarea>
          </div>

          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Quy chuẩn Mật khẩu mặc định cấp cho sinh viên:</label>
            <div style="display:flex;flex-direction:column;gap:8px">
              <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                <input type="radio" name="pwd-pattern" value="dob" checked />
                <span>🎂 <b>Theo ngày sinh ddmmyyyy</b> (VD: sinh 15/08/2005 → mật khẩu: <code>15082005</code>)</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                <input type="radio" name="pwd-pattern" value="mssv" />
                <span>🆔 <b>Trùng với MSSV</b> (VD: MSSV <code>5951071001</code> → mật khẩu: <code>5951071001</code>)</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                <input type="radio" name="pwd-pattern" value="custom" />
                <span>🔑 <b>Mật khẩu chung tự chọn:</b></span>
                <input class="ctl" data-custom-pwd placeholder="VD: KTLT@2026" style="width:140px;height:28px;font-size:12px;padding:2px 8px" />
              </label>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button class="btn-ghost" data-cancel>Hủy</button>
          <button class="btn-primary" data-do-import>Tiến hành cấp tài khoản</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();
    overlay.querySelector('[data-do-import]').onclick = async () => {
      const rawText = overlay.querySelector('[data-import-text]').value.trim();
      if (!rawText) return toast('Vui lòng dán danh sách sinh viên');

      const pattern = overlay.querySelector('input[name="pwd-pattern"]:checked').value;
      const customPassword = overlay.querySelector('[data-custom-pwd]').value.trim();

      const lines = rawText.split('\n');
      const students = [];

      for (const line of lines) {
        const parts = line.split(/[\t,;]+/).map(p => p.trim()).filter(Boolean);
        if (!parts.length) continue;

        let mssv = '';
        let fullName = '';
        let dob = '';

        if (parts.length === 1) {
          mssv = parts[0];
        } else if (parts.length === 2) {
          mssv = parts[0];
          fullName = parts[1];
        } else {
          mssv = parts[0];
          fullName = parts[1];
          dob = parts[2];
        }

        if (mssv) {
          students.push({ mssv, fullName, dob });
        }
      }

      if (!students.length) return toast('Không tìm thấy MSSV hợp lệ nào');

      try {
        const res = await api(`/api/classes/${currentClass.classroom.id}/students/import`, {
          method: 'POST',
          body: { students, passwordPattern: pattern, customPassword }
        });

        toast(`Thành công! Đã cấp mới ${res.createdCount} và liên kết ${students.length} sinh viên vào lớp.`);
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    };
  }

  // Modal Reset Mật Khẩu Sinh Viên
  function showResetPasswordModal(student) {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(480px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:24px">🔑</span>
          <div>
            <h3 style="margin:0;font-size:17.5px;font-weight:700">Đổi / Reset Mật Khẩu</h3>
            <div class="faint" style="font-size:13px">Sinh viên: <b>${esc(student.full_name || student.username)}</b> (${esc(student.username)})</div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px">
          <label style="font-size:13px;font-weight:600">Chọn phương thức cấp lại mật khẩu:</label>
          <div style="display:flex;flex-direction:column;gap:10px">
            <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
              <input type="radio" name="reset-type" value="dob" checked />
              <span>🎂 <b>Theo ngày sinh</b>:</span>
              <input class="ctl" data-reset-dob placeholder="VD: 15/08/2005" style="width:130px;height:28px;font-size:12px;padding:2px 8px" />
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
              <input type="radio" name="reset-type" value="mssv" />
              <span>🆔 <b>Trùng với MSSV</b> (<code>${esc(student.username)}</code>)</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
              <input type="radio" name="reset-type" value="custom" />
              <span>🔑 <b>Mật khẩu mới do Thầy gõ:</b></span>
              <input class="ctl" data-reset-custom placeholder="VD: KTLT@123" style="width:130px;height:28px;font-size:12px;padding:2px 8px" />
            </label>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button class="btn-ghost" data-cancel>Hủy</button>
          <button class="btn-primary" data-confirm-reset>Xác nhận đổi mật khẩu</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();
    overlay.querySelector('[data-confirm-reset]').onclick = async () => {
      const pattern = overlay.querySelector('input[name="reset-type"]:checked').value;
      const dob = overlay.querySelector('[data-reset-dob]').value.trim();
      const customPassword = overlay.querySelector('[data-reset-custom]').value.trim();

      try {
        const res = await api(`/api/classes/${currentClass.classroom.id}/students/${student.id}/reset-password`, {
          method: 'POST',
          body: { pattern, dob, customPassword }
        });
        toast(`Đã reset mật khẩu thành công! Mật khẩu mới: ${res.newPassword}`);
        overlay.remove();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    };
  }

  // Modal Giao bài tập mới / Tạo bài kiểm tra tính giờ
  async function showNewAssignmentModal() {
    let sets = [];
    try {
      sets = await api(`/api/classes/${currentClass.classroom.id}/assignable-sets`);
    } catch {
      sets = [];
    }
    const setList = Array.isArray(sets) ? sets : (sets.sets || []);

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(540px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Giao Bài Tập Tuần / Tạo Bài Kiểm Tra</h3>
        
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tên bài thực hành / Tiêu đề kiểm tra *</label>
            <input class="ctl" data-assign-title placeholder="VD: Kiểm tra 45 phút - Con trỏ & Cấp phát động" style="width:100%" />
          </div>

          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Chọn Khối bài tập từ Ngân hàng đề *</label>
            <select class="ctl" data-assign-set style="width:100%">
              <option value="">-- Chọn khối bài tập --</option>
              ${setList.map(s => `
                <option value="${esc(s.id)}">${esc(s.title)} (${s.problem_count || s.problems?.length || 0} bài)</option>
              `).join('')}
            </select>
          </div>

          <!-- TÙY CHỌN BÀI KIỂM TRA TÍNH GIỜ -->
          <div style="border:1px solid var(--line);border-radius:10px;padding:14px;background:var(--bg3);display:flex;flex-direction:column;gap:12px">
            <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;cursor:pointer">
              <input type="checkbox" data-is-timed />
              <span>⏱️ Đây là Bài kiểm tra tính giờ</span>
            </label>

            <div data-timed-options style="display:none;flex-direction:column;gap:10px;padding-top:4px;border-top:1px dashed var(--line)">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                <div>
                  <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px">Thời lượng làm bài (phút)</label>
                  <input class="ctl" type="number" data-duration value="45" min="5" max="300" style="width:100%" />
                </div>
                <div>
                  <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px">Khóa xem test case</label>
                  <select class="ctl" data-hide-solutions style="width:100%">
                    <option value="1" selected>Khóa test case (Chỉ hiện kết quả AC/WA)</option>
                    <option value="0">Mở test case cho sinh viên xem</option>
                  </select>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                <div>
                  <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px">Giờ mở đề (Tùy chọn)</label>
                  <input class="ctl" type="datetime-local" data-start-at style="width:100%" />
                </div>
                <div>
                  <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px">Giờ đóng đề (Tùy chọn)</label>
                  <input class="ctl" type="datetime-local" data-end-at style="width:100%" />
                </div>
              </div>
            </div>
          </div>

          <div data-deadline-box>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Hạn nộp bài tập tuần (Deadline)</label>
            <input class="ctl" type="date" data-assign-deadline style="width:100%" />
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
          <button class="btn-ghost" data-cancel>Hủy</button>
          <button class="btn-primary" data-save-assign>Giao bài</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const timedCheckbox = overlay.querySelector('[data-is-timed]');
    const timedOptions = overlay.querySelector('[data-timed-options]');
    const deadlineBox = overlay.querySelector('[data-deadline-box]');

    timedCheckbox.onchange = () => {
      timedOptions.style.display = timedCheckbox.checked ? 'flex' : 'none';
      deadlineBox.style.display = timedCheckbox.checked ? 'none' : 'block';
    };

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();
    overlay.querySelector('[data-save-assign]').onclick = async () => {
      const title = overlay.querySelector('[data-assign-title]').value.trim();
      const problemSetId = overlay.querySelector('[data-assign-set]').value;
      const isTimed = timedCheckbox.checked;
      const durationMinutes = Number(overlay.querySelector('[data-duration]').value) || 45;
      const hideSolutions = overlay.querySelector('[data-hide-solutions]').value === '1';

      const startAtVal = overlay.querySelector('[data-start-at]').value;
      const endAtVal = overlay.querySelector('[data-end-at]').value;
      const deadlineVal = overlay.querySelector('[data-assign-deadline]').value;

      const startAt = startAtVal ? new Date(startAtVal).getTime() : null;
      const endAt = endAtVal ? new Date(endAtVal).getTime() : null;
      const deadline = (!isTimed && deadlineVal) ? new Date(deadlineVal).getTime() + (24 * 3600 * 1000 - 1000) : null;

      if (!title || !problemSetId) return toast('Vui lòng nhập tiêu đề và chọn khối bài tập');

      try {
        await api(`/api/classes/${currentClass.classroom.id}/assignments`, {
          method: 'POST',
          body: {
            title,
            problemSetId,
            deadline,
            isTimed,
            durationMinutes,
            startAt,
            endAt,
            hideSolutions
          }
        });
        toast('Giao bài tập thành công!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    };
  }

  // Modal Sửa bài đã giao
  async function showEditAssignmentModal(assign) {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';

    const fmtDt = (ts) => ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    const fmtDateOnly = (ts) => ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';

    const startVal = fmtDt(assign.start_at);
    const endVal = fmtDt(assign.end_at);
    const deadlineVal = fmtDateOnly(assign.deadline);

    overlay.innerHTML = `
      <div class="dialog" style="width:min(540px, 95vw);padding:24px;border-radius:14px;background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Sửa Bài Giao: ${esc(assign.title)}</h3>
        
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tên bài thực hành / Tiêu đề kiểm tra *</label>
            <input class="ctl" data-edit-title value="${esc(assign.title)}" style="width:100%" />
          </div>

          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Khối bài tập</label>
            <input class="ctl" value="${esc(assign.problem_set_id)}" disabled style="width:100%;opacity:0.7" />
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
            <input type="checkbox" data-edit-timed ${assign.is_timed ? 'checked' : ''} />
            <span>⏱️ <b>Đây là Bài kiểm tra tính giờ</b></span>
          </label>

          <div data-edit-timed-options style="display:${assign.is_timed ? 'flex' : 'none'};flex-direction:column;gap:12px;background:var(--bg3);padding:14px;border-radius:8px;border:1px solid var(--line)">
            <div>
              <label style="font-size:12.5px;font-weight:600;display:block;margin-bottom:4px">Thời lượng làm bài (phút):</label>
              <input class="ctl" type="number" data-edit-duration min="5" max="300" value="${assign.duration_minutes || 45}" style="width:100px" />
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
              <div>
                <label style="font-size:12.5px;font-weight:600;display:block;margin-bottom:4px">Thời điểm mở đề:</label>
                <input class="ctl" type="datetime-local" data-edit-start value="${startVal}" style="width:100%" />
              </div>
              <div>
                <label style="font-size:12.5px;font-weight:600;display:block;margin-bottom:4px">Thời điểm đóng đề:</label>
                <input class="ctl" type="datetime-local" data-edit-end value="${endVal}" style="width:100%" />
              </div>
            </div>
          </div>

          <div data-edit-deadline-box style="display:${assign.is_timed ? 'none' : 'block'}">
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Hạn chót nộp bài (Deadline):</label>
            <input class="ctl" type="date" data-edit-deadline value="${deadlineVal}" style="width:100%" />
          </div>

          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Chế độ hiển thị Test Case</label>
            <select class="ctl" data-edit-hide-solutions style="width:100%">
              <option value="1" ${assign.hide_solutions ? 'selected' : ''}>🔒 Ẩn kết quả chi tiết & test ẩn</option>
              <option value="0" ${!assign.hide_solutions ? 'selected' : ''}>🔓 Mở toàn bộ test case cho sinh viên xem</option>
            </select>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button class="btn-ghost" data-cancel>Hủy</button>
          <button class="btn-primary" data-save-edit>Lưu thay đổi</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const timedCheckbox = overlay.querySelector('[data-edit-timed]');
    const timedOptions = overlay.querySelector('[data-edit-timed-options]');
    const deadlineBox = overlay.querySelector('[data-edit-deadline-box]');

    timedCheckbox.onchange = () => {
      timedOptions.style.display = timedCheckbox.checked ? 'flex' : 'none';
      deadlineBox.style.display = timedCheckbox.checked ? 'none' : 'block';
    };

    overlay.querySelector('[data-cancel]').onclick = () => overlay.remove();
    overlay.querySelector('[data-save-edit]').onclick = async () => {
      const title = overlay.querySelector('[data-edit-title]').value.trim();
      const isTimed = timedCheckbox.checked;
      const durationMinutes = Number(overlay.querySelector('[data-edit-duration]').value) || 45;
      const hideSolutions = overlay.querySelector('[data-edit-hide-solutions]').value === '1';

      const startAtVal = overlay.querySelector('[data-edit-start]').value;
      const endAtVal = overlay.querySelector('[data-edit-end]').value;
      const deadlineVal = overlay.querySelector('[data-edit-deadline]').value;

      const startAt = startAtVal ? new Date(startAtVal).getTime() : null;
      const endAt = endAtVal ? new Date(endAtVal).getTime() : null;
      const deadline = (!isTimed && deadlineVal) ? new Date(deadlineVal).getTime() + (24 * 3600 * 1000 - 1000) : null;

      if (!title) return toast('Vui lòng nhập tiêu đề bài');

      try {
        await api(`/api/classes/${currentClass.classroom.id}/assignments/${assign.id}`, {
          method: 'PUT',
          body: {
            title,
            deadline,
            isTimed,
            durationMinutes,
            startAt,
            endAt,
            hideSolutions
          }
        });
        toast('Đã cập nhật bài tập!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    };
  }

  // Khởi chạy tải dữ liệu
  await loadData();

  return () => {
    ctx.page.removeEventListener('click', handleClick);
    ctx.page.removeEventListener('input', handleInput);
    ctx.actions()?.removeEventListener('click', handleClick);
  };
}

export const mount = render;
