import { api } from '../api.js?v=548eb69b';
import { esc, renderAvatar } from '../ui.js?v=2934f81a';
import { fmtDateTime, pad } from './kit.js?v=dafb460a';

const RANGES = [
  ['today', 'Hôm nay'],
  ['7d', '7 ngày'],
  ['30d', '30 ngày'],
];
const RANGE_WORD = { today: 'hôm nay', '7d': '7 ngày', '30d': '30 ngày' };
const REFRESH_MS = 3000;
const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const DAY_CODES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const fmtNum = (n) => Number(n || 0).toLocaleString('vi-VN');
const delta = (cur, prev, unit = '%', points = false) => {
  if (points) {
    const d = (cur || 0) - (prev || 0);
    return [`${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)} điểm so với kỳ trước`, d > 0 ? 'var(--ac)' : d < 0 ? 'var(--wa)' : 'var(--fg3)'];
  }
  if (!prev) return [cur ? 'kỳ trước chưa có bài nộp' : '—', 'var(--fg3)'];
  const p = Math.round(((cur - prev) / prev) * 100);
  return [`${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p)}${unit} so với kỳ trước`, p > 0 ? 'var(--ac)' : p < 0 ? 'var(--wa)' : 'var(--fg3)'];
};

function kpiCard(label, value, [text, color]) {
  return `<div class="kpi"><span class="label">${label}</span><span class="value">${value}</span><span class="delta" style="color:${color}">${text}</span></div>`;
}

function classKindBadge(myKind) {
  if (myKind === 'owner') {
    return '<span class="class-role-pill class-role-pill--owner">Giảng viên chính</span>';
  }
  if (myKind === 'co') {
    return '<span class="class-role-pill class-role-pill--co">Đồng giảng viên</span>';
  }
  if (myKind === 'ta') {
    return '<span class="class-role-pill class-role-pill--ta">Trợ giảng</span>';
  }
  return '';
}

