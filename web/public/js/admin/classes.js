import { api } from '../api.js?v=548eb69b';
import { highlightCode } from '../highlight.js?v=15b39b9d';
import { badge, esc, toast, verdictLabel, verdictVar } from '../ui.js?v=2934f81a';
import { confirmDialog, fmtAgo, fmtDateTime, openDrawer } from './kit.js?v=dafb460a';

const vText = (v) => `<span class="vtext" style="--v:${verdictVar(v)}">${badge(v)}<span style="white-space:nowrap">${esc(verdictLabel(v))}</span></span>`;

/**
 * Pure tab resolver for 2-column classroom detail view (`#/classes/:id?tab=...`).
 * Defaults to `'support'` (`Hàng đợi hỗ trợ`) when viewer is a TA (`myRole === 'ta'`),
 * and downgrades tabs that exceed the viewer's permissions.
 */
export function normalizeClassTab(rawTab = '', { myRole = 'owner', perms = {} } = {}) {
  const raw = String(rawTab || '').trim().toLowerCase();
  const isTa = myRole === 'ta';
  let tab = '';
  if (!raw) {
    tab = isTa ? 'support' : 'dashboard';
  } else if (raw === 'support' || raw === 'support-queue' || raw === 'helpdesk') {
    tab = 'support';
  } else if (raw === 'students' || raw === 'requests') {
    tab = 'students';
  } else if (raw === 'assignments') {
    tab = 'assignments';
  } else if (raw === 'contests') {
    tab = 'contests';
  } else if (raw === 'submissions' || raw === 'subs') {
    tab = 'submissions';
  } else if (raw === 'grades' || raw === 'gradebook') {
    tab = 'grades';
  } else if (raw === 'google') {
    tab = 'google';
  } else if (raw === 'staff' || raw === 'teachers') {
    tab = 'staff';
  } else if (raw === 'dashboard' || raw === 'overview') {
    tab = 'dashboard';
  } else {
    tab = isTa ? 'support' : 'dashboard';
  }

  const canGrades = perms.grades !== undefined ? Boolean(perms.grades) : !isTa;
  const canManage = perms.manage !== undefined ? Boolean(perms.manage) : myRole === 'owner' || myRole === 'co';
  if ((tab === 'grades' || tab === 'contests') && !canGrades) return isTa ? 'support' : 'submissions';
  if (tab === 'google' && !canManage) return isTa ? 'support' : 'dashboard';
  if (tab === 'staff' && isTa) return 'support';
  return tab;
}

/**
 * Pure per-class role badge builder (`Chủ nhiệm` · `Đồng quản lý` · `Trợ giảng lớp này` · `Giám sát (Chỉ đọc)`).
 */
export function classRoleBadgeHtml(myKind) {
  if (myKind === 'owner') {
    return '<span class="pill class-role-pill class-role-pill--owner" data-role-badge="owner">Chủ nhiệm</span>';
  }
  if (myKind === 'co') {
    return '<span class="pill class-role-pill class-role-pill--co" data-role-badge="co">Đồng quản lý</span>';
  }
  if (myKind === 'ta') {
    return '<span class="pill class-role-pill class-role-pill--ta" data-role-badge="ta">Trợ giảng lớp này</span>';
  }
  if (myKind === 'admin_readonly' || myKind === 'admin') {
    return '<span class="pill class-role-pill class-role-pill--readonly" data-role-badge="admin_readonly">👁 Chỉ đọc</span>';
  }
  return '';
}

/**
 * Pure HTML builder for `#/classes` list view across all 3 personas (`admin`, `teacher`, `ta`).
 * Strictly conditional rendering — zero `.no-*` CSS toggles.
 */