/* 1. Bản đồ nhiệt "Cày code" 24/7 (Punch Card Heatmap theo tuần) */
function punchCardHtml(punch) {
  if (!punch || !punch.matrix) return '';
  const max = Math.max(1, punch.max);
  const width = 640;
  const height = 210;
  const leftM = 44;
  const topM = 26;
  const stepX = (width - leftM - 20) / 23;
  const stepY = (height - topM - 20) / 6;

  const circles = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      const count = punch.matrix[d][h] || 0;
      const cx = (leftM + h * stepX).toFixed(1);
      const cy = (topM + d * stepY).toFixed(1);
      if (count === 0) {
        circles.push(`<circle cx="${cx}" cy="${cy}" r="2" fill="var(--line2)" opacity="0.35"><title>${DAYS[d]}, ${h}:00 – Chưa có bài nộp</title></circle>`);
      } else {
        const ratio = count / max;
        const r = (3 + ratio * 8.5).toFixed(1);
        const fill = ratio > 0.6 ? 'var(--accent)' : ratio > 0.3 ? 'var(--ring)' : 'var(--fg2)';
        const glow = ratio > 0.6 ? `filter="drop-shadow(0 0 4px var(--accent))"` : '';
        circles.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${glow} opacity="${(0.55 + ratio * 0.45).toFixed(2)}" style="cursor:pointer">
          <title>${DAYS[d]}, ${pad(h)}:00 – ${count} bài nộp</title>
        </circle>`);
      }
    }
  }

  const hourLabels = [0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => {
    const x = (leftM + h * stepX).toFixed(1);
    return `<text x="${x}" y="14" text-anchor="middle" font-size="11" fill="var(--fg3)" font-family="var(--font-code)">${h}h</text>`;
  });

  const dayLabels = DAY_CODES.map((name, d) => {
    const y = (topM + d * stepY + 4).toFixed(1);
    return `<text x="12" y="${y}" font-size="12" font-weight="600" fill="var(--fg2)">${name}</text>`;
  });

  const peakDay = DAYS[punch.peak?.day ?? 0] || '—';
  const peakHour = punch.peak ? `${pad(punch.peak.hour)}:00` : '—';
  const peakCount = punch.peak?.count || 0;

  return `
    <div class="panel pad" style="gap:14px;min-width:0;display:flex;flex-direction:column;justify-content:space-between;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;flex-direction:column;gap:2px;">
          <b style="font-weight:600;font-size:15px;display:inline-flex;align-items:center;gap:6px;">
            <span>🔥 Bản đồ nhiệt "Cày code" 24/7 (Theo tuần)</span>
          </b>
          <span class="faint" style="font-size:12.5px">Mật độ nộp bài theo từng khung giờ trong tuần</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;font-size:12px;background:var(--bg3);padding:4px 10px;border-radius:var(--r-md);border:1px solid var(--line2);">
          <span style="color:var(--accent);">★ Đỉnh điểm:</span>
          <b>${peakDay} lúc ${peakHour}</b>
          <span class="mono" style="color:var(--ac);font-weight:600;">(${peakCount} bài)</span>
        </div>
      </div>

      <div style="width:100%;overflow-x:auto;">
        <svg viewBox="0 0 ${width} ${height}" style="width:100%;min-width:520px;height:auto;display:block;">
          ${dayLabels.join('')}
          ${hourLabels.join('')}
          ${circles.join('')}
        </svg>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--fg3);padding-top:4px;border-top:1px dashed var(--line);">
        <span>Chấm to &amp; sáng hơn = nộp bài nhiều hơn trong khung giờ</span>
        <span>Tổng cộng: <b class="num" style="color:var(--fg);">${punch.total || 0} bài nộp</b></span>
      </div>
    </div>`;
}

/* 2. Biểu đồ theo khung giờ và số lượng */
function chartHtml(series) {
  if (!series || !series.vals) return '';
  const vals = series.vals;
  const max = Math.max(1, ...vals);
  const total = vals.reduce((a, b) => a + b, 0);
  const n = vals.length;
  const pts = vals.map((v, i) => `${((i / Math.max(1, n - 1)) * 600).toFixed(1)},${(170 - (v / max) * 150).toFixed(1)}`).join(' ');

  return `
    <div class="panel pad" style="gap:14px;min-width:0;display:flex;flex-direction:column;justify-content:space-between;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;flex-direction:column;gap:2px;">
          <b style="font-weight:600;font-size:15px;display:inline-flex;align-items:center;gap:6px;">
            <span>📈 Số bài nộp theo ${series.unit}</span>
          </b>
          <span class="faint" style="font-size:12.5px">Nhận diện biến động theo khung giờ và số lượng</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;font-size:12px;background:var(--bg3);padding:4px 10px;border-radius:var(--r-md);border:1px solid var(--line2);">
          <span style="color:var(--accent);">★ Cao nhất:</span>
          <b>${max} bài / ${series.unit}</b>
        </div>
      </div>

      <div class="chart" style="height:190px;">
        <div class="grid"><span></span><span></span><span></span><span></span></div>
        <svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-label="Biểu đồ số bài nộp">
          <defs>
            <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.28" />
              <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.0" />
            </linearGradient>
          </defs>
          <polygon points="0,176 ${pts} 600,176" fill="url(#chartGrad)"></polygon>
          <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"></polyline>
        </svg>
        <span class="max">${max}</span>
      </div>
      <div class="axis" style="padding:0 4px;">${(series.labels || []).map((l) => `<span>${esc(l)}</span>`).join('')}</div>

      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--fg3);padding-top:4px;border-top:1px dashed var(--line);">
        <span>Tổng số lượt nộp trong khoảng thời gian đã chọn</span>
        <span>Tổng cộng: <b class="num" style="color:var(--fg);">${fmtNum(total)} bài nộp</b></span>
      </div>
    </div>`;
}

/* 3. Top sinh viên xuất sắc & dẫn đầu tiến độ */
function topStudentsHtml(top, isTeacher = false) {
  if (!top || !top.length) return '<div class="panel pad"><div class="empty">Chưa có sinh viên nào ghi nhận AC.</div></div>';
  return `
    <div class="panel pad" style="gap:14px;min-width:0;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <b style="font-weight:600;font-size:15px;display:inline-flex;align-items:center;gap:6px;">
          <span>🏆 Top sinh viên dẫn đầu ${isTeacher ? 'các lớp của bạn' : 'hệ thống'}</span>
        </b>
        <a href="${isTeacher ? '#/classes' : '#/users'}" style="font-size:12.5px;color:var(--accent);text-decoration:none;">${isTeacher ? 'Quản lý sinh viên trong lớp ↗' : 'Xem tất cả sinh viên ↗'}</a>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${top
          .map((u, i) => {
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<span class="mono faint" style="font-size:12px;width:18px;text-align:center;">${i + 1}</span>`;
            return `
              <div style="display:flex;align-items:center;gap:12px;padding:8px 12px;border-radius:var(--r-sm);background:var(--bg3);border:1px solid var(--line);">
                <div style="width:24px;display:flex;justify-content:center;font-size:16px;">${medal}</div>
                ${renderAvatar(u.username, u.avatar, 30, u.fullName)}
                <div style="display:flex;flex-direction:column;min-width:0;flex:1;">
                  <a href="/#/profile/${encodeURIComponent(u.username)}" target="_blank" style="font-weight:600;font-size:13.5px;color:inherit;text-decoration:none;" class="ellipsis" title="Xem hồ sơ ${esc(u.fullName || u.username)}">
                    ${esc(u.fullName || u.username)}
                  </a>
                  <span class="mono faint" style="font-size:11.5px;">MSSV: ${esc(u.username)}</span>
                </div>
                <div style="text-align:right;">
                  <b class="num" style="color:var(--ac);font-size:14px;">${u.solved} bài AC</b>
                  <div class="mono faint" style="font-size:11.5px;">${u.tries} lần nộp</div>
                </div>
              </div>`;
          })
          .join('')}
      </div>
    </div>`;
}

/* 4. Bài tập rớt nhiều nhất */
function hardestHtml(hardest) {
  if (!hardest || !hardest.length) return '<div class="panel pad"><p class="faint" style="margin:0;">Chưa đủ dữ liệu bài nộp.</p></div>';
  return `
    <div class="panel" style="overflow:hidden;min-width:0;">
      <div class="panel-head" style="padding:12px 18px;">
        <b style="font-weight:600;font-size:15px;display:inline-flex;align-items:center;gap:6px;">
          <span>⚠️ Bài tập rớt nhiều nhất (Tỷ lệ AC thấp)</span>
        </b>
        <span class="faint" style="font-size:12.5px;">Cần lưu ý giảng lại hoặc hỗ trợ sinh viên</span>
      </div>
      <div style="overflow-x:auto;">
        <table class="atable" style="font-size:13.5px;min-width:440px;">
          <thead>
            <tr>
              <th style="min-width:180px;">Mã &amp; Tên bài</th>
              <th class="num" style="width:90px;">Số người thử</th>
              <th class="num" style="width:80px;">Đã AC</th>
              <th class="num" style="width:95px;">Tỉ lệ AC</th>
            </tr>
          </thead>
          <tbody>
            ${hardest
              .map(
                (h) => `<tr>
                  <td>
                    <a href="/#/problem/${encodeURIComponent(h.id)}" target="_blank" style="color:inherit;text-decoration:none;display:inline-flex;align-items:center;gap:6px;" title="Xem đề bài ${esc(h.id)} · ${esc(h.title)} (tab mới)">
                      <span class="mono" style="color:var(--accent);font-weight:600;">${esc(h.id)}</span>
                      <span style="font-weight:500;">${esc(h.title)}</span>
                      <span class="faint" style="font-size:11px;">↗</span>
                    </a>
                  </td>
                  <td class="num" style="font-weight:600;">${h.tried}</td>
                  <td class="num" style="color:var(--ac);font-weight:600;">${h.solved}</td>
                  <td class="num" style="color:var(--wa);font-weight:700;font-size:14px;">${h.rate}%</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

/**
 * Pure HTML builder for Teacher Studio's `Teaching Hub` (`#/dash`).
 * Leads with actionable today cards (`Yêu cầu chờ duyệt vào lớp`, `Bài kiểm tra sắp mở/đóng`, `Sinh viên cần chú ý`),
 * class quick-cards (`Sinh viên`, `Giao bài`, `Bảng điểm`), and shortcut `"Quản lý SV & Reset MK trong lớp"` (never linking to `#/users`).
 */
export function renderTeacherHubHtml(d = {}, classes = [], range = 'today', selectedClassId = 'all') {
  const k = d.kpis || {};
  const pendingCount = Number(d.pendingRequests ?? k.pendingRequests ?? 0);
  const deadlines = Array.isArray(d.upcomingDeadlines) ? d.upcomingDeadlines : [];
  const struggling = Array.isArray(d.strugglingStudents) ? d.strugglingStudents : [];
  const classList = Array.isArray(classes) ? classes : [];
  const pendingClasses = classList.filter((c) => Number(c.pendingRequests || 0) > 0);
  const firstClassStudentsHref = classList.length ? `#/classes/${classList[0].id}?tab=students` : '#/classes';
  const firstPendingHref = pendingClasses.length ? `#/classes/${pendingClasses[0].id}?tab=requests` : '#/classes';
  const activeClass = classList.find((c) => String(c.id) === String(selectedClassId)) || null;
  const totalEnrolled = classList.reduce((sum, c) => sum + Number(c.student_count || 0), 0);

  return `
    <!-- HÀNG 0: BANNER PHÒNG LÀM VIỆC GIẢNG VIÊN (TEACHER STUDIO HERO) -->
    <section class="ws-hero ws-hero--teacher" aria-label="Không gian Giảng dạy">
      <div class="ws-hero-main">
        <span class="ws-hero-kicker">🎓 Không gian Giảng dạy · Độc lập theo Giảng viên</span>
        <h2 class="ws-hero-title">Phòng điều hành lớp học, khóa bài tập &amp; kỳ thi</h2>
        <p class="ws-hero-desc">
          Đang phụ trách <b>${classList.length} lớp học</b> (${fmtNum(totalEnrolled)} lượt sinh viên ghi danh). Mọi đề bài tự soạn, khóa bài tập riêng và hồ sơ code kỳ thi của lớp bạn đều được tách biệt hoàn toàn với giảng viên khác.
        </p>
      </div>
      <div class="ws-hero-actions">
        <a class="btn-line" href="${firstClassStudentsHref}" data-reset-pw-shortcut>🔑 Quản lý SV &amp; Reset MK trong lớp</a>
        <a class="btn-line" href="#/materials?tab=courses">📚 Khóa bài tập</a>
        <a class="btn-line" href="#/contests">🏆 Tổ chức Contest</a>
        <a class="btn-dark" href="#/classes">🏫 Lớp học của tôi (${classList.length}) →</a>
      </div>
    </section>

    <!-- HÀNG 1: 3 THẺ VIỆC CẦN LÀM HÔM NAY (ACTIONABLE TODAY CARDS) -->
    <div class="hub-today-grid">
      <!-- Card 1: Yêu cầu chờ duyệt vào lớp -->
      <div class="hub-action-card ${pendingCount > 0 ? 'is-warn' : ''}" data-hub-card="pending-requests">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div style="font-size:11.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:var(--fg3)">Cần xử lý</div>
            <b style="font-size:15.5px;font-weight:800;color:var(--fg)">⏳ Yêu cầu chờ duyệt vào lớp</b>
          </div>
          <span class="status-badge ${pendingCount > 0 ? 'status-badge--warn' : 'status-badge--muted'} mono">${pendingCount}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex:1">
          ${
            pendingClasses.length > 0
              ? pendingClasses
                  .slice(0, 4)
                  .map(
                    (c) => `
                  <a href="#/classes/${c.id}?tab=requests" class="hub-item-row">
                    <span class="ellipsis" style="font-weight:600">${esc(c.name)}</span>
                    <span class="mono" style="font-size:12px;color:var(--tle);font-weight:700;white-space:nowrap">${c.pendingRequests} chờ duyệt →</span>
                  </a>`,
                  )
                  .join('')
              : pendingCount > 0
                ? `<div style="font-size:13px;color:var(--fg2)">Có <b>${pendingCount}</b> sinh viên đang chờ duyệt tham gia lớp học.</div>`
                : '<div class="faint" style="font-size:13px">Tất cả yêu cầu xin vào lớp đã được duyệt xong.</div>'
          }
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px dashed var(--line2)">
          <a href="${firstPendingHref}" style="font-size:13px;font-weight:700;color:var(--accent-text);text-decoration:none">Duyệt yêu cầu vào lớp →</a>
          <span class="faint" style="font-size:12px">${classList.length} lớp phụ trách</span>
        </div>
      </div>

      <!-- Card 2: Bài kiểm tra sắp mở/đóng -->
      <div class="hub-action-card" data-hub-card="upcoming-deadlines">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div style="font-size:11.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:var(--fg3)">Lịch trình lớp</div>
            <b style="font-size:15.5px;font-weight:800;color:var(--fg)">📅 Bài kiểm tra sắp mở/đóng</b>
          </div>
          <span class="status-badge ${deadlines.length > 0 ? 'status-badge--info' : 'status-badge--muted'} mono">${deadlines.length}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex:1">
          ${
            deadlines.length > 0
              ? deadlines
                  .slice(0, 4)
                  .map(
                    (item) => `
                  <a href="#/classes/${item.classroomId}?tab=assignments" class="hub-item-row">
                    <div style="min-width:0;display:flex;flex-direction:column">
                      <span class="ellipsis" style="font-weight:600">${item.isTimed ? '⏱ ' : '📋 '}${esc(item.title)}</span>
                      <span class="faint ellipsis" style="font-size:11.5px">${esc(item.className || '')}</span>
                    </div>
                    <span class="mono" style="font-size:11.5px;color:var(--accent-text);font-weight:600;white-space:nowrap">${esc(fmtDateTime(item.deadline))}</span>
                  </a>`,
                  )
                  .join('')
              : '<div class="faint" style="font-size:13px">Chưa có bài tập hoặc bài kiểm tra nào sắp đến hạn đóng.</div>'
          }
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px dashed var(--line2)">
          <a href="#/contests" style="font-size:13px;font-weight:700;color:var(--accent-text);text-decoration:none">Quản lý Kiểm tra &amp; Thi lớp →</a>
          <a href="#/materials?tab=sets" style="font-size:12px;font-weight:600;color:var(--fg2);text-decoration:none">Khối bài tập ↗</a>
        </div>
      </div>

      <!-- Card 3: Sinh viên cần chú ý -->
      <div class="hub-action-card ${struggling.length > 0 ? 'is-danger' : ''}" data-hub-card="struggling-students">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
          <div>
            <div style="font-size:11.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:var(--fg3)">Hàng đợi hỗ trợ</div>
            <b style="font-size:15.5px;font-weight:800;color:var(--fg)">🆘 Sinh viên cần chú ý</b>
          </div>
          <span class="status-badge ${struggling.length > 0 ? 'status-badge--danger' : 'status-badge--muted'} mono">${struggling.length}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;flex:1">
          ${
            struggling.length > 0
              ? struggling
                  .slice(0, 4)
                  .map(
                    (s) => `
                  <a href="#/classes/${s.classroomId}?tab=support-queue" class="hub-item-row">
                    <div style="min-width:0;display:flex;flex-direction:column">
                      <span class="ellipsis" style="font-weight:600">${esc(s.fullName || s.username)} <span class="mono faint" style="font-size:11.5px">(${esc(s.problemId)})</span></span>
                      <span class="faint ellipsis" style="font-size:11.5px">${esc(s.className || '')} · ${esc(s.problemTitle || s.problemId)}</span>
                    </div>
                    <span class="mono" style="font-size:11.5px;color:var(--wa);font-weight:700;white-space:nowrap">${s.failCount} lần · ${esc(s.lastVerdict)}</span>
                  </a>`,
                  )
                  .join('')
              : '<div class="faint" style="font-size:13px">Chưa phát hiện sinh viên nào nộp sai liên tiếp cần hỗ trợ khẩn.</div>'
          }
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px dashed var(--line2)">
          <a href="${struggling[0] ? `#/classes/${struggling[0].classroomId}?tab=support-queue` : '#/classes'}" style="font-size:13px;font-weight:700;color:var(--accent-text);text-decoration:none">Mở Hàng đợi hỗ trợ →</a>
          <a href="#/subs" style="font-size:12px;font-weight:600;color:var(--fg2);text-decoration:none">Kho Bài nộp SV ↗</a>
        </div>
      </div>
    </div>

    <!-- HÀNG 2: LỚP HỌC PHỤ TRÁCH (STUDIO QUICK-CARDS) -->
    <div class="panel pad" style="gap:14px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <div style="display:flex;flex-direction:column;gap:2px">
          <b style="font-size:16px;font-weight:800;color:var(--fg)">🏫 Các lớp học đang điều hành (${classList.length})</b>
          <span class="faint" style="font-size:12.5px">Mỗi lớp tách biệt danh sách sinh viên, bài tập tuần, kỳ thi gắn lớp và hồ sơ điểm/code</span>
        </div>
        <a class="btn-dark" href="#/classes" style="height:34px;font-size:13px">Mở Quản lý Lớp học →</a>
      </div>

      ${
        classList.length > 0
          ? `<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 315px), 1fr));gap:14px">
              ${classList
                .map((c) => {
                  const pend = Number(c.pendingRequests || 0);
                  const stuck = Number(c.stuckCount || 0);
                  return `
                <div class="hub-class-card" data-class-quick-card="${c.id}">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                    <div style="min-width:0">
                      <a href="#/classes/${c.id}" style="font-size:15.5px;font-weight:800;color:var(--fg);text-decoration:none;display:block" class="ellipsis">${esc(c.name)}</a>
                      <div class="faint mono" style="font-size:12px;margin-top:2px">Mã lớp: ${esc(c.class_code || '—')}${c.subject ? ` · ${esc(c.subject)}` : ''}</div>
                    </div>
                    ${classKindBadge(c.myKind)}
                  </div>
                  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12.5px;color:var(--fg2)">
                    <span>👥 <b>${c.student_count || 0}</b> sinh viên</span>
                    <span>·</span>
                    <span>📋 <b>${c.assignment_count || 0}</b> bài giao</span>
                    ${pend > 0 ? `<a href="#/classes/${c.id}?tab=requests" class="class-stat-pill class-stat-pill--warn">⏳ ${pend} chờ duyệt</a>` : ''}
                    ${stuck > 0 ? `<a href="#/classes/${c.id}?tab=support-queue" class="class-stat-pill class-stat-pill--danger">🆘 ${stuck} cần hỗ trợ</a>` : ''}
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;padding-top:8px;border-top:1px dashed var(--line2)">
                    <a class="btn-line" href="#/classes/${c.id}?tab=students" style="height:30px;padding:0 9px;font-size:12px" title="Quản lý sinh viên &amp; Đặt lại mật khẩu trong lớp">👥 Sinh viên</a>
                    <a class="btn-line" href="#/classes/${c.id}?tab=assignments" style="height:30px;padding:0 9px;font-size:12px">📋 Giao bài</a>
                    <a class="btn-line" href="#/classes/${c.id}?tab=contests" style="height:30px;padding:0 9px;font-size:12px">🏆 Kỳ thi</a>
                    <a class="btn-line" href="#/classes/${c.id}?tab=grades" style="height:30px;padding:0 9px;font-size:12px">📊 Bảng điểm</a>
                  </div>
                </div>`;
                })
                .join('')}
            </div>`
          : '<div class="empty">Bạn chưa phụ trách lớp học nào. Vào mục <a href="#/classes" style="color:var(--accent-text);font-weight:700">Lớp học của tôi</a> để tạo lớp mới hoặc nhập từ Google Classroom.</div>'
      }
    </div>

    <!-- HÀNG 3: BỘ LỌC TÌNH HÌNH SINH VIÊN TỪNG LỚP / CHUNG CÁC LỚP + CHỈ SỐ HỌC TẬP -->
    ${
      classList.length > 0
        ? `<div class="ws-scope-bar">
            <div style="display:flex;flex-direction:column;gap:2px">
              <b style="font-size:14.5px;font-weight:800;color:var(--fg)">📊 Phạm vi thống kê: ${activeClass ? esc(activeClass.name) : `Chung tất cả các lớp (${classList.length})`}</b>
              <span class="faint" style="font-size:12.5px">Chuyển đổi tức thì để nắm bức tranh tổng thể hoặc theo dõi riêng từng lớp học</span>
            </div>
            <div class="seg" role="radiogroup" aria-label="Chọn lớp thống kê" style="flex-wrap:wrap">
              <button type="button" class="${!activeClass ? 'on' : ''}" data-dash-class="all">Chung các lớp (${classList.length})</button>
              ${classList
                .map(
                  (c) =>
                    `<button type="button" class="${activeClass && activeClass.id === c.id ? 'on' : ''}" data-dash-class="${c.id}">${esc(c.name)}</button>`,
                )
                .join('')}
            </div>
          </div>`
        : ''
    }
    <div class="kpis">
      ${kpiCard(activeClass ? `Sinh viên (${activeClass.name})` : 'Sinh viên các lớp', fmtNum(k.users), [`+${k.newUsers || 0} trong ${RANGE_WORD[range]}`, k.newUsers ? 'var(--ac)' : 'var(--fg3)'])}
      ${kpiCard(`Bài nộp ${RANGE_WORD[range]}`, fmtNum(k.submissions), delta(k.submissions, k.prevSubmissions))}
      ${kpiCard(`Tỉ lệ AC ${RANGE_WORD[range]}`, `${k.acRate || 0}%`, delta(k.acRate, k.prevAcRate, '', true))}
      ${kpiCard('Đang hoạt động', fmtNum(k.active), ['trong 15 phút qua', 'var(--fg3)'])}
    </div>

    <!-- HÀNG 4: BIỂU ĐỒ MẬT ĐỘ NỘP BÀI & BẢN ĐỒ NHIỆT + TOP SINH VIÊN & BÀI TẬP KHÓ TRONG LỚP -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 500px), 1fr));gap:16px;align-items:stretch;">
      ${d.punchCard ? punchCardHtml(d.punchCard) : ''}
      ${chartHtml(d.series)}
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 500px), 1fr));gap:16px;align-items:stretch;">
      ${topStudentsHtml(d.topStudents, true)}
      ${hardestHtml(d.hardest)}
    </div>`;
}

/**
 * Pure HTML builder for Admin Console's `System Overview` (`#/dash`).
 * Focused on system-wide Judge stats, 24/7 punch card, submission volume, and hardest problems.
 */
export function renderAdminOverviewHtml(d = {}, range = 'today') {
  const k = d.kpis || {};
  const judgeOk = Boolean(d.judge?.ok);
  const judgeQueue = Number(d.judge?.queue || 0);

  return `
    <!-- HÀNG 0: TRUNG TÂM ĐIỀU HÀNH HỆ THỐNG (ADMIN COMMAND STRIP) -->
    <section class="ws-hero ws-hero--admin" aria-label="Quản trị Hệ thống">
      <div class="ws-hero-main">
        <span class="ws-hero-kicker">⚙ Quản trị Hệ thống · Vận hành &amp; Học liệu chuẩn</span>
        <h2 class="ws-hero-title">Trung tâm điều hành Server, Worker Judge &amp; Kho đề chuẩn</h2>
        <p class="ws-hero-desc">
          Toàn quyền quản lý hạ tầng, tài khoản và thư viện chuẩn cấp trường · <span class="vis-chip vis-chip--public">🔒 Tôn trọng quyền riêng tư lớp &amp; đề riêng Giảng viên</span>
        </p>
      </div>
      <div class="ws-hero-actions">
        <a class="btn-line" href="#/users">👥 Người dùng &amp; Vai trò</a>
        <a class="btn-line" href="#/courses">📘 Khóa học mẫu</a>
        <a class="btn-line" href="#/probs">🏛️ Thư viện đề</a>
        <a class="btn-line" href="#/classes">👁 Giám sát lớp</a>
      </div>
    </section>

    <!-- HÀNG 1: 5 THẺ KPI TỔNG QUAN HỆ THỐNG & JUDGE -->
    <div class="kpis">
      ${kpiCard('Sinh viên toàn hệ thống', fmtNum(k.users), [`+${k.newUsers || 0} trong ${RANGE_WORD[range]}`, k.newUsers ? 'var(--ac)' : 'var(--fg3)'])}
      ${kpiCard(`Bài nộp ${RANGE_WORD[range]}`, fmtNum(k.submissions), delta(k.submissions, k.prevSubmissions))}
      ${kpiCard(`Tỉ lệ AC ${RANGE_WORD[range]}`, `${k.acRate || 0}%`, delta(k.acRate, k.prevAcRate, '', true))}
      ${kpiCard('Đang hoạt động', fmtNum(k.active), ['trong 15 phút qua', 'var(--fg3)'])}
      <div class="kpi" style="border-color:${judgeOk ? 'var(--ink)' : 'var(--wa)'}">
        <span class="label">Hàng đợi chấm</span>
        <span class="value">${judgeQueue} <span class="muted" style="font-size:15px;font-weight:500">bài</span></span>
        <span class="delta" style="display:flex;align-items:center;gap:7px;font-weight:700;color:${judgeOk ? 'var(--ac)' : 'var(--wa)'}"><span style="width:8px;height:8px;border-radius:50%;background:currentColor"></span>${judgeOk ? 'Hoạt động ổn định' : 'Mất kết nối Worker'}</span>
      </div>
    </div>

    <!-- HÀNG 2: BẢN ĐỒ NHIỆT THEO TUẦN (PUNCH CARD) & BIỂU ĐỒ SỐ LƯỢNG THEO KHUNG GIỜ/NGÀY -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 500px), 1fr));gap:16px;align-items:stretch;">
      ${punchCardHtml(d.punchCard)}
      ${chartHtml(d.series)}
    </div>

    <!-- HÀNG 3: TOP SINH VIÊN & BÀI TẬP RỚT NHIỀU NHẤT TOÀN HỆ THỐNG -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(min(100%, 500px), 1fr));gap:16px;align-items:stretch;">
      ${topStudentsHtml(d.topStudents, false)}
      ${hardestHtml(d.hardest)}
    </div>`;
}