export function renderClassListViewHtml({
  classes = [],
  mode = 'teacher',
  googleStatus = { connected: false },
  invites = [],
  teacherFilter = 'all',
  searchQuery = '',
} = {}) {
  const list = Array.isArray(classes) ? classes : [];
  const q = String(searchQuery || '').trim().toLowerCase();

  // Extract distinct teachers for Admin filter
  const teacherMap = new Map();
  for (const c of list) {
    const key = String(c.teacher_username || c.teacherName || c.teacher_name || '').trim();
    const label = String(c.teacherName || c.teacher_name || c.teacher_username || '').trim();
    if (key && !teacherMap.has(key)) teacherMap.set(key, label || key);
  }

  const filtered = list.filter((c) => {
    const tKey = String(c.teacher_username || c.teacherName || c.teacher_name || '').trim();
    const matchTeacher = mode !== 'admin' || !teacherFilter || teacherFilter === 'all' || tKey === teacherFilter;
    const matchQ =
      !q ||
      String(c.name || '').toLowerCase().includes(q) ||
      String(c.class_code || '').toLowerCase().includes(q) ||
      String(c.subject || '').toLowerCase().includes(q) ||
      String(c.teacherName || c.teacher_name || '').toLowerCase().includes(q);
    return matchTeacher && matchQ;
  });

  if (mode === 'admin') {
    const cardsHtml = filtered.length
      ? `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(340px, 1fr));gap:18px">
          ${filtered
            .map((c) => {
              const pend = Number(c.pendingRequests ?? c.pending_count ?? 0);
              const stuck = Number(c.stuckCount || 0);
              const tName = c.teacherName || c.teacher_name || c.teacher_username || '—';
              return `
            <div class="panel pad class-card" data-class-card="${c.id}" data-my-role="admin_readonly" style="gap:14px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px">
                <div style="flex:1;min-width:0">
                  <span style="font-size:11.5px;font-weight:700;letter-spacing:0.04em;color:var(--accent-text);text-transform:uppercase;display:block;margin-bottom:3px" class="ellipsis">${esc(c.semester || 'Học kỳ')} · ${esc(c.subject || 'Lập trình')}</span>
                  <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--fg);line-height:1.35">${esc(c.name)}</h3>
                  <div class="faint" style="font-size:12.5px;margin-top:3px">Giảng viên: <b style="color:var(--fg2)">${esc(tName)}</b></div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0">
                  ${classRoleBadgeHtml('admin_readonly')}
                  <span class="mono" style="padding:2px 8px;border-radius:var(--r-xs);background:var(--bg3);font-size:11.5px;font-weight:700;color:var(--fg2);border:1px solid var(--line2)">${esc(c.class_code)}</span>
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:12px;font-size:13px;color:var(--fg2);flex-wrap:wrap">
                <span>👥 <b>${c.student_count || 0}</b> sinh viên</span>
                <span>📚 <b>${c.assignment_count || 0}</b> bài giao</span>
                ${pend > 0 ? `<span class="pill class-stat-pill class-stat-pill--warn">⏳ ${pend} chờ duyệt</span>` : ''}
                ${stuck > 0 ? `<span class="pill class-stat-pill class-stat-pill--danger">🆘 ${stuck} cần hỗ trợ</span>` : ''}
              </div>

              <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px">
                <a class="btn-dark" href="#/classes/${c.id}" data-admin-inspect-cta="${c.id}" style="width:100%;height:36px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:13.5px;font-weight:600">
                  👁 Xem giám sát (Chỉ đọc) →
                </a>
                <div style="display:flex;align-items:center;gap:6px">
                  <a class="btn-line" href="#/classes/${c.id}?tab=grades" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">📊 Bảng điểm</a>
                  <a class="btn-line" href="#/classes/${c.id}?tab=submissions" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">📝 Bài nộp</a>
                  <a class="btn-line" href="/#/class/${c.id}" target="_blank" style="height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none" title="Xem trang lớp sinh viên">🏫 ↗</a>
                </div>
              </div>
            </div>`;
            })
            .join('')}
        </div>`
      : `<div class="panel pad" style="padding:36px;text-align:center;align-items:center;gap:10px">
          <span style="font-size:40px">🏫</span>
          <b style="font-size:16px">Không có lớp học nào khớp bộ lọc giám sát</b>
          <span class="faint" style="font-size:13.5px">Khi giảng viên tạo lớp học mới trên hệ thống, danh sách lớp sẽ hiển thị tại đây ở chế độ chỉ đọc.</span>
        </div>`;

    return `
      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="notice" data-admin-readonly-banner style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-left:3px solid var(--accent)">
          <div>
            <b style="color:var(--fg)">👁 Giám sát lớp học (Chỉ đọc)</b>
            <div style="font-size:13px;color:var(--fg2);margin-top:2px">Quản trị viên xem toàn bộ lớp học, thống kê, bài nộp và bảng điểm trên hệ thống. Khóa tài khoản hoặc đặt lại mật khẩu thực hiện tại mục <a href="#/users" style="color:var(--accent);font-weight:600">Người dùng &amp; Vai trò</a>.</div>
          </div>
          <span class="pill mono" style="padding:3px 9px;background:var(--bg3);border:1px solid var(--line2);font-size:12px">${filtered.length} / ${list.length} lớp</span>
        </div>

        <div class="filters">
          <select class="ctl" data-teacher-filter aria-label="Lọc theo giảng viên">
            <option value="all" ${teacherFilter === 'all' ? 'selected' : ''}>Tất cả giảng viên (${teacherMap.size})</option>
            ${[...teacherMap.entries()]
              .map(([k, label]) => `<option value="${esc(k)}" ${teacherFilter === k ? 'selected' : ''}>Giảng viên: ${esc(label)}</option>`)
              .join('')}
          </select>
          <input class="ctl" data-class-search value="${esc(searchQuery)}" placeholder="Tìm theo tên lớp, mã lớp, môn học…" aria-label="Tìm kiếm lớp học" style="flex:1 1 240px;max-width:340px" />
          <span class="count">${filtered.length} lớp học</span>
        </div>

        ${cardsHtml}
      </div>`;
  }

  if (mode === 'ta') {
    const cardsHtml = filtered.length
      ? `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(340px, 1fr));gap:18px">
          ${filtered
            .map((c) => {
              const pend = Number(c.pendingRequests ?? c.pending_count ?? 0);
              const stuck = Number(c.stuckCount || 0);
              const tName = c.teacherName || c.teacher_name || c.teacher_username || 'Giảng viên';
              return `
            <div class="panel pad class-card" data-class-card="${c.id}" data-my-role="ta" style="gap:14px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px">
                <div style="flex:1;min-width:0">
                  <span style="font-size:11.5px;font-weight:700;letter-spacing:0.04em;color:var(--ac);text-transform:uppercase;display:block;margin-bottom:3px" class="ellipsis">${esc(c.semester || 'Học kỳ')} · ${esc(c.subject || 'Lập trình')}</span>
                  <h3 style="margin:0;font-size:17.5px;font-weight:700;color:var(--fg);line-height:1.35">${esc(c.name)}</h3>
                  <div class="faint" style="font-size:12.5px;margin-top:3px">Giảng viên phụ trách: <b style="color:var(--fg)">${esc(tName)}</b></div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0">
                  ${classRoleBadgeHtml('ta')}
                  <span class="mono" style="padding:2px 8px;border-radius:var(--r-xs);background:var(--bg3);font-size:11.5px;font-weight:700;color:var(--fg2);border:1px solid var(--line2)">${esc(c.class_code)}</span>
                </div>
              </div>

              <div style="display:flex;flex-wrap:wrap;gap:6px" aria-label="Quyền trợ giảng được cấp">
                <span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:color-mix(in oklch, var(--ac) 14%, transparent);color:var(--ac);font-size:11.5px;font-weight:600">✓ Duyệt SV</span>
                <span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:color-mix(in oklch, var(--ac) 14%, transparent);color:var(--ac);font-size:11.5px;font-weight:600">✓ Giao bài</span>
                <span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:var(--bg3);color:var(--fg3);font-size:11.5px;font-weight:600">👁 Bảng điểm: Ẩn</span>
              </div>

              <div style="display:flex;align-items:center;gap:12px;font-size:13px;color:var(--fg2);flex-wrap:wrap">
                <span>👥 <b>${c.student_count || 0}</b> sinh viên</span>
                <span>📚 <b>${c.assignment_count || 0}</b> bài tập</span>
                ${pend > 0 ? `<span class="pill class-stat-pill class-stat-pill--warn">🔔 ${pend} chờ duyệt</span>` : ''}
                <span class="pill class-stat-pill ${stuck > 0 ? 'class-stat-pill--danger' : 'class-stat-pill--muted'}">🆘 ${stuck} cần hỗ trợ</span>
              </div>

              <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px">
                <a class="btn-dark" href="#/classes/${c.id}?tab=support" style="width:100%;height:38px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:13.5px;font-weight:600">
                  🆘 Mở Hàng đợi hỗ trợ (${stuck}) →
                </a>
                <div style="display:flex;align-items:center;gap:6px">
                  <a class="btn-line" href="#/classes/${c.id}?tab=students" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">👥 Sinh viên${pend > 0 ? ` (${pend})` : ''}</a>
                  <a class="btn-line" href="#/classes/${c.id}?tab=assignments" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">📚 Giao bài</a>
                  <a class="btn-line" href="/#/class/${c.id}" target="_blank" style="height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none" title="Xem giao diện lớp học">🏫 ↗</a>
                </div>
              </div>
            </div>`;
            })
            .join('')}
        </div>`
      : `<div class="panel pad" style="padding:36px;text-align:center;align-items:center;gap:10px">
          <span style="font-size:42px">🤝</span>
          <b style="font-size:16.5px">Bạn chưa được phân công trợ giảng lớp nào</b>
          <span class="faint" style="font-size:13.5px;max-width:440px">Khi giảng viên gán bạn làm trợ giảng cho một lớp học, lớp sẽ xuất hiện tại đây kèm Hàng đợi hỗ trợ sinh viên.</span>
        </div>`;

    return `
      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="notice" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-left:3px solid var(--tle)">
          <div>
            <b style="color:var(--fg)">🤝 Không gian Trợ giảng (TA Helpdesk)</b>
            <div style="font-size:13px;color:var(--fg2);margin-top:2px">Ưu tiên xử lý <b>Hàng đợi hỗ trợ</b> cho sinh viên nộp sai nhiều lần, duyệt sinh viên vào lớp và kiểm tra tiến độ bài tập tuần.</div>
          </div>
          <span class="pill mono" style="padding:3px 9px;background:var(--bg3);border:1px solid var(--line2);font-size:12px">${filtered.length} lớp phụ trách</span>
        </div>
        ${cardsHtml}
      </div>`;
  }

  // Teacher Studio mode (`mode === 'teacher'`)
  const googleCard = !googleStatus?.connected
    ? `
      <div class="panel pad" style="border-style:dashed;flex-direction:row;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">
        <div style="display:flex;align-items:center;gap:14px">
          <span style="font-size:26px">🔗</span>
          <div>
            <div style="font-weight:700;font-size:15px;color:var(--fg)">Kết nối Google Classroom</div>
            <div class="faint" style="font-size:13px">Liên kết các lớp học để sinh viên làm bài xong hệ thống tự động đánh dấu <b>ĐÃ NỘP</b> và đẩy code minh chứng</div>
          </div>
        </div>
        <button class="btn-dark" data-connect-google type="button" style="font-size:13px;white-space:nowrap">
          Kết nối Google Classroom
        </button>
      </div>`
    : '';

  const classCards = filtered.length
    ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(350px, 1fr));gap:20px">
        ${filtered
          .map((c) => {
            const myKind = c.myKind || c.my_role || 'owner';
            const isOwner = myKind === 'owner';
            const isOwnerOrCo = myKind === 'owner' || myKind === 'co';
            const pend = Number(c.pendingRequests ?? c.pending_count ?? 0);
            const stuck = Number(c.stuckCount || 0);
            const tName = c.teacherName || c.teacher_name || c.teacher_username || '';
            return `
          <div class="panel pad class-card" data-class-card="${c.id}" data-my-role="${esc(myKind)}" style="gap:14px">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
              <div style="flex:1;min-width:0">
                <span style="font-size:11.5px;font-weight:700;letter-spacing:0.04em;color:var(--ac);text-transform:uppercase;display:block;margin-bottom:4px" class="ellipsis">${esc(c.semester || 'Học kỳ')} · ${esc(c.subject || 'Lập trình')}</span>
                <h3 style="margin:0;font-size:17.5px;font-weight:700;color:var(--fg);line-height:1.35;word-break:break-word">${esc(c.name)}</h3>
                ${!isOwner && tName ? `<div class="faint" style="font-size:12px;margin-top:2px">GV chính: <b>${esc(tName)}</b></div>` : ''}
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex-shrink:0">
                ${classRoleBadgeHtml(myKind)}
                <span class="mono" style="padding:3px 8px;border-radius:var(--r-xs);background:var(--bg3);font-size:12px;font-weight:700;color:var(--fg2);border:1px solid var(--line2)">${esc(c.class_code)}</span>
              </div>
            </div>

            <div style="display:flex;align-items:center;gap:12px;font-size:13px;color:var(--fg2);flex-wrap:wrap">
              ${c.is_community ? '<span class="pill class-stat-pill class-stat-pill--info">🌐 Lớp Cộng Đồng</span>' : ''}
              <span>👥 <b>${c.student_count || 0}</b> sinh viên</span>
              <span>📚 <b>${c.assignment_count || 0}</b> bài tập</span>
              ${pend > 0 ? `<a href="#/classes/${c.id}?tab=students" class="pill class-stat-pill class-stat-pill--warn">🔔 ${pend} chờ duyệt</a>` : ''}
              ${stuck > 0 ? `<a href="#/classes/${c.id}?tab=support" class="pill class-stat-pill class-stat-pill--danger">🆘 ${stuck} cần hỗ trợ</a>` : ''}
              ${c.google_course_id ? '<span style="color:var(--ac);font-weight:600;font-size:12px" title="Đã liên kết Google Classroom">🔗 Classroom</span>' : ''}
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px dashed var(--line)">
              <a class="btn-line" href="#/classes/${c.id}?tab=students" style="flex:1;height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;gap:4px;text-decoration:none">👥 Sinh viên</a>
              <a class="btn-line" href="#/classes/${c.id}?tab=assignments" style="flex:1;height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;gap:4px;text-decoration:none">📋 Giao bài</a>
              ${
                isOwnerOrCo
                  ? `<a class="btn-line" href="#/classes/${c.id}?tab=grades" style="flex:1;height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;gap:4px;text-decoration:none">📊 Bảng điểm</a>`
                  : `<a class="btn-line" href="#/classes/${c.id}?tab=support" style="flex:1;height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;gap:4px;text-decoration:none">🆘 Hỗ trợ (${stuck})</a>`
              }
            </div>

            <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px">
              ${
                pend > 0
                  ? `<a class="btn-primary" href="#/classes/${c.id}?tab=students" style="background:var(--tle);color:var(--on-accent);text-align:center;text-decoration:none;font-size:13px;font-weight:700;height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px">
                      🔔 Duyệt ${pend} sinh viên vào lớp →
                    </a>`
                  : ''
              }
              <a class="btn-primary" href="#/classes/${c.id}${myKind === 'ta' ? '?tab=support' : ''}" style="width:100%;height:38px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:13.5px;font-weight:600">
                ${myKind === 'ta' ? 'Vào trợ giảng lớp →' : 'Vào quản lý lớp →'}
              </a>
              <div style="display:flex;align-items:center;gap:8px">
                <a class="btn-ghost" href="/#/class/${c.id}" target="_blank" title="Vào lớp học sinh viên" style="flex:1;height:34px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:600;text-decoration:none">
                  🏫 Vào lớp
                </a>
                ${
                  isOwnerOrCo
                    ? `<a class="btn-ghost" href="/api/classes/${c.id}/export-gradebook" target="_blank" title="Xuất Bảng Điểm (.xlsx/.csv)" style="height:34px;width:36px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:15px">📊</a>
                       <a class="btn-ghost" href="/api/classes/${c.id}/export-dossier" target="_blank" title="Tải Hồ sơ Minh chứng (ZIP)" style="height:34px;width:36px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:15px">📦</a>`
                    : ''
                }
                ${
                  isOwner
                    ? `<button class="btn-ghost danger" type="button" data-delete-class="${c.id}" title="Xóa lớp học" style="height:34px;width:36px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:15px">🗑️</button>`
                    : ''
                }
              </div>
            </div>
          </div>`;
          })
          .join('')}
      </div>`
    : `
      <div class="panel pad" style="padding:40px;text-align:center;align-items:center;gap:14px">
        <span style="font-size:48px">🏫</span>
        <div style="font-weight:700;font-size:17px">Chưa có lớp học nào</div>
        <div class="faint" style="font-size:14px;max-width:460px">Tạo lớp học đầu tiên của bạn để nhập danh sách sinh viên, giao bài tập tự luyện và liên kết với Google Classroom.</div>
        <button class="btn-primary" type="button" data-new-class style="margin-top:8px">Tạo Lớp Học Ngay</button>
      </div>`;

  return `
    <div style="display:flex;flex-direction:column;gap:20px">
      ${(Array.isArray(invites) ? invites : [])
        .map(
          (v) => `
        <div class="panel pad" style="background:color-mix(in oklch, var(--ac) 8%, var(--bg2));border-color:color-mix(in oklch, var(--ac) 35%, transparent);flex-direction:row;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
          <div style="font-size:14px">📨 <b>${esc(v.owner_name || v.owner_username)}</b> mời bạn làm <b>đồng quản lý</b> lớp <b>${esc(v.name)}</b> <span class="mono faint">(${esc(v.class_code)})</span></div>
          <div style="display:flex;gap:8px">
            <button class="btn-ghost" type="button" data-invite-decline="${v.id}" style="height:34px;padding:0 14px">Từ chối</button>
            <button class="btn-primary" type="button" data-invite-accept="${v.id}" style="height:34px;padding:0 16px">Đồng ý</button>
          </div>
        </div>`,
        )
        .join('')}
      ${googleCard}
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
        <h2 style="margin:0;font-size:19px;font-weight:700">Danh sách Lớp học (${filtered.length})</h2>
      </div>
      ${classCards}
    </div>`;
}

/**
 * Pure HTML builder for the 2-column classroom detail workspace (`.class-2col`).
 * Left Rail (`220px`): class card, role badge, invite code copy, Google Sync status, vertical section links.
 * Right Pane: active section (`support`, `dashboard`, `students`, `assignments`, `submissions`, `grades`, `google`, `staff`).
 */
export function renderClassDetailViewHtml({
  currentClass,
  classDashboard = null,
  supportQueue = [],
  classSubs = null,
  classContests = null,
  subFilter = { student: '', problem: '', verdict: '' },
  gradeSearch = '',
  activeTab = 'dashboard',
  googleStatus = { connected: false },
  mode = 'teacher',
  me = {},
  allClasses = [],
} = {}) {
  const c = currentClass?.classroom || {};
  const students = currentClass?.students || [];
  const pendingRequests = currentClass?.pendingRequests || [];
  const managers = currentClass?.managers || [];
  const assignments = currentClass?.assignments || [];
  const myRole = currentClass?.myRole || (mode === 'admin' ? 'admin' : mode === 'ta' ? 'ta' : 'owner');
  const perms = currentClass?.perms || {
    view: true,
    grades: myRole !== 'ta',
    assist: myRole === 'owner' || myRole === 'co' || myRole === 'ta',
    manage: myRole === 'owner' || myRole === 'co',
    deleteClass: myRole === 'owner',
    editCo: myRole === 'owner',
    editTa: myRole === 'owner' || myRole === 'co',
  };
  const isAdminReadOnly = myRole === 'admin' || mode === 'admin';
  const isTa = myRole === 'ta';
  const queueItems = Array.isArray(supportQueue) ? supportQueue : [];
  const resolvedTab = normalizeClassTab(activeTab, { myRole, perms });
  const myKind = isAdminReadOnly ? 'admin_readonly' : myRole;

  // Build vertical navigation items for Left Rail strictly from permissions
  const railItems = [
    {
      key: 'support',
      label: '🆘 Hàng đợi hỗ trợ',
      badge: queueItems.length > 0 ? `<span class="pill mono class-stat-pill class-stat-pill--danger" style="padding:0 6px">${queueItems.length}</span>` : '',
    },
    {
      key: 'dashboard',
      label: '📈 Tổng quan lớp',
      badge: '',
    },
    {
      key: 'students',
      label: '👥 Sinh viên & Duyệt',
      badge:
        pendingRequests.length > 0
          ? `<span class="pill mono class-stat-pill class-stat-pill--warn" style="padding:0 6px">${pendingRequests.length}</span>`
          : `<span class="mono faint" style="font-size:11.5px">${students.length}</span>`,
    },
    {
      key: 'assignments',
      label: '📚 Bài tập & Kiểm tra',
      badge: `<span class="mono faint" style="font-size:11.5px">${assignments.length}</span>`,
    },
    {
      key: 'submissions',
      label: '📝 Bài nộp trong lớp',
      badge: '',
    },
  ];
  if (perms.grades) {
    railItems.push({
      key: 'contests',
      label: '🏆 Kỳ thi lớp',
      badge: Array.isArray(classContests) ? `<span class="mono faint" style="font-size:11.5px">${classContests.length}</span>` : '',
    });
    railItems.push({
      key: 'grades',
      label: '📊 Bảng điểm',
      badge: '',
    });
  }
  if (perms.manage) {
    railItems.push({
      key: 'google',
      label: '🔗 Google Classroom',
      badge: `<span style="font-size:11px">${c.google_course_id ? '🟢' : '⚪'}</span>`,
    });
  }
  if (!isTa) {
    railItems.push({
      key: 'staff',
      label: '🧑‍🏫 Đội ngũ GV / TA',
      badge: `<span class="mono faint" style="font-size:11.5px">${managers.length}</span>`,
    });
  }

  const ownerManager = managers.find((m) => m.is_owner);
  const teacherDisplay = ownerManager ? ownerManager.full_name || ownerManager.username : '';

  const leftRailHtml = `
    <aside class="class-2col-rail" aria-label="Điều hướng lớp học">
      <div class="panel pad" style="gap:10px;padding:14px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--ac)">${esc(c.semester || 'Học kỳ')} · ${esc(c.subject || 'Lập trình')}</span>
          ${classRoleBadgeHtml(myKind)}
        </div>
        <div style="font-weight:700;font-size:15px;color:var(--fg);line-height:1.35;word-break:break-word">${esc(c.name || '')}</div>
        ${teacherDisplay ? `<div class="faint" style="font-size:12px">GV chính: <b style="color:var(--fg2)">${esc(teacherDisplay)}</b></div>` : ''}

        ${
          mode === 'ta' && Array.isArray(allClasses) && allClasses.length > 1
            ? `<div style="padding-top:4px">
                <label class="faint" style="font-size:11px;display:block;margin-bottom:3px">Chuyển nhanh lớp trợ giảng:</label>
                <select class="ctl" data-ta-class-switcher style="width:100%;height:32px;font-size:12.5px">
                  ${allClasses.map((cls) => `<option value="${cls.id}" ${Number(cls.id) === Number(c.id) ? 'selected' : ''}>${esc(cls.name)} (${esc(cls.class_code)})</option>`).join('')}
                </select>
              </div>`
            : ''
        }

        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 9px;border-radius:var(--r-sm);background:var(--bg3);border:1px solid var(--line)">
          <div style="min-width:0">
            <div class="faint" style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.04em">Mã mời vào lớp</div>
            <code class="mono" style="font-weight:700;font-size:13px;color:var(--ac)">${esc(c.class_code || '—')}</code>
          </div>
          <button type="button" class="btn-line" data-copy-class-code="${esc(c.class_code || '')}" style="height:28px;padding:0 8px;font-size:11.5px;white-space:nowrap" title="Sao chép mã lớp">
            📋 Sao chép
          </button>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--fg2);padding-top:4px;border-top:1px dashed var(--line)">
          <span>Google Sync</span>
          <span style="font-weight:600;color:${c.google_course_id ? 'var(--ac)' : 'var(--fg3)'}">${c.google_course_id ? '🟢 Đã liên kết' : '⚪ Chưa liên kết'}</span>
        </div>

        ${
          isTa
            ? `<div style="display:flex;flex-wrap:wrap;gap:4px;padding-top:4px;border-top:1px dashed var(--line)">
                <span class="pill" style="font-size:10.5px;padding:1px 6px;background:color-mix(in oklch, var(--ac) 14%, transparent);color:var(--ac)">✓ Duyệt SV</span>
                <span class="pill" style="font-size:10.5px;padding:1px 6px;background:color-mix(in oklch, var(--ac) 14%, transparent);color:var(--ac)">✓ Giao bài</span>
                <span class="pill" style="font-size:10.5px;padding:1px 6px;background:var(--bg3);color:var(--fg3)">👁 Bảng điểm: Ẩn</span>
              </div>`
            : ''
        }
      </div>

      <nav class="class-rail-nav" role="tablist" aria-label="Danh mục quản lý lớp">
        ${railItems
          .map(
            (item) => `
          <button type="button" role="tab" aria-selected="${resolvedTab === item.key}" class="class-rail-item ${resolvedTab === item.key ? 'on' : ''}" data-tab="${item.key}">
            <span class="ellipsis">${item.label}</span>
            ${item.badge}
          </button>`,
          )
          .join('')}
      </nav>
    </aside>`;

  let tabContent = '';

  // ==========================================
  // SECTION: HÀNG ĐỢI HỖ TRỢ (SUPPORT QUEUE)
  // ==========================================
  if (resolvedTab === 'support') {
    tabContent = `
      <div class="panel pad" style="gap:16px">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:700;display:flex;align-items:center;gap:8px">
              <span>🆘 Hàng đợi hỗ trợ sinh viên (${queueItems.length})</span>
            </h3>
            <div class="faint" style="font-size:13px;margin-top:2px">
              Danh sách sinh viên trong lớp nộp sai liên tiếp (WA / CE / TLE / RE ≥ 2–3 lần) trên bài tập đang giao và chưa giải được AC. Bấm <b>Xem code &amp; test</b> để mở ngay bài nộp cuối cùng.
            </div>
          </div>
          <button type="button" class="btn-line" data-refresh-support-queue style="height:34px;padding:0 12px;font-size:13px;display:inline-flex;align-items:center;gap:6px">
            🔄 Làm mới
          </button>
        </div>

        ${
          queueItems.length > 0
            ? `<div style="overflow-x:auto;border:1px solid var(--line);border-radius:var(--r-md)">
                <table class="atable" style="min-width:680px;font-size:13.5px">
                  <thead>
                    <tr>
                      <th>Sinh viên</th>
                      <th>Bài tập đang gặp khó</th>
                      <th style="text-align:center">Số lần sai</th>
                      <th style="text-align:center">Kết quả cuối</th>
                      <th>Lần nộp cuối</th>
                      <th style="text-align:right">Hỗ trợ nhanh</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${queueItems
                      .map(
                        (item) => `
                      <tr data-support-item="${item.userId}:${esc(item.problemId)}">
                        <td>
                          <div style="display:flex;flex-direction:column">
                            <b style="font-weight:600;color:var(--fg)">${esc(item.fullName || item.username)}</b>
                            <span class="mono faint" style="font-size:12px">MSSV: ${esc(item.username)}</span>
                          </div>
                        </td>
                        <td>
                          <a href="/#/problem/${encodeURIComponent(item.problemId)}" target="_blank" style="text-decoration:none;color:inherit;display:inline-flex;align-items:center;gap:6px">
                            <span class="mono" style="font-weight:700;color:var(--accent)">${esc(item.problemId)}</span>
                            <span style="font-weight:500">${esc(item.problemTitle || item.problemId)}</span>
                            <span class="faint" style="font-size:11px">↗</span>
                          </a>
                        </td>
                        <td style="text-align:center">
                          <span class="pill mono class-stat-pill class-stat-pill--danger">
                            ${item.failCount} lần sai
                          </span>
                        </td>
                        <td style="text-align:center">${vText(item.lastVerdict || 'WA')}</td>
                        <td class="mono muted" style="font-size:12.5px;white-space:nowrap">${fmtAgo(item.lastAt)}</td>
                        <td style="text-align:right;white-space:nowrap">
                          <div style="display:inline-flex;align-items:center;gap:6px">
                            <button type="button" class="btn-dark" data-view-sub="${item.lastSubId}" data-open-sub="${item.lastSubId}" style="height:30px;padding:0 10px;font-size:12.5px">
                              🔍 Xem code &amp; test (#${item.lastSubId})
                            </button>
                            <button type="button" class="btn-line" data-filter-student-subs="${esc(item.username)}" style="height:30px;padding:0 9px;font-size:12px" title="Xem lịch sử nộp bài của sinh viên này trong lớp">
                              Lịch sử
                            </button>
                          </div>
                        </td>
                      </tr>`,
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty" style="padding:36px 20px;border:1px dashed var(--line2);border-radius:var(--r-md)">
                <div style="font-size:28px;margin-bottom:6px">🎉</div>
                <b style="color:var(--fg);font-size:15px">Hiện chưa có sinh viên nào bị kẹt trong Hàng đợi hỗ trợ</b>
                <div class="faint" style="font-size:13px;margin-top:4px">Khi sinh viên trong lớp nộp sai liên tiếp trên các bài tập tuần, hệ thống sẽ tự động đưa vào danh sách này.</div>
              </div>`
        }
      </div>`;
  }

  // ==========================================
  // SECTION: TỔNG QUAN LỚP HỌC (DASHBOARD)
  // ==========================================
  else if (resolvedTab === 'dashboard') {
    const stats = classDashboard?.stats || {
      totalStudents: students.length,
      activeStudents: students.filter((s) => (s.solved_count || 0) > 0).length,
      idleStudents: students.filter((s) => (s.solved_count || 0) === 0).length,
      activeRate: students.length > 0 ? Math.round((students.filter((s) => (s.solved_count || 0) > 0).length / students.length) * 100) : 0,
      assignmentCount: assignments.length,
      totalSubs: students.reduce((acc, s) => acc + (s.total_subs || 0), 0),
      totalSolved: students.reduce((acc, s) => acc + (s.solved_count || 0), 0),
    };
    const hardest = classDashboard?.hardest || [];
    const assignStats = classDashboard?.assignments || [];

    tabContent = `
      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="kpis">
          <div class="kpi">
            <span class="label">Sĩ số lớp</span>
            <span class="value">${stats.totalStudents} <small style="font-size:14px;font-weight:500">SV</small></span>
            <span class="delta faint">Mã lớp: <code class="mono" style="color:var(--ac);font-weight:700">${esc(c.class_code)}</code></span>
          </div>
          <div class="kpi">
            <span class="label">Đã làm bài (Tích cực)</span>
            <span class="value" style="color:var(--ac)">${stats.activeStudents} <small style="font-size:14px;font-weight:500">(${stats.activeRate}%)</small></span>
            <span class="delta faint">Đã có ít nhất 1 bài giải AC</span>
          </div>
          <div class="kpi">
            <span class="label">Chưa nộp bài nào</span>
            <span class="value" style="color:${stats.idleStudents > 0 ? 'var(--wa)' : 'var(--fg3)'}">${stats.idleStudents} <small style="font-size:14px;font-weight:500">SV</small></span>
            <span class="delta faint">Cần nhắc nhở tham gia làm bài</span>
          </div>
          <div class="kpi">
            <span class="label">Tổng lượt nộp bài</span>
            <span class="value" style="color:var(--accent)">${stats.totalSubs || 0}</span>
            <span class="delta faint">Đã giải quyết <b>${stats.totalSolved || 0}</b> lượt AC</span>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 400px), 1fr));gap:18px">
          <div class="panel pad" style="gap:14px">
            <div>
              <h4 style="margin:0;font-size:15.5px;font-weight:700">⚠️ Bài tập rớt nhiều nhất (Tỷ lệ AC thấp)</h4>
              <div class="faint" style="font-size:12.5px">Cần lưu ý giảng giải lại hoặc hỗ trợ sinh viên</div>
            </div>
            ${
              hardest.length
                ? `<div style="display:flex;flex-direction:column;gap:8px">
                    ${hardest
                      .map((h) => {
                        const rate = h.tries > 0 ? Math.round((h.acs / h.tries) * 100) : 0;
                        return `
                      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:var(--bg3);border-radius:var(--r-sm);border:1px solid var(--line)">
                        <div style="display:flex;align-items:center;gap:10px">
                          <code style="font-weight:700;color:var(--ac)">${esc(h.problem_id)}</code>
                          <span style="font-size:13px;color:var(--fg2)">${h.tries} lần nộp · ${h.acs} AC</span>
                        </div>
                        <span style="font-size:13px;font-weight:700;color:var(--wa)">${rate}% AC</span>
                      </div>`;
                      })
                      .join('')}
                  </div>`
                : `<div class="empty" style="padding:24px">Chưa đủ dữ liệu bài nộp để thống kê bài tập khó.</div>`
            }
          </div>

          <div class="panel pad" style="gap:14px">
            <div>
              <h4 style="margin:0;font-size:15.5px;font-weight:700">Tiến độ bài tập đã giao (${assignments.length})</h4>
              <div class="faint" style="font-size:12.5px">Tỷ lệ sinh viên trong lớp đã hoàn thành</div>
            </div>
            ${
              assignments.length
                ? `<div style="display:flex;flex-direction:column;gap:12px;max-height:280px;overflow-y:auto">
                    ${assignments
                      .map((a) => {
                        const matchStat = assignStats.find((as) => as.id === a.id);
                        const acCount = matchStat?.ac_students || 0;
                        const pct = stats.totalStudents > 0 ? Math.round((acCount / stats.totalStudents) * 100) : 0;
                        return `
                      <div style="display:flex;flex-direction:column;gap:6px">
                        <div style="display:flex;justify-content:space-between;font-size:13px">
                          <span style="font-weight:600">${esc(a.title)} ${a.is_timed ? '<span style="color:var(--ac);font-size:11px">[⏱️ Tính giờ]</span>' : ''}</span>
                          <span class="mono faint">${acCount}/${stats.totalStudents} (${pct}%)</span>
                        </div>
                        <div class="progress">
                          <div style="width:${pct}%;background:var(--ac)"></div>
                        </div>
                      </div>`;
                      })
                      .join('')}
                  </div>`
                : `<div class="empty" style="padding:24px">Chưa giao bài tập nào cho lớp học này.</div>`
            }
          </div>
        </div>
      </div>`;
  }

  // ==========================================
  // SECTION: SINH VIÊN & DUYỆT YÊU CẦU
  // ==========================================
  else if (resolvedTab === 'students') {
    const pendingBox = pendingRequests.length
      ? `
        <div class="panel pad" style="background:color-mix(in oklch, var(--tle) 10%, var(--bg2));border-color:color-mix(in oklch, var(--tle) 40%, transparent);gap:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-size:22px">🔔</span>
              <div>
                <b style="font-size:15px;color:var(--fg)">Có ${pendingRequests.length} sinh viên xin tham gia lớp học</b>
                <div class="faint" style="font-size:12.5px">Sinh viên nhập mã lớp <code>${esc(c.class_code)}</code> và đang chờ phê duyệt</div>
              </div>
            </div>
            ${
              perms.assist
                ? `<button type="button" class="btn-primary" data-approve-all style="height:34px;font-size:13px;padding:0 14px">
                    ✓ Duyệt tất cả (${pendingRequests.length})
                  </button>`
                : ''
            }
          </div>

          <div style="display:flex;flex-direction:column;gap:8px">
            ${pendingRequests
              .map(
                (r) => `
              <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--bg2);border-radius:var(--r-sm);border:1px solid var(--line);gap:10px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:12px">
                  <b class="mono" style="color:var(--ac);font-size:14px">${esc(r.username)}</b>
                  <span style="font-weight:600;font-size:13.5px">${esc(r.full_name || 'Chưa cập nhật tên')}</span>
                  <span class="faint" style="font-size:12px">Xin vào: ${fmtAgo(r.requested_at)}</span>
                </div>
                ${
                  perms.assist
                    ? `<div style="display:flex;gap:6px">
                        <button type="button" class="btn-ghost" data-approve-req="${r.id}" style="color:var(--ac);font-size:12.5px;padding:4px 10px;border-color:color-mix(in oklch, var(--ac) 35%, transparent)">
                          ✓ Duyệt
                        </button>
                        <button type="button" class="btn-ghost danger" data-reject-req="${r.id}" style="font-size:12.5px;padding:4px 10px">
                          ✕ Từ chối
                        </button>
                      </div>`
                    : '<span class="faint" style="font-size:12px">Đang chờ duyệt</span>'
                }
              </div>`,
              )
              .join('')}
          </div>
        </div>`
      : '';

    tabContent = `
      <div style="display:flex;flex-direction:column;gap:16px">
        ${pendingBox}

        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <h3 style="margin:0;font-size:16.5px;font-weight:700">Danh sách Sinh viên chính thức (${students.length})</h3>
            <div class="faint" style="font-size:13px">Mã lớp để sinh viên xin vào: <b class="mono" style="color:var(--ac);font-size:14px">${esc(c.class_code)}</b></div>
          </div>
          ${
            perms.manage
              ? `<div style="display:flex;gap:8px">
                  <button type="button" class="btn-primary" data-import-students style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px">
                    📥 Nhập danh sách lớp (Excel/CSV)
                  </button>
                </div>`
              : ''
          }
        </div>

        <div class="panel" style="overflow:auto">
          <table class="atable" style="width:100%;font-size:13.5px">
            <thead>
              <tr>
                <th style="width:50px">STT</th>
                <th style="width:140px">MSSV</th>
                <th>Họ và Tên</th>
                <th style="text-align:center;width:100px">Đã giải</th>
                <th style="text-align:center;width:100px">Tổng nộp</th>
                <th style="text-align:center;width:140px">Hoạt động cuối</th>
                ${perms.manage ? '<th style="text-align:center;width:150px">Thao tác</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${
                students.length
                  ? students
                      .map(
                        (s, idx) => `
                  <tr>
                    <td style="color:var(--fg3)">${idx + 1}</td>
                    <td><a href="/#/profile/${encodeURIComponent(s.username)}" target="_blank" class="mono" style="font-weight:700;color:var(--ac);text-decoration:none">${esc(s.username)}</a></td>
                    <td style="font-weight:600">${esc(s.full_name || 'Chưa cập nhật')}</td>
                    <td style="text-align:center"><b style="color:var(--ac);font-size:14px">${s.solved_count || 0}</b></td>
                    <td style="text-align:center;color:var(--fg2)">${s.total_subs || 0}</td>
                    <td style="text-align:center;color:var(--fg3);font-size:12.5px">${fmtAgo(s.last_seen)}</td>
                    ${
                      perms.manage
                        ? `<td style="text-align:center">
                            <div style="display:inline-flex;align-items:center;gap:4px">
                              <button type="button" class="btn-ghost" data-reset-pwd="${s.id}" data-username="${esc(s.username)}" data-name="${esc(s.full_name || '')}" style="font-size:12px;padding:4px 8px;display:inline-flex;align-items:center;gap:4px" title="Đặt lại mật khẩu cho sinh viên">
                                🔑 Đổi MK
                              </button>
                              <button type="button" class="btn-ghost danger" data-remove-student="${s.id}" data-student-name="${esc(s.full_name || s.username)}" style="font-size:12px;padding:4px 8px;display:inline-flex;align-items:center;gap:4px" title="Gỡ sinh viên khỏi lớp">
                                ✕ Gỡ
                              </button>
                            </div>
                          </td>`
                        : ''
                    }
                  </tr>`,
                      )
                      .join('')
                  : `<tr><td colspan="${perms.manage ? 7 : 6}" style="padding:32px;text-align:center;color:var(--fg3)">Lớp chưa có sinh viên nào.${perms.manage ? ` Bấm nút <b>"Nhập danh sách lớp"</b> hoặc gửi Mã lớp <b>${esc(c.class_code)}</b> cho sinh viên xin vào.` : ''}</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>`;
  }

  // ==========================================
  // SECTION: BÀI TẬP & BÀI KIỂM TRA TÍNH GIỜ
  // ==========================================
  else if (resolvedTab === 'assignments') {
    tabContent = `
      <div style="display:flex;flex-direction:column;gap:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <h3 style="margin:0;font-size:16.5px;font-weight:700">Bài tập tuần &amp; Bài kiểm tra tính giờ (${assignments.length})</h3>
            <div class="faint" style="font-size:13px">Giao khối bài tập từ Ngân hàng đề hoặc cài đặt thành Bài kiểm tra tính giờ</div>
          </div>
          ${
            perms.assist
              ? `<button type="button" class="btn-primary" data-new-assignment style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px">
                  ➕ Giao bài tập / Tạo bài kiểm tra
                </button>`
              : ''
          }
        </div>

        ${
          assignments.length
            ? `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(300px, 1fr));gap:16px">
                ${assignments
                  .map(
                    (a) => `
                  <div class="panel pad" style="gap:12px">
                    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                      <div style="font-weight:700;font-size:15.5px;color:var(--fg)">${esc(a.title)}</div>
                      ${
                        a.is_timed
                          ? `<span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:color-mix(in oklch, var(--ac) 15%, transparent);color:var(--ac);font-size:12px;font-weight:700;border:1px solid var(--line)">⏱️ ${a.duration_minutes || 45}p</span>`
                          : `<span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:var(--bg3);color:var(--fg2);font-size:12px">Tuần</span>`
                      }
                    </div>
                    <div style="font-size:13px;color:var(--fg2)">Khối bài: <b class="mono">${esc(a.problem_set_id)}</b></div>
                    <div class="faint" style="font-size:12.5px">
                      ${
                        a.is_timed
                          ? `<div>Mở đề: ${a.start_at ? fmtDateTime(a.start_at) : 'Mở tự do'}</div>
                             <div>Đóng đề: ${a.end_at ? fmtDateTime(a.end_at) : 'Không giới hạn'}</div>`
                          : `<div>Hạn nộp: ${a.deadline ? fmtDateTime(a.deadline) : 'Không giới hạn'}</div>`
                      }
                    </div>
                    <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">
                      <a class="btn-ghost" href="/#/set/${encodeURIComponent(a.problem_set_id)}" target="_blank" style="font-size:12.5px;text-decoration:none">Xem khối bài →</a>
                      <div style="display:flex;align-items:center;gap:6px">
                        <span class="faint" style="font-size:12px">${a.hide_solutions ? '🔒 Khóa test' : 'Mở test'}</span>
                        ${perms.assist ? `<button type="button" class="btn-ghost" data-edit-assignment="${a.id}" style="font-size:12px;padding:3px 7px" title="Sửa bài giao">✏️ Sửa</button>` : ''}
                        ${perms.manage ? `<button type="button" class="btn-ghost danger" data-delete-assignment="${a.id}" data-assign-title="${esc(a.title)}" style="font-size:12px;padding:3px 7px" title="Xóa bài giao">🗑️ Xóa</button>` : ''}
                      </div>
                    </div>
                  </div>`,
                  )
                  .join('')}
              </div>`
            : `<div class="panel pad" style="padding:36px;text-align:center;color:var(--fg3)">
                Chưa giao bài tập nào cho lớp.${perms.assist ? ' Bấm <b>"Giao bài tập / Tạo bài kiểm tra"</b> để bắt đầu.' : ''}
              </div>`
        }
      </div>`;
  }

  // ==========================================
  // SECTION: BÀI NỘP CỦA SINH VIÊN TRONG LỚP
  // ==========================================
  else if (resolvedTab === 'submissions') {
    const rows =
      classSubs === null
        ? '<div class="faint" style="padding:24px;text-align:center">Đang tải bài nộp…</div>'
        : classSubs.length
          ? classSubs
              .map(
                (s) => `
            <button type="button" class="sub-row" data-open-sub="${s.id}" data-view-sub="${s.id}" style="display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) 90px 90px 90px;gap:10px;align-items:center;width:100%;text-align:left;padding:10px 14px;border:0;border-top:1px solid var(--line);background:transparent;color:var(--fg);cursor:pointer;font-size:13.5px">
              <span class="ellipsis"><b>${esc(s.full_name || s.username)}</b> <span class="mono faint">@${esc(s.username)}</span></span>
              <span class="mono ellipsis">${esc(s.problem_id)}</span>
              <span>${vText(s.verdict || 'PENDING')}</span>
              <span class="mono faint">${s.tests_passed ?? 0}/${s.test_count ?? 0} test</span>
              <span class="faint" style="font-size:12px">${fmtAgo(s.created_at)}</span>
            </button>`,
              )
              .join('')
          : '<div class="faint" style="padding:24px;text-align:center">Chưa có bài nộp nào khớp bộ lọc.</div>';

    tabContent = `
      <div style="display:flex;flex-direction:column;gap:14px">
        <form data-sub-filter-form style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <input class="ctl" name="student" placeholder="Tìm sinh viên (MSSV / tên)" value="${esc(subFilter.student || '')}" style="flex:1;min-width:180px" />
          <input class="ctl" name="problem" placeholder="Mã bài" value="${esc(subFilter.problem || '')}" style="width:140px" />
          <select class="ctl" name="verdict" style="width:auto">
            ${['', 'AC', 'WA', 'TLE', 'MLE', 'RE', 'CE'].map((v) => `<option value="${v}" ${subFilter.verdict === v ? 'selected' : ''}>${v || 'Mọi kết quả'}</option>`).join('')}
          </select>
          <button class="btn-dark" type="submit">Lọc</button>
        </form>
        <p class="faint" style="margin:0;font-size:12.5px">Bài nộp và kết quả chấm của sinh viên trong lớp (100 bài gần nhất theo bộ lọc). Bấm vào một dòng để xem code và từng test.</p>
        <div class="panel" style="overflow:hidden">${rows}</div>
      </div>`;
  }

  // ==========================================
  // SECTION: BẢNG ĐIỂM & HỒ SƠ MINH CHỨNG
  // ==========================================
  else if (resolvedTab === 'grades' && perms.grades) {
    const q = String(gradeSearch || '').toLowerCase().trim();
    const filtered = students.filter(
      (s) => !q || String(s.username || '').toLowerCase().includes(q) || String(s.full_name || '').toLowerCase().includes(q),
    );

    tabContent = `
      <div style="display:flex;flex-direction:column;gap:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <h3 style="margin:0;font-size:16.5px;font-weight:700">Bảng Tổng Hợp Kết Quả &amp; Hồ Sơ Minh Chứng</h3>
            <div class="faint" style="font-size:13px">Xuất Excel báo cáo học phần và tải toàn bộ code sinh viên để lưu trữ kiểm định</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <a class="btn-dark" href="/api/classes/${c.id}/export-gradebook" target="_blank" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none">
              📊 Xuất Bảng Điểm (.xlsx/.csv)
            </a>
            ${
              perms.manage
                ? `<a class="btn-line" href="/api/classes/${c.id}/export-dossier" target="_blank" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;font-weight:600">
                    📦 Tải Hồ Sơ Minh Chứng (ZIP)
                  </a>`
                : ''
            }
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <input class="ctl" data-grade-search placeholder="Tìm theo MSSV hoặc Họ tên…" value="${esc(gradeSearch)}" style="flex:1 1 240px;max-width:340px" />
          <span class="count" style="margin-left:auto">${filtered.length} / ${students.length} sinh viên</span>
        </div>

        <div class="panel" style="overflow:auto">
          <table class="atable" style="width:100%;font-size:13.5px">
            <thead>
              <tr>
                <th style="width:50px">STT</th>
                <th style="width:140px">MSSV</th>
                <th>Họ và Tên</th>
                <th style="text-align:center;width:110px">Bài đã giải</th>
                <th style="text-align:center;width:110px">Tổng nộp</th>
                <th style="width:170px">Tiến độ hoàn thành</th>
                <th style="text-align:center;width:120px">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              ${
                filtered.length
                  ? filtered
                      .map((s, idx) => {
                        const solved = s.solved_count || 0;
                        const total = s.total_subs || 0;
                        const percent = total > 0 ? Math.min(100, Math.round((solved / total) * 100)) : 0;
                        const statusBadge =
                          solved > 0
                            ? `<span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:color-mix(in oklch, var(--ac) 15%, transparent);color:var(--ac);font-size:12px;font-weight:600">Đã nộp bài</span>`
                            : `<span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:var(--bg3);color:var(--fg3);font-size:12px">Chưa nộp</span>`;
                        return `
                  <tr>
                    <td style="color:var(--fg3)">${idx + 1}</td>
                    <td><b class="mono" style="color:var(--ac)">${esc(s.username)}</b></td>
                    <td style="font-weight:600">${esc(s.full_name || 'Chưa cập nhật')}</td>
                    <td style="text-align:center"><b style="color:var(--ac);font-size:14px">${solved}</b></td>
                    <td style="text-align:center;color:var(--fg2)">${total}</td>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px">
                        <div class="progress" style="flex:1">
                          <div style="width:${percent}%;background:var(--ac)"></div>
                        </div>
                        <span class="mono faint" style="font-size:11.5px;min-width:32px">${percent}%</span>
                      </div>
                    </td>
                    <td style="text-align:center">${statusBadge}</td>
                  </tr>`;
                      })
                      .join('')
                  : `<tr><td colspan="7" style="padding:32px;text-align:center;color:var(--fg3)">Không tìm thấy sinh viên nào phù hợp.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>`;
  }

  // ==========================================
  // SECTION: KỲ THI / CONTEST GẮN VỚI LỚP
  // ==========================================
  else if (resolvedTab === 'contests' && perms.grades) {
    const contestList = Array.isArray(classContests) ? classContests : null;
    const phaseText = { draft: 'Nháp', upcoming: 'Sắp diễn ra', running: 'Đang thi', ended: 'Đã kết thúc' };
    tabContent = `
      <div style="display:flex;flex-direction:column;gap:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <h3 style="margin:0;font-size:16.5px;font-weight:700">Kỳ thi &amp; Kiểm tra gắn với lớp (${contestList ? contestList.length : '…'})</h3>
            <div class="faint" style="font-size:13px">Sinh viên đã duyệt trong lớp tự động có quyền thi; mọi lần nộp code và điểm subtask được lưu tự động.</div>
          </div>
          ${
            perms.manage
              ? `<a class="btn-primary" href="#/contests?newForClass=${c.id}" style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px;text-decoration:none">
                  ➕ Tạo Contest cho lớp này
                </a>`
              : ''
          }
        </div>
        ${
          contestList === null
            ? '<div class="panel pad"><div class="faint" style="text-align:center;padding:24px">Đang tải danh sách kỳ thi của lớp…</div></div>'
            : contestList.length
              ? `<div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(310px, 1fr));gap:16px">
                  ${contestList
                    .map(
                      (ct) => `
                    <div class="panel pad" style="gap:12px">
                      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                        <div style="font-weight:700;font-size:15.5px;color:var(--fg)">${esc(ct.title)}</div>
                        <span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);background:${ct.phase === 'running' ? 'color-mix(in oklch, var(--ac) 15%, transparent)' : 'var(--bg3)'};color:${ct.phase === 'running' ? 'var(--ac)' : 'var(--fg2)'};font-size:12px;font-weight:700">${esc(phaseText[ct.phase] || ct.phase)}</span>
                      </div>
                      <div class="faint mono" style="font-size:12.5px">
                        <div>Bắt đầu: ${fmtDateTime(ct.startAt)}</div>
                        <div>Kết thúc: ${fmtDateTime(ct.endAt)}</div>
                      </div>
                      <div style="display:flex;align-items:center;gap:12px;font-size:13px;color:var(--fg2)">
                        <span>📝 <b>${ct.problemCount}</b> bài</span>
                        <span>👥 <b>${ct.participants}</b> thí sinh</span>
                        <span>📥 <b>${ct.submissions}</b> bài nộp</span>
                      </div>
                      <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:6px">
                        <a class="btn-dark" href="#/contests/${ct.id}/monitor" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">Giám sát</a>
                        <a class="btn-line" href="#/contests/${ct.id}/board" style="flex:1;height:32px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">Bảng điểm</a>
                        <a class="btn-line" href="/api/admin/contests/${ct.id}/export.csv" target="_blank" style="height:32px;padding:0 10px;font-size:12.5px;display:inline-flex;align-items:center;justify-content:center;text-decoration:none">CSV</a>
                      </div>
                    </div>`,
                    )
                    .join('')}
                </div>`
              : `<div class="panel pad" style="padding:36px;text-align:center;color:var(--fg3)">
                  Lớp này chưa gắn kỳ thi (Contest) nào.${perms.manage ? ' Bấm <b>"Tạo Contest cho lớp này"</b> để mở phòng thi trực tuyến tự động lưu kết quả.' : ''}
                </div>`
        }
      </div>`;
  }

  // ==========================================
  // SECTION: GOOGLE CLASSROOM
  // ==========================================
  else if (resolvedTab === 'google' && perms.manage) {
    tabContent = `
      <div class="panel pad" style="gap:16px;max-width:720px">
        <h3 style="margin:0;font-size:17px;font-weight:700">Liên kết với Lớp trên Google Classroom</h3>
        <p class="faint" style="margin:0;font-size:13.5px">
          Khi sinh viên trong lớp hoàn thành bài tập trên MiniJudge, hệ thống sẽ tự động gọi Google Classroom API để đánh dấu <b>ĐÃ NỘP (Turned in)</b> và đính kèm minh chứng mã nguồn sang Google Classroom.
        </p>

        ${
          googleStatus?.connected
            ? `<div style="display:flex;flex-direction:column;gap:12px;padding:16px;background:var(--bg3);border-radius:var(--r-md)">
                <div style="font-size:13.5px">Trạng thái Google: <b>Đã kết nối (${esc(googleStatus.email || '')})</b></div>
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                  <select class="ctl" data-google-course-select style="flex:1;min-width:220px">
                    <option value="">-- Đang tải danh sách lớp từ Google Classroom... --</option>
                  </select>
                  <button type="button" class="btn-dark" data-save-google-link>Lưu liên kết</button>
                </div>
                ${
                  c.google_course_id
                    ? `<div style="margin-top:10px;padding-top:12px;border-top:1px dashed var(--line);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
                        <div>
                          <div style="font-weight:600;font-size:14px">Đồng bộ danh sách sinh viên từ Google Classroom</div>
                          <div class="faint" style="font-size:12.5px">Kéo email và họ tên sinh viên từ lớp Google về MiniJudge.</div>
                        </div>
                        <button type="button" class="btn-primary" data-sync-google-students style="height:36px;font-size:13px">
                          👥 Đồng bộ sinh viên từ Classroom
                        </button>
                      </div>`
                    : ''
                }
              </div>`
            : `<div style="padding:16px;background:var(--bg3);border-radius:var(--r-md);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                <span style="font-size:13.5px">Bạn chưa kết nối tài khoản Google Classroom.</span>
                <button type="button" class="btn-dark" data-connect-google>Kết nối ngay</button>
              </div>`
        }
      </div>`;
  }

  // ==========================================
  // SECTION: ĐỘI NGŨ GIẢNG VIÊN & TRỢ GIẢNG (STAFF)
  // ==========================================
  else if (resolvedTab === 'staff' && !isTa) {
    const row = (m) => {
      const canRemove = (m.kind === 'co' ? perms.editCo : perms.editTa) || m.username === me?.username;
      return `
        <div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)">
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:14px">${esc(m.full_name || m.username)}</div>
            <div class="faint" style="font-size:12.5px"><span class="mono">@${esc(m.username)}</span>${m.last_seen ? ` · ${fmtAgo(m.last_seen)}` : ''}</div>
          </div>
          ${
            m.is_owner
              ? classRoleBadgeHtml('owner')
              : `${classRoleBadgeHtml(m.kind === 'ta' ? 'ta' : 'co')}
                 ${m.status === 'pending' ? '<span class="pill" style="padding:2px 8px;border-radius:var(--r-xs);font-size:11.5px;font-weight:600;border:1px dashed var(--tle);color:var(--tle)">Chờ đồng ý</span>' : ''}
                 ${canRemove ? `<button type="button" class="btn-ghost danger" data-remove-comanager="${m.id}" data-name="${esc(m.full_name || m.username)}" style="height:30px;padding:0 10px;font-size:12.5px">${m.username === me?.username ? 'Rời lớp' : m.status === 'pending' ? 'Hủy lời mời' : 'Gỡ'}</button>` : ''}`
          }
        </div>`;
    };

    const activeCoManagers = managers.filter((m) => m.kind === 'co' && m.status === 'active' && !m.is_owner);

    tabContent = `
      <div style="display:flex;flex-direction:column;gap:18px;max-width:740px">
        <div class="panel pad" style="gap:6px">
          <h3 style="margin:0;font-size:17px;font-weight:700">Đội ngũ Giảng viên &amp; Trợ giảng (${managers.length})</h3>
          <p class="faint" style="margin:0 0 6px;font-size:13.5px">
            <b>Đồng quản lý</b> (giảng viên, phải đồng ý lời mời): quyền như giảng viên chủ nhiệm, trừ xóa lớp và mời/gỡ đồng quản lý. <b>Trợ giảng</b> (giảng viên hoặc sinh viên): xử lý Hàng đợi hỗ trợ, xem bài nộp, duyệt sinh viên, giao bài — không xem bảng điểm.
          </p>
          ${managers.map(row).join('')}
        </div>

        ${
          perms.editCo || perms.editTa
            ? `<form data-add-comanager-form class="panel pad" style="gap:10px">
                <b style="font-size:14px">Thêm người phụ trách lớp</b>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <input class="ctl" name="username" placeholder="Tên đăng nhập (MSSV / username)" autocomplete="off" style="flex:1;min-width:200px" />
                  <select class="ctl" name="kind" style="width:auto">
                    <option value="ta">Trợ giảng</option>
                    ${perms.editCo ? '<option value="co">Mời đồng quản lý</option>' : ''}
                  </select>
                  <button class="btn-dark" type="submit">Thêm</button>
                </div>
                <span class="faint" style="font-size:12.5px">Đồng quản lý phải là tài khoản Giảng viên và chỉ có quyền sau khi bấm Đồng ý. Trợ giảng có hiệu lực ngay.</span>
              </form>`
            : ''
        }

        ${
          myRole === 'owner' && activeCoManagers.length > 0
            ? `<div class="panel pad" style="gap:10px">
                <b style="font-size:14px">Chuyển giao quyền chủ nhiệm lớp</b>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                  <select class="ctl" data-transfer-target style="flex:1;min-width:200px">
                    ${activeCoManagers.map((m) => `<option value="${m.id}">${esc(m.full_name || m.username)} (@${esc(m.username)})</option>`).join('')}
                  </select>
                  <button type="button" class="btn-ghost danger" data-transfer-ownership style="height:36px;padding:0 14px;font-size:13px;font-weight:600">🔄 Chuyển giao</button>
                </div>
                <span class="faint" style="font-size:12.5px">Chuyển quyền Giảng viên chủ nhiệm cho người nhận và bạn trở thành Đồng quản lý.</span>
              </div>`
            : ''
        }

        ${
          perms.deleteClass
            ? `<div class="panel pad" style="border-color:color-mix(in oklch, var(--wa) 40%, var(--line));gap:10px">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                  <div>
                    <b style="font-size:14px;color:var(--wa)">Xóa lớp học này</b>
                    <div class="faint" style="font-size:12.5px">Xóa phân công bài tập và danh sách liên kết sinh viên của lớp. Các bài nộp độc lập của sinh viên vẫn được bảo toàn.</div>
                  </div>
                  <button type="button" class="btn-ghost danger" data-delete-class="${c.id}" style="height:36px;padding:0 14px;font-weight:600">🗑️ Xóa lớp học</button>
                </div>
              </div>`
            : ''
        }
      </div>`;
  }

  const adminBanner = isAdminReadOnly
    ? `<div class="notice" data-admin-readonly-banner style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-left:3px solid var(--accent)">
        <span><b>👁 Chế độ Giám sát lớp học (Chỉ đọc)</b> — Quản trị viên chỉ xem thống kê, Hàng đợi hỗ trợ, bài nộp và bảng điểm của lớp này.</span>
        <a href="#/users" style="font-size:12.5px;font-weight:600;color:var(--accent);text-decoration:none">Quản trị tài khoản ↗</a>
      </div>`
    : '';

  return `
    <div class="class-2col" data-class-detail="${c.id}" data-active-tab="${esc(resolvedTab)}">
      ${leftRailHtml}
      <div class="class-2col-main">
        ${adminBanner}
        ${tabContent}
      </div>
    </div>`;
}

export async function render(ctx) {
  let classes = [];
  let googleStatus = { connected: false };
  let currentClass = null;
  let classDashboard = null;
  let supportQueue = [];
  let classSubs = null;
  let classContests = null;
  let subFilter = { student: '', problem: '', verdict: '' };
  let invites = [];
  let activeTab = '';
  let gradeSearch = '';
  let teacherFilter = 'all';
  let searchQuery = '';

  const mode = ctx.workspace?.mode || (ctx.me?.role === 'admin' ? 'admin' : ctx.me?.role === 'teacher' ? 'teacher' : 'ta');

  if (location.hash.includes('connected=1')) {
    toast('Đã kết nối thành công với Google Classroom!');
  }

  const isDetail = () => {
    const parts = location.hash.split('/');
    return parts.length >= 3 && parts[1] === 'classes' && Boolean(parts[2]?.split('?')[0]);
  };

  const getClassId = () => {
    const parts = location.hash.split('/');
    return parts[2] ? Number(parts[2].split('?')[0]) : null;
  };

  const getRequestedTabFromUrl = () => {
    const fromCtx = ctx.query?.get?.('tab') || ctx.workspace?.query?.get?.('tab');
    if (fromCtx) return fromCtx;
    const qPart = location.hash.split('?')[1] || '';
    return new URLSearchParams(qPart).get('tab') || '';
  };

  async function loadData() {
    if (mode === 'teacher') {
      try {
        googleStatus = await api('/api/classroom/status');
      } catch {
        googleStatus = { connected: false };
      }
    } else {
      googleStatus = { connected: false };
    }

    const detailId = getClassId();
    if (detailId) {
      try {
        const [clsData, dashData, queueData, allCls] = await Promise.all([
          api(`/api/classes/${detailId}`),
          api(`/api/classes/${detailId}/dashboard`).catch(() => null),
          api(`/api/classes/${detailId}/support-queue`).catch(() => ({ items: [] })),
          mode === 'ta' ? api('/api/classes').catch(() => []) : Promise.resolve(classes),
        ]);
        if (currentClass?.classroom?.id !== clsData?.classroom?.id) {
          classSubs = null;
          classContests = null;
        }
        currentClass = clsData;
        classDashboard = dashData;
        supportQueue = Array.isArray(queueData?.items) ? queueData.items : [];
        if (Array.isArray(allCls) && allCls.length) classes = allCls;

        const urlTab = getRequestedTabFromUrl();
        const myRole = currentClass?.myRole || (mode === 'admin' ? 'admin' : mode === 'ta' ? 'ta' : 'owner');
        const perms = currentClass?.perms || {};
        if (urlTab) {
          activeTab = normalizeClassTab(urlTab, { myRole, perms });
        } else if (!activeTab) {
          if (myRole === 'ta' || mode === 'ta') {
            activeTab = 'support';
          } else if (currentClass?.pendingRequests?.length && perms.assist) {
            activeTab = 'students';
          } else {
            activeTab = 'dashboard';
          }
        } else {
          activeTab = normalizeClassTab(activeTab, { myRole, perms });
        }
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
        location.hash = '#/classes';
        return;
      }
    } else {
      currentClass = null;
      classDashboard = null;
      supportQueue = [];
      classSubs = null;
      classContests = null;
      try {
        classes = await api('/api/classes');
      } catch {
        classes = [];
      }
      invites = mode === 'teacher' ? await api('/api/my-class-invites').catch(() => []) : [];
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

  function renderClassList() {
    if (ctx.setHead) {
      if (mode === 'ta') {
        ctx.setHead({ crumb: 'Lớp trợ giảng', title: 'Lớp tôi trợ giảng', actions: '' });
      } else if (mode === 'admin') {
        ctx.setHead({ crumb: 'Giám sát (Chỉ đọc) › Lớp học toàn hệ thống', title: 'Giám sát lớp học (Chỉ đọc)', actions: '' });
      } else {
        ctx.setHead({
          crumb: 'Quản lý lớp',
          title: 'Lớp học của tôi',
          actions: `
            ${
              googleStatus.connected
                ? `
              <div style="height:36px;box-sizing:border-box;display:inline-flex;align-items:center;gap:8px;padding:0 12px;background:color-mix(in oklch, var(--ac) 12%, transparent);border:1px solid color-mix(in oklch, var(--ac) 30%, transparent);border-radius:var(--r-sm);font-size:13px;line-height:1">
                <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--ac);flex-shrink:0"></span>
                <span style="color:var(--fg);font-weight:600;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(googleStatus.email)}">${esc(googleStatus.email)}</span>
                <button type="button" class="btn-ghost danger" data-disconnect-google title="Ngắt kết nối Google Classroom" style="height:22px;padding:0 7px;font-size:11.5px;font-weight:600">Ngắt</button>
              </div>
              <button type="button" class="btn-line" data-import-google-class style="height:36px;display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:600">
                <span>📥</span> Nhập lớp Classroom
              </button>
            `
                : ''
            }
            <button type="button" class="btn-dark" data-new-class style="height:36px;display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:600">
              + Tạo Lớp Học Mới
            </button>
          `,
        });
      }
    }

    ctx.page.innerHTML = renderClassListViewHtml({
      classes,
      mode,
      googleStatus,
      invites,
      teacherFilter,
      searchQuery,
    });
  }

  function renderClassDetail() {
    const c = currentClass.classroom;
    const perms = currentClass.perms || {};
    const myRole = currentClass.myRole || (mode === 'admin' ? 'admin' : mode === 'ta' ? 'ta' : 'owner');
    activeTab = normalizeClassTab(activeTab, { myRole, perms });

    if (activeTab === 'submissions' && classSubs === null) queueMicrotask(loadClassSubs);
    if (activeTab === 'contests' && classContests === null && perms.grades) queueMicrotask(loadClassContests);

    if (ctx.setHead) {
      const rootLabel = mode === 'admin' ? 'Giám sát lớp học' : mode === 'ta' ? 'Lớp trợ giảng' : 'Lớp của tôi';
      ctx.setHead({
        crumb: `<a href="#/classes" style="color:inherit;text-decoration:none">${rootLabel}</a> / <span class="mono">${esc(c.class_code)}</span>`,
        title: c.name,
        actions: `
          <a class="btn-dark" href="/#/class/${c.id}" target="_blank" style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;text-decoration:none">
            🏫 Vào lớp học ↗
          </a>
          ${
            perms.grades
              ? `<a class="btn-line" href="/api/classes/${c.id}/export-gradebook" target="_blank" style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px;text-decoration:none">
                  📊 Bảng Điểm
                </a>${
                  perms.manage
                    ? `<a class="btn-line" href="/api/classes/${c.id}/export-dossier" target="_blank" style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px;text-decoration:none">
                        📦 Hồ Sơ ZIP
                      </a>`
                    : ''
                }`
              : ''
          }
          <a class="btn-line" href="#/classes" style="height:36px;display:inline-flex;align-items:center;gap:6px;font-size:13.5px;text-decoration:none">
            ← Quay lại
          </a>
        `,
      });
    }

    ctx.page.innerHTML = renderClassDetailViewHtml({
      currentClass,
      classDashboard,
      supportQueue,
      classSubs,
      classContests,
      subFilter,
      gradeSearch,
      activeTab,
      googleStatus,
      mode,
      me: ctx.me,
      allClasses: classes,
    });

    if (activeTab === 'google' && perms.manage && googleStatus.connected) {
      loadGoogleCourses(c.google_course_id);
    }
  }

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
        ${courses
          .map(
            (crs) => `
          <option value="${esc(crs.id)}" ${crs.id === selectedCourseId ? 'selected' : ''}>
            ${esc(crs.name)} ${crs.section ? `(${esc(crs.section)})` : ''}
          </option>
        `,
          )
          .join('')}
      `;
    } catch (err) {
      sel.innerHTML = `<option value="">Lỗi: ${esc(err.message)}</option>`;
    }
  }

  async function refreshSupportQueue() {
    if (!currentClass?.classroom?.id) return;
    try {
      const res = await api(`/api/classes/${currentClass.classroom.id}/support-queue`);
      supportQueue = Array.isArray(res?.items) ? res.items : [];
      draw();
      toast('Đã làm mới Hàng đợi hỗ trợ');
    } catch (err) {
      toast(`Lỗi: ${err.message}`);
    }
  }

  const handleClick = async (e) => {
    const t = e.target;

    // Chuyển mục trong Left Rail 2-cột
    const tabBtn = t.closest('[data-tab]');
    if (tabBtn) {
      const nextTab = tabBtn.dataset.tab;
      const myRole = currentClass?.myRole || mode;
      const perms = currentClass?.perms || {};
      activeTab = normalizeClassTab(nextTab, { myRole, perms });
      if (currentClass?.classroom?.id) {
        try {
          history.replaceState(null, '', `#/classes/${currentClass.classroom.id}?tab=${activeTab}`);
        } catch {}
      }
      draw();
      if (activeTab === 'submissions' && classSubs === null) loadClassSubs();
      if (activeTab === 'contests' && classContests === null) loadClassContests();
      return;
    }

    // Sao chép mã mời vào lớp
    const copyCodeBtn = t.closest('[data-copy-class-code]');
    if (copyCodeBtn) {
      const code = copyCodeBtn.dataset.copyClassCode || '';
      try {
        await navigator.clipboard.writeText(code);
        toast(`Đã sao chép mã lớp ${code}`);
      } catch {
        toast(`Mã lớp: ${code}`);
      }
      return;
    }

    // Làm mới Hàng đợi hỗ trợ
    if (t.closest('[data-refresh-support-queue]')) {
      await refreshSupportQueue();
      return;
    }

    // Chuyển sang xem lịch sử bài nộp của 1 sinh viên từ Hàng đợi hỗ trợ
    const filterStudentBtn = t.closest('[data-filter-student-subs]');
    if (filterStudentBtn) {
      subFilter = { student: filterStudentBtn.dataset.filterStudentSubs || '', problem: '', verdict: '' };
      classSubs = null;
      activeTab = 'submissions';
      if (currentClass?.classroom?.id) {
        try {
          history.replaceState(null, '', `#/classes/${currentClass.classroom.id}?tab=submissions`);
        } catch {}
      }
      draw();
      loadClassSubs();
      return;
    }

    // Trả lời lời mời đồng quản lý
    const inviteBtn = t.closest('[data-invite-accept],[data-invite-decline]');
    if (inviteBtn) {
      const accept = inviteBtn.hasAttribute('data-invite-accept');
      const id = inviteBtn.dataset.inviteAccept || inviteBtn.dataset.inviteDecline;
      try {
        await api(`/api/classes/${id}/invite/${accept ? 'accept' : 'decline'}`, { method: 'POST' });
        toast(accept ? 'Đã nhận làm đồng quản lý' : 'Đã từ chối lời mời');
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
      return;
    }

    // Xem chi tiết một bài nộp (từ Hàng đợi hỗ trợ hoặc tab Bài nộp)
    const subBtn = t.closest('[data-view-sub],[data-open-sub]');
    if (subBtn) {
      const subId = subBtn.dataset.viewSub || subBtn.dataset.openSub;
      if (subId) showSubmission(subId);
      return;
    }

    // Gỡ đồng quản lý / trợ giảng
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
        cta: 'Ngắt kết nối',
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
        cta: 'Xóa lớp',
      });
      if (!ok) return;
      await api(`/api/classes/${delId}`, { method: 'DELETE' });
      toast('Đã xóa lớp học');
      if (isDetail()) {
        location.hash = '#/classes';
      } else {
        loadData();
      }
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
        body: { googleCourseId },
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
      const assign = currentClass.assignments?.find((a) => a.id === assignId);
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
        body: `Bạn sẽ chuyển quyền Giảng viên chủ nhiệm của lớp này cho ${targetName.trim()}. Bạn sẽ tiếp tục là Đồng quản lý của lớp.`,
        cta: 'Chuyển giao',
      });
      if (!ok) return;
      try {
        await api(`/api/classes/${currentClass.classroom.id}/transfer`, {
          method: 'POST',
          body: { targetUserId: Number(targetId) },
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
      return;
    }
    if (e.target.matches('[data-class-search]')) {
      searchQuery = e.target.value;
      draw();
    }
  };

  const handleChange = (e) => {
    if (e.target.matches('[data-teacher-filter]')) {
      teacherFilter = e.target.value;
      draw();
      return;
    }
    if (e.target.matches('[data-ta-class-switcher]')) {
      const nextId = e.target.value;
      if (nextId) location.hash = `#/classes/${nextId}?tab=support`;
    }
  };

  ctx.page.addEventListener('click', handleClick);
  ctx.page.addEventListener('input', handleInput);
  ctx.page.addEventListener('change', handleChange);

  let subsLoading = false;
  async function loadClassSubs() {
    if (subsLoading || !currentClass?.classroom?.id) return;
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

  let contestsLoading = false;
  async function loadClassContests() {
    if (contestsLoading || !currentClass?.classroom?.id) return;
    contestsLoading = true;
    try {
      classContests = await api(`/api/classes/${currentClass.classroom.id}/contests`);
    } catch {
      classContests = [];
    }
    contestsLoading = false;
    if (activeTab === 'contests') draw();
  }

  // Mở Drawer kiểm tra mã nguồn và bộ test của bài nộp (dùng chung cho Hàng đợi hỗ trợ & Bài nộp lớp)
  async function showSubmission(id) {
    if (!currentClass?.classroom?.id) return;
    let s;
    try {
      s = await api(`/api/classes/${currentClass.classroom.id}/submissions/${id}`);
    } catch (err) {
      return toast(`Lỗi: ${err.message}`);
    }
    const lang = s.lang || 'c';
    const codeData = highlightCode(s.source || '', lang);
    const lineCount = (s.source || '').split('\n').length;
    const tests = (s.tests || []).length
      ? s.tests
          .map(
            (t, i) => `<div style="display:grid;grid-template-columns:44px 1fr 80px 84px;gap:10px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line);font-size:13.5px">
              <span class="mono muted">#${i + 1}</span>${vText(t.verdict)}<span class="mono muted" style="text-align:right">${t.time_ms ?? 0} ms</span><span class="mono muted" style="text-align:right">${t.memory_kb ?? 0} KB</span></div>`,
          )
          .join('')
      : '';

    const drawer = openDrawer({
      wide: true,
      title: `<b class="mono" style="font-weight:600;font-size:16px">#${s.id}</b>${vText(s.verdict)}`,
      html: `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;font-size:13.5px">
          <div style="display:flex;flex-direction:column">
            <span class="faint" style="font-size:12px">Sinh viên</span>
            <b style="font-weight:600;margin-top:2px">${esc(s.full_name || s.username)} <span class="mono faint" style="font-size:12px">(@${esc(s.username)})</span></b>
          </div>
          <div style="display:flex;flex-direction:column">
            <span class="faint" style="font-size:12px">Bài tập</span>
            <a href="/#/problem/${encodeURIComponent(s.problem_id)}" target="_blank" style="color:var(--accent);font-weight:600;text-decoration:none;margin-top:2px">
              ${esc(s.problem_id)} · ${s.tests_passed ?? 0}/${s.test_count ?? 0} test ↗
            </a>
          </div>
          <div style="display:flex;flex-direction:column">
            <span class="faint" style="font-size:12px">Thời điểm</span>
            <span class="mono" style="margin-top:2px">${fmtDateTime(s.created_at)}</span>
          </div>
        </div>
        ${tests || s.compile_log ? `<div style="border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden">${tests}${s.compile_log ? `<pre class="celog" style="border:0;border-radius:0;max-height:160px">${esc(s.compile_log)}</pre>` : ''}</div>` : ''}
        ${s.fail_output ? `<div style="display:flex;flex-direction:column;gap:4px"><span style="font-size:12px;font-weight:600;color:var(--wa);text-transform:uppercase;letter-spacing:.04em">Kết quả in ra gây sai test:</span><pre class="celog" style="border:1px solid color-mix(in oklch, var(--wa) 40%, var(--line));background:color-mix(in oklch, var(--wa) 6%, var(--bg2));color:var(--fg);max-height:140px;white-space:pre-wrap;font-size:13px">${esc(s.fail_output)}</pre></div>` : ''}
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:12.5px;font-weight:700;color:var(--fg3);text-transform:uppercase;letter-spacing:.04em">Mã nguồn</span>
              <span class="pill" style="font-size:11px;padding:1px 7px;background:var(--bg3);border:1px solid var(--line2);color:var(--accent);font-weight:700;text-transform:uppercase">${esc(lang)}</span>
              <span class="faint mono" style="font-size:11.5px">${lineCount} dòng · ${(s.source || '').length} bytes</span>
            </div>
            <button class="btn-line" data-copy-source type="button" style="height:26px;font-size:11.5px;padding:0 10px;display:inline-flex;align-items:center;gap:5px">
              📋 Sao chép code
            </button>
          </div>
          <div class="code-viewer-panel">
            <pre class="code-gutter">${codeData.gutter}</pre>
            <pre class="sub-code code-content" tabindex="0">${codeData.html}</pre>
          </div>
        </div>`,
      footer: '',
    });

    drawer.el.querySelector('[data-copy-source]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(s.source || '');
        toast('Đã sao chép mã nguồn vào clipboard');
      } catch {
        toast('Không thể sao chép');
      }
    });
  }

  ctx.page.addEventListener('submit', async (e) => {
    const subForm = e.target.closest('[data-sub-filter-form]');
    if (subForm) {
      e.preventDefault();
      subFilter = {
        student: subForm.student.value.trim(),
        problem: subForm.problem.value.trim(),
        verdict: subForm.verdict.value,
      };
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
      const res = await api(`/api/classes/${currentClass.classroom.id}/co-managers`, {
        method: 'POST',
        body: { username, kind },
      });
      currentClass.managers = res.managers;
      toast(kind === 'ta' ? 'Đã giao trợ giảng' : res.invited ? 'Đã gửi lời mời — chờ giảng viên đó đồng ý' : 'Đã cập nhật');
      draw();
    } catch (err) {
      toast(`Lỗi: ${err.message}`);
    }
  });

  ctx.actions()?.addEventListener('click', handleClick);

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
      <div class="dialog" style="width:min(600px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-size:24px">🌐</span>
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:700">Lớp học trên Google Classroom của bạn</h3>
            <div class="faint" style="font-size:13px">Chọn lớp để nhập thành lớp mới trên MiniJudge hoặc kết nối dữ liệu</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;max-height:420px;overflow-y:auto">
          ${courses
            .map((crs) => {
              const alreadyLinked = classes.find((c) => c.google_course_id === crs.id);
              return `
              <div style="border:1px solid var(--line);border-radius:var(--r-md);padding:14px 16px;background:var(--bg3);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
                <div>
                  <div style="font-weight:700;font-size:15px;color:var(--fg)">${esc(crs.name)}</div>
                  <div class="faint" style="font-size:12.5px">${esc(crs.section || 'Chưa có phân ban')} · Mã tham gia: <code>${esc(crs.enrollmentCode || '—')}</code></div>
                  ${alreadyLinked ? `<div style="font-size:12px;color:var(--ac);font-weight:600;margin-top:2px">✓ Đã liên kết với lớp "${esc(alreadyLinked.name)}"</div>` : ''}
                </div>
                <div style="display:flex;gap:6px">
                  ${
                    alreadyLinked
                      ? `<span class="pill" style="padding:4px 8px;border-radius:var(--r-xs);background:color-mix(in oklch, var(--ac) 15%, transparent);color:var(--ac);font-size:12px;font-weight:600">Đã nhập</span>`
                      : `<button type="button" class="btn-primary" data-import-this-course="${esc(crs.id)}" data-course-name="${esc(crs.name)}" data-course-section="${esc(crs.section || '')}" style="height:34px;font-size:13px;padding:0 14px">
                          ➕ Nhập vào MiniJudge
                        </button>`
                  }
                </div>
              </div>`;
            })
            .join('')}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button type="button" class="btn-ghost" data-cancel>Đóng</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelectorAll('[data-import-this-course]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const googleCourseId = btn.dataset.importThisCourse;
        const name = btn.dataset.courseName;
        const subject = btn.dataset.courseSection || 'KTLT';
        btn.disabled = true;
        btn.textContent = 'Đang nhập...';
        try {
          await api('/api/classes', {
            method: 'POST',
            body: { name, subject, semester: 'HK1 2026-2027', googleCourseId },
          });
          toast(`Đã nhập thành công lớp "${name}" vào MiniJudge!`);
          overlay.remove();
          loadData();
        } catch (err) {
          toast(`Lỗi: ${err.message}`);
          btn.disabled = false;
          btn.textContent = '➕ Nhập vào MiniJudge';
        }
      });
    });
  }

  function showNewClassModal() {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(500px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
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
          <button type="button" class="btn-ghost" data-cancel>Hủy</button>
          <button type="button" class="btn-primary" data-save>Tạo lớp</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('[data-save]')?.addEventListener('click', async () => {
      const name = overlay.querySelector('[data-class-name]').value.trim();
      const subject = overlay.querySelector('[data-class-subject]').value.trim();
      const semester = overlay.querySelector('[data-class-semester]').value.trim();
      if (!name) return toast('Vui lòng nhập tên lớp học');
      try {
        await api('/api/classes', { method: 'POST', body: { name, subject, semester } });
        toast('Tạo lớp học thành công!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  function showImportModal() {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(580px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Nhập Danh Sách Sinh Viên &amp; Cấp Mật Khẩu</h3>
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">
              Dán danh sách MSSV (hoặc MSSV, Họ tên, Ngày sinh):
            </label>
            <textarea class="ctl" data-import-text rows="8" placeholder="Mỗi sinh viên 1 dòng. Hỗ trợ định dạng copy từ Excel:&#10;5951071001   Nguyễn Văn An   15/08/2005&#10;5951071002   Trần Thị Bình   20/11/2005" style="width:100%;height:auto;padding:10px;font-family:var(--font-code);font-size:13px;resize:vertical"></textarea>
          </div>
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Quy chuẩn Mật khẩu mặc định cấp cho sinh viên:</label>
            <div style="display:flex;flex-direction:column;gap:8px">
              <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                <input type="radio" name="pwd-pattern" value="dob" checked />
                <span>🎂 <b>Theo ngày sinh ddmmyyyy</b> (VD: 15/08/2005 → <code>15082005</code>)</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;cursor:pointer">
                <input type="radio" name="pwd-pattern" value="mssv" />
                <span>🆔 <b>Trùng với MSSV</b></span>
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
          <button type="button" class="btn-ghost" data-cancel>Hủy</button>
          <button type="button" class="btn-primary" data-do-import>Tiến hành cấp tài khoản</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('[data-do-import]')?.addEventListener('click', async () => {
      const rawText = overlay.querySelector('[data-import-text]').value.trim();
      if (!rawText) return toast('Vui lòng dán danh sách sinh viên');
      const pattern = overlay.querySelector('input[name="pwd-pattern"]:checked').value;
      const customPassword = overlay.querySelector('[data-custom-pwd]').value.trim();
      const lines = rawText.split('\n');
      const students = [];
      for (const line of lines) {
        const parts = line
          .split(/[\t,;]+/)
          .map((p) => p.trim())
          .filter(Boolean);
        if (!parts.length) continue;
        const mssv = parts[0] || '';
        const fullName = parts[1] || '';
        const dob = parts[2] || '';
        if (mssv) students.push({ mssv, fullName, dob });
      }
      if (!students.length) return toast('Không tìm thấy MSSV hợp lệ nào');
      try {
        const res = await api(`/api/classes/${currentClass.classroom.id}/students/import`, {
          method: 'POST',
          body: { students, passwordPattern: pattern, customPassword },
        });
        toast(`Thành công! Đã cấp mới ${res.createdCount} và liên kết ${students.length} sinh viên vào lớp.`);
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  function showResetPasswordModal(student) {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(480px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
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
              <span>🔑 <b>Mật khẩu mới tự nhập:</b></span>
              <input class="ctl" data-reset-custom placeholder="VD: KTLT@123" style="width:130px;height:28px;font-size:12px;padding:2px 8px" />
            </label>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button type="button" class="btn-ghost" data-cancel>Hủy</button>
          <button type="button" class="btn-primary" data-confirm-reset>Xác nhận đổi mật khẩu</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('[data-confirm-reset]')?.addEventListener('click', async () => {
      const pattern = overlay.querySelector('input[name="reset-type"]:checked').value;
      const dob = overlay.querySelector('[data-reset-dob]').value.trim();
      const customPassword = overlay.querySelector('[data-reset-custom]').value.trim();
      try {
        const res = await api(`/api/classes/${currentClass.classroom.id}/students/${student.id}/reset-password`, {
          method: 'POST',
          body: { pattern, dob, customPassword },
        });
        toast(`Đã reset mật khẩu thành công! Mật khẩu mới: ${res.newPassword}`);
        overlay.remove();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  async function showNewAssignmentModal() {
    let sets = [];
    try {
      sets = await api(`/api/classes/${currentClass.classroom.id}/assignable-sets`);
    } catch {
      sets = [];
    }
    const setList = Array.isArray(sets) ? sets : sets.sets || [];

    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="dialog" style="width:min(540px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
        <h3 style="margin:0;font-size:18px;font-weight:700">Giao Bài Tập Tuần / Tạo Bài Kiểm Tra</h3>
        <div style="display:flex;flex-direction:column;gap:14px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tên bài thực hành / Tiêu đề kiểm tra *</label>
            <input class="ctl" data-assign-title placeholder="VD: Kiểm tra 45 phút - Con trỏ &amp; Cấp phát động" style="width:100%" />
          </div>
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Chọn Khối bài tập từ Ngân hàng đề *</label>
            <select class="ctl" data-assign-set style="width:100%">
              <option value="">-- Chọn khối bài tập --</option>
              ${setList
                .map(
                  (s) => `
                <option value="${esc(s.id)}">${esc(s.title)} (${s.problem_count || s.problems?.length || 0} bài)</option>
              `,
                )
                .join('')}
            </select>
          </div>
          <div style="border:1px solid var(--line);border-radius:var(--r-md);padding:14px;background:var(--bg3);display:flex;flex-direction:column;gap:12px">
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
                    <option value="1" selected>Khóa test case (Chỉ hiện AC/WA)</option>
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
          <button type="button" class="btn-ghost" data-cancel>Hủy</button>
          <button type="button" class="btn-primary" data-save-assign>Giao bài</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const timedCheckbox = overlay.querySelector('[data-is-timed]');
    const timedOptions = overlay.querySelector('[data-timed-options]');
    const deadlineBox = overlay.querySelector('[data-deadline-box]');

    timedCheckbox?.addEventListener('change', () => {
      timedOptions.style.display = timedCheckbox.checked ? 'flex' : 'none';
      deadlineBox.style.display = timedCheckbox.checked ? 'none' : 'block';
    });

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('[data-save-assign]')?.addEventListener('click', async () => {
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
      const deadline = !isTimed && deadlineVal ? new Date(deadlineVal).getTime() + (24 * 3600 * 1000 - 1000) : null;

      if (!title || !problemSetId) return toast('Vui lòng nhập tiêu đề và chọn khối bài tập');
      try {
        await api(`/api/classes/${currentClass.classroom.id}/assignments`, {
          method: 'POST',
          body: { title, problemSetId, deadline, isTimed, durationMinutes, startAt, endAt, hideSolutions },
        });
        toast('Giao bài tập thành công!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  async function showEditAssignmentModal(assign) {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';

    const fmtDt = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
    const fmtDateOnly = (ts) => (ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '');

    const startVal = fmtDt(assign.start_at);
    const endVal = fmtDt(assign.end_at);
    const deadlineVal = fmtDateOnly(assign.deadline);

    overlay.innerHTML = `
      <div class="dialog" style="width:min(540px, 95vw);padding:24px;border-radius:var(--r-lg);background:var(--bg2);display:flex;flex-direction:column;gap:18px">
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
          <div data-edit-timed-options style="display:${assign.is_timed ? 'flex' : 'none'};flex-direction:column;gap:12px;background:var(--bg3);padding:14px;border-radius:var(--r-sm);border:1px solid var(--line)">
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
              <option value="1" ${assign.hide_solutions ? 'selected' : ''}>🔒 Ẩn kết quả chi tiết &amp; test ẩn</option>
              <option value="0" ${!assign.hide_solutions ? 'selected' : ''}>🔓 Mở toàn bộ test case cho sinh viên xem</option>
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px">
          <button type="button" class="btn-ghost" data-cancel>Hủy</button>
          <button type="button" class="btn-primary" data-save-edit>Lưu thay đổi</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const timedCheckbox = overlay.querySelector('[data-edit-timed]');
    const timedOptions = overlay.querySelector('[data-edit-timed-options]');
    const deadlineBox = overlay.querySelector('[data-edit-deadline-box]');

    timedCheckbox?.addEventListener('change', () => {
      timedOptions.style.display = timedCheckbox.checked ? 'flex' : 'none';
      deadlineBox.style.display = timedCheckbox.checked ? 'none' : 'block';
    });

    overlay.querySelector('[data-cancel]')?.addEventListener('click', () => overlay.remove());
    overlay.querySelector('[data-save-edit]')?.addEventListener('click', async () => {
      const title = overlay.querySelector('[data-edit-title]').value.trim();
      const isTimed = timedCheckbox.checked;
      const durationMinutes = Number(overlay.querySelector('[data-edit-duration]').value) || 45;
      const hideSolutions = overlay.querySelector('[data-edit-hide-solutions]').value === '1';

      const startAtVal = overlay.querySelector('[data-edit-start]').value;
      const endAtVal = overlay.querySelector('[data-edit-end]').value;
      const deadlineVal = overlay.querySelector('[data-edit-deadline]').value;

      const startAt = startAtVal ? new Date(startAtVal).getTime() : null;
      const endAt = endAtVal ? new Date(endAtVal).getTime() : null;
      const deadline = !isTimed && deadlineVal ? new Date(deadlineVal).getTime() + (24 * 3600 * 1000 - 1000) : null;

      if (!title) return toast('Vui lòng nhập tiêu đề bài');
      try {
        await api(`/api/classes/${currentClass.classroom.id}/assignments/${assign.id}`, {
          method: 'PUT',
          body: { title, deadline, isTimed, durationMinutes, startAt, endAt, hideSolutions },
        });
        toast('Đã cập nhật bài tập!');
        overlay.remove();
        loadData();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  await loadData();

  return () => {
    ctx.page.removeEventListener('click', handleClick);
    ctx.page.removeEventListener('input', handleInput);
    ctx.page.removeEventListener('change', handleChange);
    ctx.actions()?.removeEventListener('click', handleClick);
  };
}

export const mount = render;