export async function render(ctx) {
  let range = 'today';
  let selectedClassId = 'all';
  let timer = null;
  let alive = true;
  const isTeacher = (ctx.workspace?.mode || ctx.me?.role) === 'teacher';

  function head() {
    const rangeSeg = `<div class="seg" role="radiogroup" aria-label="Khoảng thời gian">${RANGES.map(
      ([k, l]) => `<button type="button" role="radio" aria-checked="${k === range}" class="${k === range ? 'on' : ''}" data-range="${k}">${l}</button>`,
    ).join('')}</div>`;
    if (isTeacher) {
      ctx.setHead({
        crumb: 'Tổng quan Giảng dạy & Lớp học',
        title: 'Tổng quan Giảng dạy',
        actions: rangeSeg,
      });
    } else {
      ctx.setHead({
        crumb: 'Hệ thống › Tổng quan Server & Judge',
        title: 'Tổng quan Server & Judge',
        actions: rangeSeg,
      });
    }
  }

  async function load() {
    const clsParam = isTeacher && selectedClassId !== 'all' ? `&classId=${encodeURIComponent(selectedClassId)}` : '';
    const [d, classes] = await Promise.all([
      api(`/api/admin/dashboard?range=${range}${clsParam}`),
      isTeacher ? api('/api/classes').catch(() => []) : Promise.resolve([]),
    ]);
    if (!alive) return;
    ctx.setJudgeDown(!d.judge.ok, d.judge.queue);
    ctx.page.innerHTML = isTeacher ? renderTeacherHubHtml(d, classes, range, selectedClassId) : renderAdminOverviewHtml(d, range);
  }

  const actionsEl = ctx.actions?.();
  const onActionClick = (e) => {
    const b = e.target.closest('[data-range]');
    if (!b) return;
    range = b.dataset.range;
    head();
    load();
  };
  const onPageClick = (e) => {
    const clsBtn = e.target.closest('[data-dash-class]');
    if (!clsBtn) return;
    selectedClassId = clsBtn.dataset.dashClass || 'all';
    load();
  };
  actionsEl?.addEventListener('click', onActionClick);
  ctx.page.addEventListener('click', onPageClick);

  head();
  await load();
  timer = setInterval(() => load().catch(() => {}), REFRESH_MS);
  return () => {
    alive = false;
    clearInterval(timer);
    actionsEl?.removeEventListener('click', onActionClick);
    ctx.page.removeEventListener('click', onPageClick);
  };
}
