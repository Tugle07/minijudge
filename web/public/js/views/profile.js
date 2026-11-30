import { api } from '../api.js?v=548eb69b';
import { highlightCode } from '../highlight.js?v=51a2d81b';
import { badge, esc, fmtWhen, langBadge, langName, renderAvatar, statLine, toast, verdictLabel, verdictVar } from '../ui.js?v=50ff88ed';
import { resumeStripHtml } from './home.js?v=acd68503';

const DAY = 86_400_000;
const VERDICTS = ['AC', 'WA', 'TLE', 'MLE', 'RE', 'CE'];
const LANG_ORDER = ['c', 'cpp14', 'cpp', 'cpp20', 'py', 'pypy3', 'js'];
const WEEKDAYS = ['T2', '', 'T4', '', 'T6', '', 'CN'];
const HISTORY_LIMIT = 15;
const pad = (n) => String(n).padStart(2, '0');
const dmy = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const PRESET_AVATARS = [
  { icon: '💻', bg: '#2563eb', label: 'Coder' },
  { icon: '🚀', bg: '#7c3aed', label: 'Rocket' },
  { icon: '🎓', bg: '#059669', label: 'Student' },
  { icon: '⚡', bg: '#d97706', label: 'Speed' },
  { icon: '🐱', bg: '#e11d48', label: 'Cat' },
  { icon: '🐶', bg: '#ea580c', label: 'Dog' },
  { icon: '🦊', bg: '#d97706', label: 'Fox' },
  { icon: '🐼', bg: '#0f172a', label: 'Panda' },
  { icon: '🦁', bg: '#ca8a04', label: 'Lion' },
  { icon: '🎮', bg: '#4f46e5', label: 'Gamer' },
  { icon: '☕', bg: '#b45309', label: 'Coffee' },
  { icon: '🎯', bg: '#dc2626', label: 'Target' },
];

function getCoderRank(solvedCount) {
  if (solvedCount <= 0) return { label: 'Tân thủ C', icon: '🌱', color: '#64748b', bg: '#64748b18' };
  if (solvedCount < 10) return { label: 'Coder Khởi động', icon: '⚡', color: '#0284c7', bg: '#0284c718' };
  if (solvedCount < 25) return { label: 'Thợ code chăm chỉ', icon: '💻', color: '#10b981', bg: '#10b98118' };
  if (solvedCount < 45) return { label: 'Chiến binh thuật toán', icon: '⚔️', color: '#8b5cf6', bg: '#8b5cf618' };
  return { label: 'Bậc thầy MiniJudge', icon: '👑', color: '#f59e0b', bg: '#f59e0b18' };
}

/**
 * Resolves the initial active tab in profile/classes views, prioritizing explicit `?tab=` over `#/classes`.
 */
export function resolveInitialTab({ ctxPage = '', hash = '', query = null, availability = {} } = {}) {
  const hashStr = String(hash || '');
  const queryTab = (
    query?.get?.('tab') ||
    new URLSearchParams(hashStr.split('?')[1] || '').get('tab') ||
    ''
  ).trim().toLowerCase();
  const isClassesRoute = ctxPage === 'classes' || /^#\/classes(?:[?/]|$)/i.test(hashStr);
  const requestedTab = queryTab || (isClassesRoute ? 'classes' : '');
  const available = {
    overview: true,
    classes: Boolean(availability.hasClassesTab),
    friends: Boolean(availability.hasFriendsTab),
    history: Boolean(availability.hasHistoryTab),
    unsolved: Boolean(availability.hasUnsolvedTab),
    contests: Boolean(availability.hasContestsTab),
  };
  return available[requestedTab] ? requestedTab : 'overview';
}

function renderRoleBadge(p) {
  if (p.role === 'admin') return '<span class="pf-role-badge admin">Quản trị viên</span>';
  if (p.role === 'teacher') return '<span class="pf-role-badge teacher">Giảng viên</span>';
  const ta = Number(p.taClasses || 0);
  if (ta > 0) return `<span class="pf-role-badge ta">Sinh viên · Trợ giảng ${ta} lớp</span>`;
  return '<span class="pf-role-badge student">Sinh viên</span>';
}

function renderCompactRoleTag(u) {
  if (u.role === 'admin') return '<span class="pf-mini-role admin">Quản trị viên</span>';
  if (u.role === 'teacher') return '<span class="pf-mini-role teacher">Giảng viên</span>';
  if (u.role === 'student' && Number(u.taClasses) > 0) return '<span class="pf-mini-role ta">Trợ giảng</span>';
  return '';
}

function renderHeroFriendActions(p) {
  if (p.isSelf) return '';
  const st = p.friendStatus || 'none';
  if (st === 'accepted') {
    return '<button type="button" class="btn pf-friend-btn is-accepted" data-friend-action="unfriend" title="Bấm để hủy kết bạn">✓ Bạn bè</button>';
  }
  if (st === 'pending_sent') {
    return '<button type="button" class="btn pf-friend-btn is-pending" data-friend-action="cancel" title="Bấm để hủy lời mời kết bạn">Đã gửi</button>';
  }
  if (st === 'pending_received') {
    return `
      <button type="button" class="btn-primary pf-friend-btn" data-friend-action="accept">Đồng ý</button>
      <button type="button" class="btn pf-friend-btn" data-friend-action="reject">Từ chối</button>`;
  }
  return '<button type="button" class="btn-primary pf-friend-btn" data-friend-action="request">+ Kết bạn</button>';
}

function emojiSvgDataUrl(emoji, bg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="${bg}"/><text x="50" y="65" font-size="48" text-anchor="middle" font-family="system-ui,apple color emoji,segoe ui emoji">${emoji}</text></svg>`;
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
}

function resizeImageToDataUrl(file, maxSize = 160) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, maxSize, maxSize);
        let dataUrl = canvas.toDataURL('image/webp', 0.85);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        resolve(dataUrl);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function heatmap(activity, end) {
  const n = activity.length;
  const start = end - (n - 1) * DAY;
  const offset = (new Date(start).getDay() + 6) % 7;
  const max = Math.max(1, ...activity);
  const cells = Array.from({ length: offset }, () => '<span class="hm-cell empty"></span>');
  const months = new Map();
  activity.forEach((count, i) => {
    const d = new Date(start + i * DAY);
    const col = Math.floor((i + offset) / 7);
    if (d.getDate() === 1 || (i === 0 && d.getDate() <= 21)) months.set(col, `Th${d.getMonth() + 1}`);
    const level = count === 0 ? 0 : Math.min(4, Math.ceil((count / max) * 4));
    cells.push(`<span class="hm-cell l${level}" title="${dmy(start + i * DAY)}: ${count} bài nộp"></span>`);
  });
  const cols = Math.ceil((n + offset) / 7);
  return `<div class="hm-grid" style="--cols:${cols}" role="img" aria-label="Hoạt động nộp bài ${Math.round(n / 7)} tuần gần nhất">
    <span></span>
    <div class="hm-months">${[...months].map(([c, m]) => `<span style="grid-column:${c + 1}">${m}</span>`).join('')}</div>
    <div class="hm-days">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="heatmap">${cells.join('')}</div>
  </div>`;
}

const testsText = (s) => (s.verdict === 'CE' ? 'Lỗi biên dịch' : s.testCount ? `qua ${s.testsPassed ?? 0}/${s.testCount} test` : verdictLabel(s.verdict));

function contestRow(c) {
  const rank = c.rank ? `Hạng <b class="num">${c.rank}</b>/${c.participants}` : c.finished ? 'Chưa công bố hạng' : 'Đang làm bài';
  return `<a class="pf-row pf-contest" href="#/contest/${c.id}">
    <span class="pf-main"><b class="ellipsis">${esc(c.title)}</b><small>${dmy(c.startAt)}${c.violations ? ` · <span class="pf-warn">${c.violations} lần rời bài</span>` : ''}</small></span>
    <span class="pf-score"><b class="num">${+c.score.toFixed(2)}</b><small>/ ${+c.maxScore.toFixed(2)} điểm</small></span>
    <span class="pf-rank">${rank}</span>
  </a>`;
}

const unsolvedRow = (s) => `<a class="pf-row" href="#/problem/${encodeURIComponent(s.problemId)}">
    ${badge(s.verdict)}
    <span class="pf-main"><b class="ellipsis">${esc(s.title)}</b><small><span class="mono">${esc(s.problemId)}</span> · ${testsText(s)} · ${s.tries} lần nộp</small></span>
    <span class="faint pf-when">${fmtWhen(s.createdAt)}</span>
  </a>`;

const recentRow = (s) => `<a class="pf-row" href="#/problem/${encodeURIComponent(s.problemId)}/history" title="Xem các lần nộp của bài này">
    ${badge(s.verdict)}
    <span class="pf-main"><b class="ellipsis">${esc(s.title)}</b><small><span class="mono">${esc(s.problemId)}</span> · ${testsText(s)}</small></span>
    <span class="faint pf-when">${fmtWhen(s.createdAt)}</span>
  </a>`;

function verdictBar(verdicts) {
  const total = VERDICTS.reduce((t, v) => t + (verdicts[v] || 0), 0);
  if (!total) return '';
  const used = VERDICTS.filter((v) => verdicts[v]);
  return `<div class="vdist">
    <div class="vdist-bar">${used.map((v) => `<span style="--v:${verdictVar(v)};width:${(verdicts[v] / total) * 100}%" title="${esc(verdictLabel(v))}: ${verdicts[v]}"></span>`).join('')}</div>
    <div class="vdist-legend">${used.map((v) => `<span style="--v:${verdictVar(v)}"><i></i>${v} <b>${verdicts[v]}</b></span>`).join('')}</div>
  </div>`;
}

function langBreakdown(byLang = {}) {
  const entries = Object.entries(byLang || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => b[1] - a[1] || LANG_ORDER.indexOf(a[0]) - LANG_ORDER.indexOf(b[0]));
  const total = entries.reduce((sum, [, count]) => sum + Number(count), 0);
  if (!total) return '<span class="faint">Chưa có dữ liệu ngôn ngữ.</span>';
  return `<div class="pf-lang-list">${entries
    .map(([lang, count]) => {
      const pct = Math.round((count / total) * 100);
      const safeLang = esc(lang);
      return `
        <div class="pf-lang-row">
          <div class="pf-lang-head">
            <span class="pf-lang-name"><i class="pf-lang-dot" data-lang="${safeLang}"></i>${esc(langName(lang))}</span>
            <span class="mono muted pf-lang-meta">${count} bài · ${pct}%</span>
          </div>
          <div class="pf-lang-track"><span class="pf-lang-fill" data-lang="${safeLang}" style="width:${pct}%"></span></div>
        </div>`;
    })
    .join('')}</div>`;
}

function setProgress(sets) {
  return (
    sets
      .map((s) => {
        const pct = s.count ? Math.round((s.ac / s.count) * 100) : 0;
        return `<div style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><a href="#/set/${encodeURIComponent(s.id)}" class="ellipsis" style="color:var(--fg)">${esc(s.title)}</a><span class="mono muted">${s.ac}/${s.count}</span></div>
          <div class="progress ${s.count && s.ac === s.count ? 'done' : ''}"><div style="width:${pct}%"></div></div></div>`;
      })
      .join('') || '<span class="faint">Chưa có khối nào.</span>'
  );
}

function renderClassList(classes) {
  if (!classes || !classes.length) {
    return `
      <div style="padding:32px 20px;background:var(--bg3);border:1px dashed var(--line2);border-radius:var(--r-md);text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px;">
        <span style="font-size:36px;">🎒</span>
        <b style="font-size:15px;color:var(--fg);">Bạn chưa tham gia lớp học nào</b>
        <span class="faint" style="font-size:13px;max-width:440px;">Bấm nút <b>"Nhập mã xin vào lớp"</b> ở trên và điền mã lớp do Giảng viên cung cấp để nhận bài tập tuần.</span>
      </div>
    `;
  }

  return `<div class="pf-class-grid">${classes.map((c) => {
    const isApproved = c.status === 'approved' || !c.status;
    const badgeHtml = c.is_community
      ? `<span style="padding:3px 10px;border-radius:6px;background:#0284c718;color:#0284c7;border:1px solid #0284c733;font-size:12px;font-weight:700;">🌐 Lớp Cộng Đồng</span>`
      : isApproved
        ? `<span style="padding:3px 10px;border-radius:6px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:12px;font-weight:700;">✓ Đang học</span>`
        : `<span style="padding:3px 10px;border-radius:6px;background:#f59e0b18;color:#f59e0b;border:1px solid #f59e0b33;font-size:12px;font-weight:700;">⏳ Chờ duyệt</span>`;

    return `
      <div class="pf-class-card">
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
            <b style="font-size:16px;color:var(--fg);line-height:1.3;">${esc(c.name)}</b>
            ${badgeHtml}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="mono" style="padding:2px 8px;border-radius:5px;background:var(--bg3);font-size:12px;font-weight:700;color:var(--accent-text);border:1px solid var(--line);">${esc(c.class_code)}</span>
            ${c.is_community ? '<span style="padding:2px 6px;border-radius:4px;background:#0284c718;color:#0284c7;font-size:11px;font-weight:600">Tự do</span>' : ''}
          </div>
          <div class="faint" style="font-size:12.5px;display:flex;flex-direction:column;gap:4px;margin-top:2px;">
            <div>👨‍🏫 Giảng viên: <b style="color:var(--fg2)">${esc(c.teacher_name || c.teacher_username)}</b></div>
            ${c.semester ? `<div>🗓️ Học kỳ: <b>${esc(c.semester)}</b></div>` : ''}
            <div>📚 Bài tập: <b>${c.assignment_count || 0} bài</b></div>
            ${
              Number(c.totalCount) > 0
                ? `<div style="margin-top:4px;">
                     <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:3px;color:var(--fg2)"><span>Tiến độ</span><span style="font-weight:700;color:var(--accent-text)">${c.solvedCount}/${c.totalCount} bài · ${Math.round((c.solvedCount / c.totalCount) * 100)}%</span></div>
                     <div style="height:6px;background:var(--bg3);border-radius:999px;overflow:hidden;border:1px solid var(--line)"><div style="width:${Math.round((c.solvedCount / c.totalCount) * 100)}%;height:100%;background:var(--accent)"></div></div>
                   </div>`
                : ''
            }
          </div>
        </div>
        ${isApproved ? `<div style="padding-top:10px;border-top:1px solid var(--line);display:flex;justify-content:flex-end;">
          <a class="btn-primary" href="#/class/${c.id}" style="text-decoration:none;font-size:13px;padding:6px 16px;height:auto;display:inline-flex;align-items:center;gap:6px;">Vào lớp học →</a>
        </div>` : ''}
      </div>
    `;
  }).join('')}</div>`;
}

function renderUserItemRow(u, subtitle, actionsHtml, avatarSize = 40) {
  const name = u.fullName || u.username;
  return `
    <div class="pf-friend-search-item">
      <div class="pf-friend-who">
        ${renderAvatar(u.username, u.avatar, avatarSize, u.fullName)}
        <div class="pf-friend-meta">
          <div class="pf-friend-name-line">
            <a class="pf-friend-name" href="#/profile/${encodeURIComponent(u.username)}">${esc(name)}</a>
            ${renderCompactRoleTag(u)}
          </div>
          <small class="faint mono">${subtitle}</small>
        </div>
      </div>
      <div class="pf-friend-actions-row">${actionsHtml}</div>
    </div>`;
}

function renderSearchResults(users, query) {
  const q = String(query || '').trim();
  if (!q) {
    return '<span class="faint pf-hint-line">Nhập tên hiển thị, tên đăng nhập hoặc ID/MSSV để tìm kiếm và kết bạn.</span>';
  }
  if (!users.length) {
    return `<span class="faint pf-hint-line">Không tìm thấy thành viên phù hợp với "<b>${esc(q)}</b>".</span>`;
  }
  return `<div class="pf-friend-search-list">${users
    .map((u) => {
      let actionHtml = '';
      if (u.friendStatus === 'accepted') {
        actionHtml = '<span class="pf-friend-chip">✓ Bạn bè</span>';
      } else if (u.friendStatus === 'pending_sent') {
        actionHtml = `<button type="button" class="btn pf-btn-sm" data-friend-cancel="${u.id}">Đã gửi · Hủy</button>`;
      } else if (u.friendStatus === 'pending_received') {
        actionHtml = `<button type="button" class="btn-primary pf-btn-sm" data-friend-accept="${u.friendshipId}">Đồng ý</button>`;
      } else {
        actionHtml = `<button type="button" class="btn-primary pf-btn-sm" data-friend-send="${u.id}">+ Kết bạn</button>`;
      }
      const actions = `<a class="btn pf-btn-sm" href="#/profile/${encodeURIComponent(u.username)}">Xem hồ sơ</a>${actionHtml}`;
      return renderUserItemRow(u, `@${esc(u.username)} · ID #${u.id} · ${u.solved} bài AC`, actions, 40);
    })
    .join('')}</div>`;
}

function renderRequestsSection(incoming = [], outgoing = []) {
  if (!incoming.length && !outgoing.length) return '';
  return `
    <div class="pf-friend-requests-grid">
      ${
        incoming.length
          ? `<section class="card-box">
              <div class="pf-box-head"><b>Lời mời kết bạn đến</b><span class="faint">${incoming.length} lời mời</span></div>
              <div class="pf-friend-search-list">
                ${incoming
                  .map((u) =>
                    renderUserItemRow(
                      u,
                      `@${esc(u.username)} · ${u.solved} bài AC`,
                      `<button type="button" class="btn-primary pf-btn-sm" data-friend-accept="${u.friendshipId}">Đồng ý</button><button type="button" class="btn pf-btn-sm" data-friend-reject="${u.friendshipId}">Từ chối</button>`,
                      38,
                    ),
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }
      ${
        outgoing.length
          ? `<section class="card-box">
              <div class="pf-box-head"><b>Lời mời đã gửi</b><span class="faint">${outgoing.length} đang chờ</span></div>
              <div class="pf-friend-search-list">
                ${outgoing
                  .map((u) =>
                    renderUserItemRow(
                      u,
                      `@${esc(u.username)} · ${u.solved} bài AC`,
                      `<a class="btn pf-btn-sm" href="#/profile/${encodeURIComponent(u.username)}">Xem hồ sơ</a><button type="button" class="btn pf-btn-sm" data-friend-cancel="${u.id}">Hủy lời mời</button>`,
                      38,
                    ),
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }
    </div>`;
}

function formatDiff(val, mineVal, unit = '') {
  const diff = Number(val || 0) - Number(mineVal || 0);
  if (diff === 0) return `Bằng bạn`;
  return `${diff > 0 ? '+' : ''}${diff}${unit ? ` ${unit}` : ''} so với bạn`;
}

function renderFriendsGrid(friends = [], meProfile = {}) {
  if (!friends.length) {
    return '<div class="pf-empty-box"><span class="faint">Bạn chưa có bạn bè nào. Hãy tìm theo Tên hoặc ID/MSSV ở trên để kết bạn và theo dõi tiến độ cùng nhau.</span></div>';
  }
  return `<div class="pf-friends-grid">${friends
    .map((f) => {
      const display = f.fullName || f.username;
      return `
        <article class="pf-friend-card">
          <div class="pf-friend-who">
            ${renderAvatar(f.username, f.avatar, 44, f.fullName)}
            <div class="pf-friend-meta">
              <div class="pf-friend-name-line">
                <a class="pf-friend-name ellipsis" href="#/profile/${encodeURIComponent(f.username)}">${esc(display)}</a>
                ${renderCompactRoleTag(f)}
              </div>
              <small class="faint mono">@${esc(f.username)}</small>
            </div>
          </div>
          <div class="pf-friend-stats">
            <div class="pf-friend-stat">
              <span class="pf-friend-stat-label">Đã giải</span>
              <b class="mono">${f.solved} bài</b>
              <small class="faint">${formatDiff(f.solved, meProfile.solved)}</small>
            </div>
            <div class="pf-friend-stat">
              <span class="pf-friend-stat-label">Ngày hoạt động</span>
              <b class="mono">${f.activeDays} ngày</b>
              <small class="faint">${formatDiff(f.activeDays, meProfile.activeDays, 'ngày')}</small>
            </div>
          </div>
          <div class="pf-friend-card-actions">
            <a class="btn-primary pf-btn-sm" href="#/profile/${encodeURIComponent(f.username)}">Xem hồ sơ →</a>
            <button type="button" class="btn pf-btn-sm pf-btn-danger" data-friend-unfriend="${f.id}" data-friend-name="${esc(display)}">Hủy kết bạn</button>
          </div>
        </article>`;
    })
    .join('')}</div>`;
}

function renderHistoryRows(data) {
  if (!data || !data.rows?.length) {
    return '<div class="pf-empty-box"><span class="faint">Không có lần nộp bài nào phù hợp với bộ lọc hiện tại.</span></div>';
  }
  return `
    <div class="pf-hist-table-wrap">
      <table class="pf-hist-table">
        <thead>
          <tr>
            <th>#ID</th>
            <th>Bài tập</th>
            <th>Kết quả</th>
            <th>Ngôn ngữ</th>
            <th>Hiệu năng</th>
            <th>Thời gian</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${data.rows
            .map(
              (r) => `
            <tr>
              <td class="mono faint" data-label="ID">#${r.id}</td>
              <td data-label="Bài tập">
                <a class="pf-hist-prob" href="#/problem/${encodeURIComponent(r.problemId)}">
                  <b class="ellipsis">${esc(r.title)}</b>
                  <small class="mono faint">${esc(r.problemId)}</small>
                </a>
              </td>
              <td data-label="Kết quả">
                <span class="pf-hist-verdict">${badge(r.verdict)} <small class="faint">${testsText(r)}</small></span>
              </td>
              <td data-label="Ngôn ngữ">${langBadge(r.lang)}</td>
              <td class="mono muted" data-label="Hiệu năng">${statLine(r)}</td>
              <td class="faint" data-label="Thời gian">${fmtWhen(r.createdAt)}</td>
              <td class="pf-hist-act">
                <button type="button" class="btn pf-btn-sm" data-sub-view="${r.id}">Xem code</button>
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderHistoryPager(data) {
  if (!data) return '';
  const total = Number(data.total || 0);
  const page = Number(data.page || 1);
  const pages = Math.max(1, Number(data.pages || 1));
  const count = data.rows?.length || 0;
  const start = count ? (page - 1) * HISTORY_LIMIT + 1 : 0;
  const end = count ? start + count - 1 : 0;
  return `
    <div class="pf-hist-pager">
      <span class="faint">${total ? `Hiển thị ${start}–${end} / ${total} lần nộp` : '0 lần nộp'}</span>
      <div class="pf-hist-pager-btns">
        <button type="button" class="btn pf-btn-sm" data-history-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ Trước</button>
        <span class="mono pf-hist-page-label">Trang ${page} / ${pages}</span>
        <button type="button" class="btn pf-btn-sm" data-history-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Sau ›</button>
      </div>
    </div>`;
}

export async function render(ctx) {
  let alive = true;
  let friendSearchTimer = null;
  let historySearchTimer = null;

  const targetUser = ctx.arg ? ctx.arg.trim() : '';
  const isOther = Boolean(targetUser && (!ctx.user || targetUser.toLowerCase() !== ctx.user.username.toLowerCase()));
  const url = isOther ? `/api/users/${encodeURIComponent(targetUser)}/profile` : '/api/me/profile';

  let p;
  try {
    p = await api(url);
  } catch (err) {
    if (!alive) return;
    ctx.view.innerHTML = `
      <main class="page" style="max-width:720px;gap:20px;align-items:center;text-align:center;padding:50px 20px;">
        <div style="font-size:48px;">🔍</div>
        <h2 style="font-size:20px;font-weight:600;margin:0;">Không tìm thấy hồ sơ thành viên</h2>
        <p class="muted" style="margin:0;">Tài khoản <code class="mono">${esc(targetUser)}</code> không tồn tại trên hệ thống hoặc đã bị gỡ.</p>
        <div style="display:flex;gap:10px;margin-top:10px;">
          <button type="button" class="btn" data-history-back>← Quay lại</button>
          <button type="button" class="btn-primary" data-go="#/profile">Về hồ sơ của tôi</button>
        </div>
      </main>`;
    ctx.view.querySelector('[data-history-back]')?.addEventListener('click', () => history.back());
    return;
  }
  if (!alive) return;

  const isSelf = Boolean(p.isSelf);
  const isStudentProfile = p.role === 'student';
  const fresh = !p.submissions && !p.contests.length;
  const firstSet = p.sets.find((s) => s.count);
  const rank = getCoderRank(p.solved || 0);
  const privacyTooltip = 'Chỉ bạn, Giảng viên lớp và Admin mới nhìn thấy';

  let myClasses = [];
  let googleStatus = { connected: false };
  let friendsState = { friends: [], incoming: [], outgoing: [] };
  let upcomingResume = null;
  if (isSelf) {
    const hashNow = typeof location !== 'undefined' ? (location.hash || '') : '';
    if (hashNow.includes('connected=1')) {
      toast('Đã liên kết thành công với Google Classroom!');
    }
    // Trang Lớp học: nạp thêm /api/home để lấy "Sắp đến hạn" (bài giao có hạn + tiến độ).
    const wantDeadlines = ctx.page === 'classes' || /^#\/classes(?:[?/]|$)/i.test(hashNow);
    try {
      let home = null;
      [myClasses, googleStatus, friendsState, home] = await Promise.all([
        api('/api/my-classes'),
        api('/api/classroom/status').catch(() => ({ connected: false })),
        api('/api/friends').catch(() => ({ friends: [], incoming: [], outgoing: [] })),
        wantDeadlines ? api('/api/home').catch(() => null) : Promise.resolve(null),
      ]);
      upcomingResume = home?.resume || null;
    } catch {
      myClasses = [];
      googleStatus = { connected: false };
      friendsState = { friends: [], incoming: [], outgoing: [] };
    }
  }
  if (!alive) return;

  const showGoogleCard = Boolean(googleStatus.connected || googleStatus.requiresGoogle);
  const googleCard = showGoogleCard
    ? (googleStatus.connected
        ? `
      <div style="background:color-mix(in oklch, var(--ac) 8%, transparent);border:1px solid color-mix(in oklch, var(--ac) 26%, transparent);border-radius:var(--r-md);padding:14px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1">
          <div style="width:38px;height:38px;border-radius:10px;background:var(--bg3);border:1px solid var(--line2);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,0.15);flex-shrink:0">
            <svg width="26" height="26" viewBox="0 0 48 48">
              <path fill="#1e8e3e" d="M42 6H6C3.79 6 2 7.79 2 10v28c0 2.21 1.79 4 4 4h36c2.21 0 4-1.79 4-4V10c0-2.21-1.79-4-4-4z"/>
              <path fill="#fbc02d" d="M41 9H7c-1.1 0-2 .9-2 2v26c0 1.1.9 2 2 2h34c1.1 0 2-.9 2-2V11c0-1.1-.9-2-2-2z"/>
              <path fill="#137333" d="M39 12H9c-.55 0-1 .45-1 1v22c0 .55.45 1 1 1h30c.55 0 1-.45 1-1V13c0-.55-.45-1-1-1z"/>
              <circle cx="24" cy="21" r="3.5" fill="#fff"/>
              <path fill="#fff" d="M17 31c0-2.8 2.8-4.5 7-4.5s7 1.7 7 4.5v1H17v-1z"/>
              <circle cx="16" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M11 31c.4-1.8 2-3 4.5-3 1.2 0 2.2.3 3 .8-.5.7-.8 1.4-.8 2.2H11z"/>
              <circle cx="32" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M37 31h-6.7c0-.8-.3-1.5-.8-2.2.8-.5 1.8-.8 3-.8 2.5 0 4.1 1.2 4.5 3z"/>
            </svg>
          </div>
          <div style="min-width:0">
            <div style="font-weight:700;font-size:14.5px;color:var(--fg);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span>Google Classroom: <b>${esc(googleStatus.email)}</b></span>
              <span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:99px;background:#10b98122;color:#10b981;font-size:11.5px;font-weight:700;border:1px solid #10b98144">
                <span style="width:6px;height:6px;border-radius:50%;background:#10b981"></span> Đã liên kết
              </span>
            </div>
            <div class="faint" style="font-size:12.5px;margin-top:2px">Hệ thống sẽ tự động nộp bài và đính kèm code minh chứng lên Google Classroom khi bạn giải AC bài tập thực hành.</div>
          </div>
        </div>
        <button type="button" class="btn-ghost" data-disconnect-google-student style="font-size:12px;height:32px;padding:0 12px;color:var(--re);border-color:color-mix(in oklch, var(--re) 30%, transparent);border-radius:var(--r-sm);cursor:pointer">
          Ngắt kết nối
        </button>
      </div>
    `
        : `
      <div style="background:var(--bg3);border:1px dashed var(--line2);border-radius:var(--r-md);padding:14px 18px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1">
          <div style="width:38px;height:38px;border-radius:10px;background:var(--bg3);border:1px solid var(--line2);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,0.15);flex-shrink:0">
            <svg width="26" height="26" viewBox="0 0 48 48">
              <path fill="#1e8e3e" d="M42 6H6C3.79 6 2 7.79 2 10v28c0 2.21 1.79 4 4 4h36c2.21 0 4-1.79 4-4V10c0-2.21-1.79-4-4-4z"/>
              <path fill="#fbc02d" d="M41 9H7c-1.1 0-2 .9-2 2v26c0 1.1.9 2 2 2h34c1.1 0 2-.9 2-2V11c0-1.1-.9-2-2-2z"/>
              <path fill="#137333" d="M39 12H9c-.55 0-1 .45-1 1v22c0 .55.45 1 1 1h30c.55 0 1-.45 1-1V13c0-.55-.45-1-1-1z"/>
              <circle cx="24" cy="21" r="3.5" fill="#fff"/>
              <path fill="#fff" d="M17 31c0-2.8 2.8-4.5 7-4.5s7 1.7 7 4.5v1H17v-1z"/>
              <circle cx="16" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M11 31c.4-1.8 2-3 4.5-3 1.2 0 2.2.3 3 .8-.5.7-.8 1.4-.8 2.2H11z"/>
              <circle cx="32" cy="22" r="2.8" fill="#fff" opacity=".8"/>
              <path fill="#fff" opacity=".8" d="M37 31h-6.7c0-.8-.3-1.5-.8-2.2.8-.5 1.8-.8 3-.8 2.5 0 4.1 1.2 4.5 3z"/>
            </svg>
          </div>
          <div style="min-width:0">
            <div style="font-weight:700;font-size:14.5px;color:var(--fg)">Chưa liên kết Google Classroom</div>
            <div class="faint" style="font-size:12.5px;margin-top:2px">Lớp học của bạn yêu cầu liên kết tài khoản Google để tự động nộp bài và đính kèm code minh chứng lên Google Classroom.</div>
          </div>
        </div>
        <button type="button" class="btn-primary" data-connect-google-student style="background:#1a73e8;border:1px solid #1a73e8;color:#fff;font-size:13px;font-weight:600;height:34px;padding:0 16px;border-radius:var(--r-sm);white-space:nowrap;display:inline-flex;align-items:center;gap:8px;cursor:pointer;box-shadow:0 3px 10px rgba(26,115,232,0.3)">
          <svg width="15" height="15" viewBox="0 0 24 24"><path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#fff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>
          <span>Kết nối Google Classroom</span>
        </button>
      </div>
    `)
    : '';

  const mustChangePwBanner = isSelf && ctx.user?.mustChangePw
    ? `
      <div class="card-box" style="padding:16px 20px;background:color-mix(in oklch, var(--wa) 14%, var(--bg2));border:1px solid color-mix(in oklch, var(--wa) 40%, transparent);border-radius:var(--r-md);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-size:24px">⚠️</span>
          <div>
            <b style="font-size:14.5px;color:var(--fg)">Bạn đang sử dụng mật khẩu mặc định được cấp từ danh sách lớp</b>
            <div class="faint" style="font-size:13px">Để bảo mật tài khoản cá nhân, vui lòng đổi sang mật khẩu mới trước khi tiếp tục.</div>
          </div>
        </div>
        <button type="button" class="btn-primary" data-pw-open style="background:#d97706;border-color:#d97706;padding:8px 18px">Đổi mật khẩu ngay →</button>
      </div>`
    : '';

  const hasClassesTab = Boolean(isSelf);
  const hasFriendsTab = Boolean(isSelf);
  const hasHistoryTab = Boolean(isSelf);
  const hasUnsolvedTab = Boolean(!p.isPrivateHidden && !fresh && (p.unsolvedTotal || p.recent?.length));
  const hasContestsTab = Boolean(p.contests.length);
  const hashStr = typeof location !== 'undefined' ? (location.hash || '') : '';
  const activeTab = resolveInitialTab({
    ctxPage: ctx.page,
    hash: hashStr,
    query: ctx.query,
    availability: { hasClassesTab, hasFriendsTab, hasHistoryTab, hasUnsolvedTab, hasContestsTab },
  });

  // Tách 2 trang: route #/classes = trang "Lớp học của tôi" (chỉ khu lớp);
  // #/profile = trang "Hồ sơ" (thành tích/thông số, ẩn tab lớp).
  const classesMode = ctx.page === 'classes' || /^#\/classes(?:[?/]|$)/i.test(hashStr);
  const showClassesTab = hasClassesTab && classesMode;
  const showOverviewTab = !classesMode;
  const showFriendsTab = hasFriendsTab && !classesMode;
  const showHistoryTab = hasHistoryTab && !classesMode;
  const showUnsolvedTab = hasUnsolvedTab && !classesMode;
  const showContestsTab = hasContestsTab && !classesMode;

  const friendsTabBadge = friendsState.incoming.length || friendsState.friends.length || Number(p.friendsCount || 0);
  const solvedCardSub = isStudentProfile
    ? rank.label
    : p.role === 'admin'
      ? 'Quản trị hệ thống'
      : 'Giảng viên hướng dẫn';

  ctx.view.innerHTML = `
    <main class="page" style="max-width:1040px;gap:24px">
      ${mustChangePwBanner}

      <!-- Header Hồ sơ với Cover Banner -->
      <div class="pf-card-hero">
        <div class="pf-cover"></div>
        <div class="pf-hero-body">
          <div class="pf-identity-col">
            <div class="pf-avatar-float">
              <div data-avatar-display style="cursor:${isSelf ? 'pointer' : 'default'}" title="${isSelf ? 'Bấm để đổi ảnh đại diện' : esc(p.fullName || p.username)}">
                ${renderAvatar(p.username, p.avatar, 86, p.fullName)}
              </div>
              ${isSelf ? '<button type="button" class="pf-avatar-edit-badge" data-avatar-open title="Đổi ảnh đại diện">📷</button>' : ''}
            </div>

            <div class="pf-identity-info">
              <div class="pf-name-row">
                <h1 class="page-title" data-profile-fullname>${esc(p.fullName || p.username)}</h1>
                ${renderRoleBadge(p)}
                ${
                  isStudentProfile && !classesMode
                    ? `<span class="pf-rank-badge" style="color:${rank.color};background:${rank.bg};border-color:${rank.color}40;">
                        <span>${rank.icon}</span> <span>${rank.label}</span>
                      </span>`
                    : ''
                }
              </div>
              <div class="pf-meta-row">
                <span class="mono" style="font-weight:600;color:var(--fg2);">@${esc(p.username)}</span>
                <span>•</span>
                <span>Tham gia ${dmy(p.createdAt)}</span>
                ${!classesMode ? `<span>•</span>
                <span data-hero-friends-count>${Number(p.friendsCount || 0)} bạn bè</span>` : ''}
              </div>
            </div>
          </div>

          <div class="pf-hero-actions">
            ${
              classesMode
                ? ''
                : isSelf
                ? `<button type="button" class="btn" data-name-open>Đổi tên hiển thị</button>
                   <button type="button" class="btn" data-avatar-open>Đổi ảnh</button>
                   <button type="button" class="btn" data-pw-open>Đổi mật khẩu</button>`
                : `<span class="pf-friend-controls" data-friend-controls>${renderHeroFriendActions(p)}</span>
                   <button type="button" class="btn" data-go="#/profile">← Về hồ sơ của tôi</button>
                   ${ctx.user?.role === 'admin' ? '<a class="btn" href="/admin.html#/users" target="_blank">Quản lý người dùng ↗</a>' : ''}`
            }
          </div>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <nav class="pf-nav-tabs" aria-label="Điều hướng hồ sơ">
        ${showOverviewTab ? `<button type="button" class="pf-tab-btn${activeTab === 'overview' ? ' active' : ''}" data-tab="overview">
          <span>📊</span> <span>Tổng quan &amp; Chiến tích</span>
        </button>` : ''}
        ${
          showClassesTab
            ? `<button type="button" class="pf-tab-btn${activeTab === 'classes' ? ' active' : ''}" data-tab="classes">
                <span>🎒</span> <span>Lớp học phần</span>
                ${myClasses.length ? `<span class="pf-tab-count">${myClasses.length}</span>` : ''}
              </button>`
            : ''
        }
        ${
          showFriendsTab
            ? `<button type="button" class="pf-tab-btn${activeTab === 'friends' ? ' active' : ''}" data-tab="friends">
                <span>👥</span> <span>Bạn bè</span>
                <span class="pf-tab-count" data-friends-tab-count${friendsTabBadge ? '' : ' hidden'}>${friendsTabBadge}</span>
              </button>`
            : ''
        }
        ${
          showHistoryTab
            ? `<button type="button" class="pf-tab-btn${activeTab === 'history' ? ' active' : ''}" data-tab="history">
                <span>📜</span> <span>Lịch sử nộp bài</span>
                ${p.submissions ? `<span class="pf-tab-count">${p.submissions}</span>` : ''}
              </button>`
            : ''
        }
        ${
          showUnsolvedTab
            ? `<button type="button" class="pf-tab-btn${activeTab === 'unsolved' ? ' active' : ''}" data-tab="unsolved">
                <span>⏳</span> <span>Bài dở</span>
                ${p.unsolvedTotal ? `<span class="pf-tab-count">${p.unsolvedTotal}</span>` : ''}
              </button>`
            : ''
        }
        ${
          showContestsTab
            ? `<button type="button" class="pf-tab-btn${activeTab === 'contests' ? ' active' : ''}" data-tab="contests">
                <span>🏆</span> <span>Cuộc thi</span>
                <span class="pf-tab-count">${p.contests.length}</span>
              </button>`
            : ''
        }
      </nav>

      <!-- TAB 1: TỔNG QUAN -->
      <div class="pf-tab-pane${activeTab === 'overview' ? ' active' : ''}" data-pane="overview">
        <div class="pf-bento-grid">
          <div class="pf-bento-card">
            <div class="pf-bento-icon" style="background:#10b98118;color:#10b981;">🏆</div>
            <div class="pf-bento-text">
              <span class="pf-bento-label">Đã giải thành công</span>
              <b class="pf-bento-val" style="color:#10b981;">${p.solved}</b>
              <span class="pf-bento-sub">${esc(solvedCardSub)}</span>
            </div>
          </div>

          <div class="pf-bento-card">
            <div class="pf-bento-icon" style="background:#f59e0b18;color:#f59e0b;">⏳</div>
            <div class="pf-bento-text">
              <span class="pf-bento-label">Đang thử sức (Chưa AC)</span>
              <b class="pf-bento-val" style="color:#f59e0b;">${Math.max(0, p.tried - p.solved)}</b>
              <span class="pf-bento-sub">${p.tried} bài đã thử sức</span>
            </div>
          </div>

          <div class="pf-bento-card">
            <div class="pf-bento-icon" style="background:#ef444418;color:#ef4444;">🔥</div>
            <div class="pf-bento-text">
              <span class="pf-bento-label">Chuỗi nộp bài</span>
              <b class="pf-bento-val" style="color:#ef4444;">${p.streak} <small style="font-size:14px;font-weight:normal">ngày</small></b>
              <span class="pf-bento-sub">Kỷ lục: ${p.longestStreak} ngày</span>
            </div>
          </div>

          <div class="pf-bento-card">
            <div class="pf-bento-icon" style="background:#0284c718;color:#0284c7;">🎯</div>
            <div class="pf-bento-text">
              <span class="pf-bento-label">Tỉ lệ AC</span>
              <b class="pf-bento-val" style="color:#0284c7;">${p.acRate}%</b>
              <span class="pf-bento-sub">${p.submissions} lần nộp bài</span>
            </div>
          </div>
        </div>

        ${
          fresh
            ? `<section class="card-box pf-empty">
                <b>Chưa có bài nộp nào</b>
                <span class="muted">${isSelf ? 'Hoạt động, kết quả và các bài đang làm dở sẽ hiện ở đây sau lần nộp đầu tiên.' : 'Thành viên này chưa nộp bài nào trên hệ thống.'}</span>
                ${isSelf && firstSet ? `<button type="button" class="btn-primary" data-go="#/set/${encodeURIComponent(firstSet.id)}">Bắt đầu với ${esc(firstSet.title)}</button>` : ''}
              </section>`
            : `<section class="card-box">
                <div class="pf-box-head"><b>Hoạt động cày code 26 tuần</b><span class="faint">${p.activity.reduce((a, b) => a + b, 0)} bài nộp</span></div>
                <div class="pf-activity">
                  ${heatmap(p.activity, p.activityEnd)}
                  <div class="pf-facts">
                    <div><b class="num">${p.activeDays}</b><span>ngày có nộp bài</span></div>
                    <div><b class="num">${p.longestStreak}</b><span>ngày liên tiếp dài nhất</span></div>
                    <div><b class="num">${p.bestDay ? p.bestDay.count : 0}</b><span>bài nộp nhiều nhất trong ngày${p.bestDay ? ` (${dmy(p.bestDay.at)})` : ''}</span></div>
                  </div>
                </div>
                <div class="faint hm-legend">Ít <span class="hm-cell l0"></span><span class="hm-cell l1"></span><span class="hm-cell l2"></span><span class="hm-cell l3"></span><span class="hm-cell l4"></span> Nhiều</div>
              </section>`
        }

        <div class="pf-cols">
          <div class="pf-col">
            <section class="card-box">
              <div class="pf-box-head"><b>Ngôn ngữ lập trình</b><span class="faint">${p.submissions} bài nộp</span></div>
              ${langBreakdown(p.byLang)}
            </section>
            <section class="card-box">
              <div class="pf-box-head"><b>Phân bố kết quả luyện tập</b></div>
              ${
                p.isPrivateHidden
                  ? '<span class="faint">🔒 Chi tiết luyện tập được ẩn theo cài đặt riêng tư.</span>'
                  : verdictBar(p.practiceVerdicts) || '<span class="faint">Chưa có dữ liệu luyện tập.</span>'
              }
              ${p.recent?.length ? `<div class="pf-list" style="margin-top:6px">${p.recent.slice(0, 5).map(recentRow).join('')}</div>` : ''}
            </section>
          </div>
          <div class="pf-col">
            <section class="card-box"><b>Tiến độ theo khối bài tập</b>${setProgress(p.sets)}</section>
          </div>
        </div>
      </div>

      <!-- TAB 2: LỚP HỌC PHẦN -->
      ${
        hasClassesTab
          ? `
        <div class="pf-tab-pane${activeTab === 'classes' ? ' active' : ''}" data-pane="classes">
          ${upcomingResume ? resumeStripHtml(upcomingResume) : ''}
          <section class="card-box" data-classroom-box>
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
              <div style="display:flex;align-items:center;gap:12px;">
                <span style="font-size:26px;">🏫</span>
                <div>
                  <h2 style="margin:0;font-size:17px;font-weight:700;color:var(--fg);">Lớp học thực hành &amp; Bài tập tuần</h2>
                  <div class="faint" style="font-size:12.5px;">Quản lý lớp học phần, bài tập và theo dõi phê duyệt từ Giảng viên</div>
                </div>
              </div>
              <button type="button" class="btn-primary" data-join-class-btn style="font-size:13px;display:inline-flex;align-items:center;gap:6px;padding:7px 14px;">
                ➕ Nhập mã xin vào lớp
              </button>
            </div>
            ${googleCard}
            <div data-classroom-list>${renderClassList(myClasses)}</div>
          </section>
        </div>`
          : ''
      }

      <!-- TAB 3: BẠN BÈ -->
      ${
        hasFriendsTab
          ? `
        <div class="pf-tab-pane${activeTab === 'friends' ? ' active' : ''}" data-pane="friends">
          <section class="card-box">
            <div class="pf-box-head">
              <b>Tìm kiếm bạn bè &amp; thành viên</b>
              <span class="faint">Tìm theo Tên hoặc ID/MSSV</span>
            </div>
            <form class="pf-friend-search-form" data-friend-search-form>
              <input class="input pf-friend-search-input" type="search" name="q" data-friend-search-input
                     placeholder="Nhập Tên, username hoặc ID/MSSV..." autocomplete="off" />
              <button type="submit" class="btn-primary">Tìm kiếm</button>
            </form>
            <div data-friend-search-results>
              <span class="faint pf-hint-line">Nhập tên hiển thị, tên đăng nhập hoặc ID/MSSV để tìm kiếm và kết bạn.</span>
            </div>
          </section>
          <div data-friend-requests>${renderRequestsSection(friendsState.incoming, friendsState.outgoing)}</div>
          <section class="card-box">
            <div class="pf-box-head">
              <b>Danh sách bạn bè (<span data-friends-count>${friendsState.friends.length}</span>)</b>
              <span class="faint">So sánh với bạn: ${p.solved} bài AC · ${p.activeDays} ngày hoạt động</span>
            </div>
            <div data-friends-grid>${renderFriendsGrid(friendsState.friends, p)}</div>
          </section>
        </div>`
          : ''
      }

      <!-- TAB 4: LỊCH SỬ NỘP BÀI -->
      ${
        hasHistoryTab
          ? `
        <div class="pf-tab-pane${activeTab === 'history' ? ' active' : ''}" data-pane="history">
          <section class="card-box">
            <div class="pf-box-head">
              <b>Lịch sử nộp bài luyện tập</b>
              <span class="faint">Bấm "Xem code" để xem mã nguồn và chi tiết lần nộp</span>
            </div>
            <form class="pf-hist-toolbar" data-history-filters>
              <input class="input pf-hist-search" type="search" name="q" data-history-q placeholder="Tìm mã bài hoặc tên bài..." autocomplete="off" />
              <select class="ctl" name="verdict" data-history-verdict aria-label="Lọc kết quả">
                <option value="">Mọi kết quả</option>
                <option value="AC">AC — Accepted</option>
                <option value="WA">WA — Wrong Answer</option>
                <option value="TLE">TLE — Time Limit</option>
                <option value="MLE">MLE — Memory Limit</option>
                <option value="RE">RE — Runtime Error</option>
                <option value="CE">CE — Compile Error</option>
              </select>
              <select class="ctl" name="lang" data-history-lang aria-label="Lọc ngôn ngữ">
                <option value="">Mọi ngôn ngữ</option>
                <option value="c">C</option>
                <option value="cpp14">C++14</option>
                <option value="cpp">C++17</option>
                <option value="cpp20">C++20</option>
                <option value="py">Python 3</option>
                <option value="pypy3">PyPy 3</option>
                <option value="js">Node.js</option>
              </select>
              <button type="button" class="btn pf-btn-sm" data-history-reset hidden>Xóa lọc</button>
            </form>
            <div data-history-body><span class="faint">Đang tải lịch sử nộp bài...</span></div>
            <div data-history-pager></div>
          </section>
        </div>`
          : ''
      }

      <!-- TAB 5: BÀI DỞ -->
      <div class="pf-tab-pane${activeTab === 'unsolved' ? ' active' : ''}" data-pane="unsolved">
        ${
          p.isPrivateHidden
            ? `<section class="card-box" style="padding:24px 20px;display:flex;flex-direction:column;gap:12px;border:1px dashed var(--line2);background:var(--bg2);">
                <div style="display:flex;align-items:center;gap:10px;color:var(--fg2);">
                  <span style="font-size:22px;">🔒</span>
                  <b style="font-size:15px;">Thông tin riêng tư của thành viên</b>
                </div>
                <p class="muted" style="margin:0;font-size:13.5px;line-height:1.6;">
                  Chi tiết bài đang làm dở và lịch sử nộp lỗi (WA / CE) được bảo mật riêng tư để đảm bảo sự thoải mái trong quá trình học tập của sinh viên.
                </p>
                <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--fg3);padding-top:4px;border-top:1px solid var(--line);">
                  <div style="display:flex;justify-content:space-between;"><span>Số bài đã giải:</span><b class="mono" style="color:var(--fg);">${p.solved} bài</b></div>
                  <div style="display:flex;justify-content:space-between;"><span>Tỉ lệ AC:</span><b class="mono" style="color:var(--ac);">${p.acRate}%</b></div>
                  <div style="display:flex;justify-content:space-between;"><span>Chuỗi nộp bài:</span><b class="mono" style="color:var(--fg);">${p.streak} ngày liên tiếp</b></div>
                </div>
              </section>`
            : `
              <section class="card-box">
                <div class="pf-box-head">
                  <b>Bài tập đang làm dở (Chưa AC)</b>
                  <span class="faint">${p.unsolvedTotal ? `${p.unsolvedTotal} bài · ` : ''}<span title="${privacyTooltip}">🔒 Riêng tư</span></span>
                </div>
                ${p.unsolved?.length ? `<div class="pf-list">${p.unsolved.map(unsolvedRow).join('')}</div>` : '<span class="faint">Tuyệt vời! Bài nào bạn đã thử cũng đều đã đạt AC.</span>'}
              </section>

              <section class="card-box">
                <div class="pf-box-head">
                  <b>Lịch sử các lần nộp gần đây</b>
                  <span class="faint">Bấm vào bài để xem lại toàn bộ lịch sử nộp · <span title="${privacyTooltip}">🔒 Riêng tư</span></span>
                </div>
                ${p.recent?.length ? `<div class="pf-list">${p.recent.map(recentRow).join('')}</div>` : '<span class="faint">Chưa có lần nộp nào.</span>'}
              </section>
            `
        }
      </div>

      <!-- TAB 6: CUỘC THI -->
      ${
        hasContestsTab
          ? `
        <div class="pf-tab-pane${activeTab === 'contests' ? ' active' : ''}" data-pane="contests">
          <section class="card-box">
            <div class="pf-box-head"><b>Kết quả các kỳ thi &amp; Cuộc thi</b><span class="faint">${p.contests.length} cuộc thi</span></div>
            <div class="pf-list">${p.contests.map(contestRow).join('')}</div>
          </section>
        </div>`
          : ''
      }

      <!-- Dialog Đổi Tên Hiển Thị -->
      ${
        isSelf
          ? `<dialog class="pf-dialog" data-name-dialog aria-labelledby="name-title">
              <form class="form" data-name-form novalidate>
                <b id="name-title" style="font-size:18px">Đổi tên hiển thị</b>
                <label class="field">
                  <span>Họ và tên hiển thị (2–60 ký tự)</span>
                  <input class="input" type="text" name="fullName" minlength="2" maxlength="60" value="${esc(p.fullName)}" placeholder="Nhập họ tên hiển thị..." required />
                  <span class="err-text" data-err="fullName"></span>
                </label>
                <div class="pf-dialog-actions">
                  <button class="btn" type="button" data-name-close>Hủy</button>
                  <button class="btn-primary" type="submit" data-name-submit>Lưu tên</button>
                </div>
              </form>
            </dialog>`
          : ''
      }

      <!-- Dialog Đổi Avatar -->
      <dialog class="pf-dialog" data-avatar-dialog style="max-width:440px;width:95vw;padding:24px;border-radius:var(--r-lg);border:1px solid var(--line);background:var(--bg2);color:var(--fg);">
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:18px;">Thay đổi ảnh đại diện</b>
            <button type="button" class="btn-ghost" data-avatar-close style="font-size:18px;line-height:1;padding:4px 8px;">✕</button>
          </div>

          <div style="display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px;background:var(--bg3);border-radius:var(--r-md);">
            <div data-preview-avatar style="width:84px;height:84px;border-radius:50%;overflow:hidden;display:grid;place-items:center;">
              ${renderAvatar(p.username, p.avatar, 84, p.fullName)}
            </div>
            <span class="faint" style="font-size:12px;">Xem trước hiển thị</span>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <span style="font-weight:600;font-size:13px;">1. Tải ảnh từ thiết bị:</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-file-input style="display:none;" />
            <button type="button" class="btn" data-btn-upload style="display:flex;align-items:center;justify-content:center;gap:8px;">
              <span>📁 Chọn ảnh từ máy tính...</span>
            </button>
            <span class="faint" style="font-size:11.5px;">Hệ thống tự động căn giữa hình tròn và nén tối ưu.</span>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <span style="font-weight:600;font-size:13px;">2. Hoặc chọn nhanh Avatar mẫu:</span>
            <div class="avatar-preset-grid" style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px;">
              ${PRESET_AVATARS.map((ps, idx) => `
                <button type="button" class="avatar-preset-btn" data-preset="${idx}" style="width:44px;height:44px;border-radius:50%;border:2px solid transparent;background:${ps.bg};color:#fff;font-size:22px;display:grid;place-items:center;cursor:pointer;transition:transform 0.15s;" title="${ps.label}">
                  ${ps.icon}
                </button>
              `).join('')}
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px;border-top:1px solid var(--line);padding-top:14px;flex-wrap:wrap;">
            <button type="button" class="btn-ghost" data-avatar-reset style="height:38px;padding:0 14px;font-size:13.5px;color:var(--wa);display:inline-flex;align-items:center;">Xóa ảnh đại diện</button>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn" data-avatar-close style="height:38px;padding:0 16px;font-size:13.5px;display:inline-flex;align-items:center;">Hủy</button>
              <button type="button" class="btn-primary" data-avatar-save style="height:38px;padding:0 18px;font-size:13.5px;display:inline-flex;align-items:center;">Lưu ảnh</button>
            </div>
          </div>
        </div>
      </dialog>

      <!-- Dialog Đổi Mật Khẩu -->
      <dialog class="pf-dialog" data-pw-dialog aria-labelledby="pw-title">
        <form class="form" data-pw novalidate>
          <b id="pw-title" style="font-size:18px">Đổi mật khẩu</b>
          <label class="field"><span>Mật khẩu hiện tại</span><input class="input" type="password" name="current" autocomplete="current-password" /><span class="err-text" data-err="current"></span></label>
          <label class="field"><span>Mật khẩu mới</span><input class="input" type="password" name="next" autocomplete="new-password" placeholder="Ít nhất 6 ký tự" /><span class="err-text" data-err="next"></span></label>
          <label class="field"><span>Nhập lại mật khẩu mới</span><input class="input" type="password" name="again" autocomplete="new-password" /><span class="err-text" data-err="again"></span></label>
          <span class="faint" style="font-size:13px">Các thiết bị khác đang đăng nhập sẽ bị đăng xuất.</span>
          <div class="pf-dialog-actions">
            <button class="btn" type="button" data-pw-close>Hủy</button>
            <button class="btn-primary" type="submit">Đổi mật khẩu</button>
          </div>
        </form>
      </dialog>

      <!-- Dialog Xin vào Lớp học -->
      <dialog class="pf-dialog" data-join-dialog style="max-width:440px;width:95vw;padding:24px;border-radius:var(--r-lg);border:1px solid var(--line);background:var(--bg2);color:var(--fg);">
        <form data-join-form style="display:flex;flex-direction:column;gap:16px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:24px;">🏫</span>
            <div>
              <b style="font-size:17px;">Xin vào lớp học</b>
              <div class="faint" style="font-size:12.5px;">Nhập mã lớp do Giảng viên cung cấp để tham gia</div>
            </div>
          </div>

          <label class="field" style="display:flex;flex-direction:column;gap:6px;">
            <span style="font-size:13px;font-weight:600;">Mã lớp học (Class code):</span>
            <input class="input" style="height:38px;padding:0 12px;text-transform:uppercase;font-family:monospace;font-weight:700;font-size:14px;" name="classCode" placeholder="VD: LTCB-K68 hoặc KTLT-K67" required autocomplete="off" />
          </label>

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:10px;border-top:1px solid var(--line);">
            <button type="button" class="btn" data-join-close>Hủy</button>
            <button type="submit" class="btn-primary" data-join-submit>Xin vào lớp</button>
          </div>
        </form>
      </dialog>

      <!-- Dialog Xem Code Bài Nộp -->
      ${
        hasHistoryTab
          ? `<dialog class="pf-dialog pf-code-dialog" data-sub-modal aria-labelledby="sub-modal-title">
              <div class="pf-code-modal-head">
                <div class="pf-code-modal-title">
                  <b id="sub-modal-title">Chi tiết bài nộp</b>
                  <span class="faint mono" data-sub-modal-meta></span>
                </div>
                <button type="button" class="btn-ghost" data-sub-modal-close style="font-size:18px;line-height:1;padding:4px 8px;">✕</button>
              </div>
              <div class="pf-code-modal-body" data-sub-modal-body></div>
            </dialog>`
          : ''
      }
    </main>`;

  // Lazy History Loader (declared before tab switch handler so opening History tab triggers it)
  let historyState = { page: 1, verdict: '', lang: '', q: '', loaded: false };
  let historySeq = 0;

  async function loadHistory(nextPage) {
    if (!hasHistoryTab) return;
    if (nextPage !== undefined) historyState.page = Math.max(1, nextPage);
    const bodyEl = ctx.view.querySelector('[data-history-body]');
    const pagerEl = ctx.view.querySelector('[data-history-pager]');
    if (!bodyEl) return;

    const seq = ++historySeq;
    bodyEl.innerHTML = '<span class="faint">Đang tải lịch sử nộp bài...</span>';

    const params = new URLSearchParams();
    params.set('page', String(historyState.page));
    params.set('limit', String(HISTORY_LIMIT));
    if (historyState.verdict) params.set('verdict', historyState.verdict);
    if (historyState.lang) params.set('lang', historyState.lang);
    if (historyState.q) params.set('q', historyState.q);

    try {
      const data = await api(`/api/me/submissions?${params.toString()}`);
      if (!alive || seq !== historySeq) return;
      historyState.loaded = true;
      bodyEl.innerHTML = renderHistoryRows(data);
      if (pagerEl) pagerEl.innerHTML = renderHistoryPager(data);
    } catch (err) {
      if (!alive || seq !== historySeq) return;
      bodyEl.innerHTML = `<span class="faint">${esc(err.message || 'Không thể tải lịch sử nộp bài')}</span>`;
      if (pagerEl) pagerEl.innerHTML = '';
    }
  }

  // 1. Chuyển Tab (Tab Navigation)
  const tabBtns = ctx.view.querySelectorAll('.pf-tab-btn');
  const tabPanes = ctx.view.querySelectorAll('.pf-tab-pane');
  const syncTabUrl = (target) => {
    if (typeof history === 'undefined' || !history.replaceState || typeof location === 'undefined') return;
    if (isOther) return;
    const isClasses = ctx.page === 'classes' || /^#\/classes(?:[?/]|$)/i.test(location.hash || '');
    const nextHash = isClasses
      ? (target === 'classes' ? '#/classes' : `#/classes?tab=${encodeURIComponent(target)}`)
      : (target === 'overview' ? '#/profile' : `#/profile?tab=${encodeURIComponent(target)}`);
    history.replaceState(null, '', nextHash);
  };

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
      tabPanes.forEach((pane) => pane.classList.toggle('active', pane.dataset.pane === target));
      syncTabUrl(target);
      if (target === 'history' && !historyState.loaded) loadHistory(1);
    });
  });

  if (activeTab === 'history') {
    loadHistory(1);
  }

  // 2. Friend action on another user's profile header
  if (!isSelf) {
    const controls = ctx.view.querySelector('[data-friend-controls]');
    const updateHeroFriendsCount = (delta) => {
      p.friendsCount = Math.max(0, Number(p.friendsCount || 0) + delta);
      const countEl = ctx.view.querySelector('[data-hero-friends-count]');
      if (countEl) countEl.textContent = `${p.friendsCount} bạn bè`;
    };
    controls?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-friend-action]');
      if (!btn) return;
      const action = btn.dataset.friendAction;
      btn.disabled = true;
      try {
        if (action === 'request') {
          const res = await api('/api/friends/request', {
            method: 'POST',
            body: p.id ? { targetUserId: p.id } : { username: p.username },
          });
          p.friendStatus = res.status === 'accepted' ? 'accepted' : 'pending_sent';
          p.friendshipId = res.friendshipId;
          if (p.friendStatus === 'accepted') updateHeroFriendsCount(1);
          toast(p.friendStatus === 'accepted' ? 'Hai bạn đã trở thành bạn bè!' : 'Đã gửi lời mời kết bạn!');
        } else if (action === 'cancel') {
          await api(`/api/friends/${p.id}`, { method: 'DELETE' });
          p.friendStatus = 'none';
          p.friendshipId = null;
          toast('Đã hủy lời mời kết bạn');
        } else if (action === 'accept') {
          await api(`/api/friends/${p.friendshipId}/accept`, { method: 'POST' });
          p.friendStatus = 'accepted';
          updateHeroFriendsCount(1);
          toast('Đã chấp nhận lời mời kết bạn!');
        } else if (action === 'reject') {
          await api(`/api/friends/${p.friendshipId}/reject`, { method: 'POST' });
          p.friendStatus = 'none';
          p.friendshipId = null;
          toast('Đã từ chối lời mời kết bạn');
        } else if (action === 'unfriend') {
          if (typeof confirm === 'function' && !confirm(`Hủy kết bạn với ${p.fullName || p.username}?`)) {
            btn.disabled = false;
            return;
          }
          await api(`/api/friends/${p.id}`, { method: 'DELETE' });
          p.friendStatus = 'none';
          p.friendshipId = null;
          updateHeroFriendsCount(-1);
          toast('Đã hủy kết bạn');
        }
        if (alive && controls) controls.innerHTML = renderHeroFriendActions(p);
      } catch (err) {
        if (alive) {
          btn.disabled = false;
          toast(err.message || 'Không thể thực hiện thao tác kết bạn');
        }
      }
    });
  }

  // 3. Display-name edit dialog (isSelf)
  if (isSelf) {
    const nameDialog = ctx.view.querySelector('[data-name-dialog]');
    const nameForm = ctx.view.querySelector('[data-name-form]');
    const nameInput = nameForm?.querySelector('[name="fullName"]');
    const nameErr = nameForm?.querySelector('[data-err="fullName"]');

    const setNameErr = (msg = '') => {
      if (nameErr) nameErr.textContent = msg;
      nameInput?.classList.toggle('err', Boolean(msg));
    };

    ctx.view.querySelector('[data-name-open]')?.addEventListener('click', () => {
      if (nameInput) nameInput.value = p.fullName || '';
      setNameErr('');
      nameDialog?.showModal?.();
      setTimeout(() => nameInput?.focus(), 40);
    });
    ctx.view.querySelectorAll('[data-name-close]').forEach((btn) => {
      btn.addEventListener('click', () => nameDialog?.close?.());
    });
    nameDialog?.addEventListener('click', (e) => e.target === nameDialog && nameDialog.close?.());

    nameForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cleaned = String(nameInput?.value || '').trim().replace(/\s+/g, ' ');
      if (cleaned.length < 2 || cleaned.length > 60) {
        setNameErr('Họ tên hiển thị cần từ 2 đến 60 ký tự');
        return;
      }
      setNameErr('');
      const submitBtn = nameForm.querySelector('[data-name-submit]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await api('/api/me/profile', { method: 'PATCH', body: { fullName: cleaned } });
        if (!alive) return;
        p.fullName = res.fullName;
        if (ctx.user) ctx.user.fullName = res.fullName;
        const h1 = ctx.view.querySelector('[data-profile-fullname]');
        if (h1) h1.textContent = res.fullName || p.username;
        const avDisp = ctx.view.querySelector('[data-avatar-display]');
        if (avDisp) avDisp.innerHTML = renderAvatar(p.username, p.avatar, 86, res.fullName);
        if (typeof window !== 'undefined') window.updateUserFullName?.(res.fullName);
        nameDialog?.close?.();
        toast('Đã cập nhật tên hiển thị!');
      } catch (err) {
        if (!alive) return;
        const msg = err.fields?.fullName || err.message || 'Không thể cập nhật tên hiển thị';
        setNameErr(msg);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  // 4. Friends Tab (Search by Name / ID + Requests + Friends Grid)
  if (hasFriendsTab) {
    const friendsPane = ctx.view.querySelector('[data-pane="friends"]');
    const searchForm = ctx.view.querySelector('[data-friend-search-form]');
    const searchInput = ctx.view.querySelector('[data-friend-search-input]');
    const searchResultsEl = ctx.view.querySelector('[data-friend-search-results]');
    const requestsEl = ctx.view.querySelector('[data-friend-requests]');
    const gridEl = ctx.view.querySelector('[data-friends-grid]');
    const countEl = ctx.view.querySelector('[data-friends-count]');
    const tabBadgeEl = ctx.view.querySelector('[data-friends-tab-count]');
    const heroFriendsEl = ctx.view.querySelector('[data-hero-friends-count]');

    let searchSeq = 0;

    async function runFriendSearch(raw) {
      const q = String(raw || '').trim();
      if (!q) {
        searchSeq += 1;
        if (searchResultsEl) searchResultsEl.innerHTML = renderSearchResults([], '');
        return;
      }
      const seq = ++searchSeq;
      if (searchResultsEl) searchResultsEl.innerHTML = '<span class="faint pf-hint-line">Đang tìm kiếm...</span>';
      try {
        const res = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
        if (!alive || seq !== searchSeq) return;
        if (searchResultsEl) searchResultsEl.innerHTML = renderSearchResults(res.users || [], q);
      } catch (err) {
        if (!alive || seq !== searchSeq) return;
        if (searchResultsEl) searchResultsEl.innerHTML = `<span class="faint pf-hint-line">${esc(err.message || 'Lỗi tìm kiếm')}</span>`;
      }
    }

    async function refreshFriendsPanel() {
      try {
        friendsState = await api('/api/friends');
        if (!alive) return;
        p.friendsCount = friendsState.friends.length;
        if (requestsEl) requestsEl.innerHTML = renderRequestsSection(friendsState.incoming, friendsState.outgoing);
        if (gridEl) gridEl.innerHTML = renderFriendsGrid(friendsState.friends, p);
        if (countEl) countEl.textContent = String(friendsState.friends.length);
        if (heroFriendsEl) heroFriendsEl.textContent = `${friendsState.friends.length} bạn bè`;
        if (tabBadgeEl) {
          const badgeVal = friendsState.incoming.length || friendsState.friends.length;
          tabBadgeEl.textContent = String(badgeVal);
          tabBadgeEl.hidden = badgeVal <= 0;
        }
        const curQ = (searchInput?.value || '').trim();
        if (curQ) await runFriendSearch(curQ);
      } catch {}
    }

    searchForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(friendSearchTimer);
      runFriendSearch(searchInput?.value || '');
    });

    searchInput?.addEventListener('input', () => {
      clearTimeout(friendSearchTimer);
      friendSearchTimer = setTimeout(() => runFriendSearch(searchInput.value), 250);
    });

    friendsPane?.addEventListener('click', async (e) => {
      const sendBtn = e.target.closest('[data-friend-send]');
      const acceptBtn = e.target.closest('[data-friend-accept]');
      const rejectBtn = e.target.closest('[data-friend-reject]');
      const cancelBtn = e.target.closest('[data-friend-cancel]');
      const unfriendBtn = e.target.closest('[data-friend-unfriend]');
      const btn = sendBtn || acceptBtn || rejectBtn || cancelBtn || unfriendBtn;
      if (!btn) return;

      btn.disabled = true;
      try {
        if (sendBtn) {
          const res = await api('/api/friends/request', {
            method: 'POST',
            body: { targetUserId: Number(sendBtn.dataset.friendSend) },
          });
          toast(res.status === 'accepted' ? 'Hai bạn đã trở thành bạn bè!' : 'Đã gửi lời mời kết bạn!');
        } else if (acceptBtn) {
          await api(`/api/friends/${acceptBtn.dataset.friendAccept}/accept`, { method: 'POST' });
          toast('Đã chấp nhận lời mời kết bạn!');
        } else if (rejectBtn) {
          await api(`/api/friends/${rejectBtn.dataset.friendReject}/reject`, { method: 'POST' });
          toast('Đã từ chối lời mời kết bạn');
        } else if (cancelBtn) {
          await api(`/api/friends/${cancelBtn.dataset.friendCancel}`, { method: 'DELETE' });
          toast('Đã hủy lời mời kết bạn');
        } else if (unfriendBtn) {
          const name = unfriendBtn.dataset.friendName || 'người này';
          if (typeof confirm === 'function' && !confirm(`Hủy kết bạn với ${name}?`)) {
            btn.disabled = false;
            return;
          }
          await api(`/api/friends/${unfriendBtn.dataset.friendUnfriend}`, { method: 'DELETE' });
          toast('Đã hủy kết bạn');
        }
        await refreshFriendsPanel();
      } catch (err) {
        if (alive) {
          btn.disabled = false;
          toast(err.message || 'Không thể xử lý yêu cầu');
        }
      }
    });
  }

  // 5. History Tab Filters, Pagination & Code-View Modal
  if (hasHistoryTab) {
    const historyPane = ctx.view.querySelector('[data-pane="history"]');
    const filterForm = ctx.view.querySelector('[data-history-filters]');
    const qInput = ctx.view.querySelector('[data-history-q]');
    const verdictSelect = ctx.view.querySelector('[data-history-verdict]');
    const langSelect = ctx.view.querySelector('[data-history-lang]');
    const resetBtn = ctx.view.querySelector('[data-history-reset]');

    const subModal = ctx.view.querySelector('[data-sub-modal]');
    const subModalMeta = ctx.view.querySelector('[data-sub-modal-meta]');
    const subModalBody = ctx.view.querySelector('[data-sub-modal-body]');

    const syncResetBtn = () => {
      if (resetBtn) resetBtn.hidden = !(historyState.q || historyState.verdict || historyState.lang);
    };

    filterForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(historySearchTimer);
      historyState.q = (qInput?.value || '').trim();
      syncResetBtn();
      loadHistory(1);
    });

    qInput?.addEventListener('input', () => {
      clearTimeout(historySearchTimer);
      historySearchTimer = setTimeout(() => {
        historyState.q = (qInput.value || '').trim();
        syncResetBtn();
        loadHistory(1);
      }, 250);
    });

    verdictSelect?.addEventListener('change', () => {
      historyState.verdict = verdictSelect.value || '';
      syncResetBtn();
      loadHistory(1);
    });

    langSelect?.addEventListener('change', () => {
      historyState.lang = langSelect.value || '';
      syncResetBtn();
      loadHistory(1);
    });

    resetBtn?.addEventListener('click', () => {
      if (qInput) qInput.value = '';
      if (verdictSelect) verdictSelect.value = '';
      if (langSelect) langSelect.value = '';
      historyState.q = '';
      historyState.verdict = '';
      historyState.lang = '';
      syncResetBtn();
      loadHistory(1);
    });

    ctx.view.querySelectorAll('[data-sub-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => subModal?.close?.());
    });
    subModal?.addEventListener('click', (e) => e.target === subModal && subModal.close?.());

    let modalSource = '';
    async function openSubmissionModal(subId) {
      if (!subModal || !subModalBody) return;
      modalSource = '';
      if (subModalMeta) subModalMeta.textContent = `#${subId}`;
      subModalBody.innerHTML = '<span class="faint">Đang tải mã nguồn...</span>';
      subModal.showModal?.();
      try {
        const sub = await api(`/api/submissions/${encodeURIComponent(subId)}`);
        if (!alive) return;
        modalSource = sub.source || '';
        const hl = highlightCode(modalSource, sub.lang || 'c');
        if (subModalMeta) {
          subModalMeta.textContent = `#${sub.id} · ${sub.problemId} · ${fmtWhen(sub.createdAt)}`;
        }
        subModalBody.innerHTML = `
          <div class="pf-code-summary">
            <div class="pf-code-badges">
              ${badge(sub.verdict)}
              ${langBadge(sub.lang || 'c')}
              <span class="mono muted">${esc(statLine(sub))}</span>
              ${sub.testCount ? `<span class="faint">${sub.testsPassed ?? 0}/${sub.testCount} test</span>` : ''}
            </div>
            <div class="pf-code-actions">
              <button type="button" class="btn pf-btn-sm" data-sub-copy>Sao chép code</button>
              <a class="btn-primary pf-btn-sm" href="#/problem/${encodeURIComponent(sub.problemId)}">Mở bài tập →</a>
            </div>
          </div>
          ${sub.compileLog ? `<pre class="pf-code-log">${esc(sub.compileLog)}</pre>` : ''}
          <div class="pf-code-viewer">
            <pre class="pf-code-gutter" aria-hidden="true">${esc(hl.gutter)}</pre>
            <pre class="pf-code-pre"><code>${hl.html}</code></pre>
          </div>`;
        subModalBody.querySelector('[data-sub-copy]')?.addEventListener('click', async (ev) => {
          const copyBtn = ev.currentTarget;
          if (!copyBtn) return;
          try {
            await navigator.clipboard.writeText(modalSource);
            if (!alive) return;
            copyBtn.textContent = 'Đã sao chép ✓';
          } catch {
            toast('Không thể sao chép tự động');
          }
        });
      } catch (err) {
        if (!alive) return;
        subModalBody.innerHTML = `<span class="faint">${esc(err.message || 'Không thể tải bài nộp')}</span>`;
      }
    }

    historyPane?.addEventListener('click', (e) => {
      const pageBtn = e.target.closest('[data-history-page]');
      if (pageBtn && !pageBtn.disabled) {
        loadHistory(Number(pageBtn.dataset.historyPage));
        return;
      }
      const viewBtn = e.target.closest('[data-sub-view]');
      if (viewBtn) {
        openSubmissionModal(viewBtn.dataset.subView);
      }
    });
  }

  // 6. Avatar Dialog & Update
  if (isSelf) {
    const avatarDialog = ctx.view.querySelector('[data-avatar-dialog]');
    const previewBox = ctx.view.querySelector('[data-preview-avatar]');
    const fileInput = ctx.view.querySelector('[data-file-input]');
    let tempAvatar = p.avatar || '';

    const updatePreview = (val) => {
      tempAvatar = val;
      if (previewBox) previewBox.innerHTML = renderAvatar(p.username, val, 84, p.fullName);
    };

    ctx.view.querySelectorAll('[data-avatar-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updatePreview(p.avatar || '');
        avatarDialog?.showModal?.();
      });
    });

    ctx.view.querySelectorAll('[data-avatar-close]').forEach((btn) => {
      btn.addEventListener('click', () => avatarDialog?.close?.());
    });
    avatarDialog?.addEventListener('click', (e) => e.target === avatarDialog && avatarDialog.close?.());

    const btnUpload = ctx.view.querySelector('[data-btn-upload]');
    if (btnUpload && fileInput) {
      btnUpload.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
          toast('Ảnh gốc không được vượt quá 5MB');
          return;
        }
        try {
          const dataUrl = await resizeImageToDataUrl(file, 160);
          updatePreview(dataUrl);
        } catch {
          toast('Không thể đọc file ảnh');
        }
      });
    }

    ctx.view.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.preset);
        const ps = PRESET_AVATARS[idx];
        if (ps) updatePreview(emojiSvgDataUrl(ps.icon, ps.bg));
      });
    });

    ctx.view.querySelector('[data-avatar-reset]')?.addEventListener('click', () => updatePreview(''));

    ctx.view.querySelector('[data-avatar-save]')?.addEventListener('click', async () => {
      try {
        await api('/api/me/avatar', { method: 'PUT', body: { avatar: tempAvatar } });
        if (!alive) return;
        p.avatar = tempAvatar;
        const avDisp = ctx.view.querySelector('[data-avatar-display]');
        if (avDisp) avDisp.innerHTML = renderAvatar(p.username, tempAvatar, 86, p.fullName);
        if (typeof window !== 'undefined') window.updateUserAvatar?.(tempAvatar);
        avatarDialog?.close?.();
        toast('Đã cập nhật ảnh đại diện thành công!');
      } catch (err) {
        toast(err.message || 'Lỗi khi cập nhật ảnh đại diện');
      }
    });
  }

  // 7. Password Dialog
  if (isSelf) {
    const dialog = ctx.view.querySelector('[data-pw-dialog]');
    const form = ctx.view.querySelector('[data-pw]');
    const showErr = (fields) =>
      form?.querySelectorAll('[data-err]').forEach((el) => {
        el.textContent = fields[el.dataset.err] || '';
        form.querySelector(`[name="${el.dataset.err}"]`)?.classList.toggle('err', Boolean(fields[el.dataset.err]));
      });
    ctx.view.querySelector('[data-pw-open]')?.addEventListener('click', () => {
      form?.reset();
      showErr({});
      dialog?.showModal?.();
    });
    ctx.view.querySelector('[data-pw-close]')?.addEventListener('click', () => dialog?.close?.());
    dialog?.addEventListener('click', (e) => e.target === dialog && dialog.close?.());
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      if (data.next !== data.again) return showErr({ again: 'Mật khẩu nhập lại không khớp' });
      try {
        await api('/api/me/password', { method: 'POST', body: { current: data.current, next: data.next } });
        if (!alive) return;
        dialog?.close?.();
        if (ctx.user) ctx.user.mustChangePw = false;
        toast('Đã đổi mật khẩu thành công');
      } catch (err) {
        showErr(err.fields || {});
        if (!err.fields) toast(err.message);
      }
    });
  }

  // 8. Classroom Dialog & Joining + Google Classroom
  if (isSelf) {
    const joinDialog = ctx.view.querySelector('[data-join-dialog]');
    const joinForm = ctx.view.querySelector('[data-join-form]');
    const classListEl = ctx.view.querySelector('[data-classroom-list]');

    ctx.view.querySelector('[data-join-class-btn]')?.addEventListener('click', () => {
      joinForm?.reset();
      joinDialog?.showModal?.();
    });

    ctx.view.querySelector('[data-join-close]')?.addEventListener('click', () => joinDialog?.close?.());
    joinDialog?.addEventListener('click', (e) => e.target === joinDialog && joinDialog.close?.());

    joinForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const codeInput = joinForm.querySelector('[name="classCode"]');
      const code = (codeInput?.value || '').trim();
      if (!code) {
        toast('Vui lòng nhập mã lớp học');
        return;
      }

      const submitBtn = joinForm.querySelector('[data-join-submit]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await api('/api/classes/join', {
          method: 'POST',
          body: { classCode: code },
        });
        if (!alive) return;
        toast(res.message || 'Đã gửi yêu cầu tham gia lớp học!');
        joinDialog?.close?.();
        myClasses = await api('/api/my-classes');
        if (alive && classListEl) classListEl.innerHTML = renderClassList(myClasses);
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    ctx.view.querySelector('[data-connect-google-student]')?.addEventListener('click', async () => {
      try {
        const { url: authUrl } = await api('/api/classroom/auth-url');
        location.href = authUrl;
      } catch (err) {
        toast(`Lỗi tạo link kết nối: ${err.message}`);
      }
    });

    ctx.view.querySelector('[data-disconnect-google-student]')?.addEventListener('click', async () => {
      if (typeof confirm === 'function' && !confirm('Ngắt kết nối Google Classroom? Sau khi ngắt, hệ thống sẽ không thể tự động nộp bài giúp bạn.')) return;
      try {
        await api('/api/classroom/disconnect', { method: 'DELETE' });
        toast('Đã ngắt kết nối Google Classroom');
        location.reload();
      } catch (err) {
        toast(`Lỗi: ${err.message}`);
      }
    });
  }

  return () => {
    alive = false;
    clearTimeout(friendSearchTimer);
    clearTimeout(historySearchTimer);
  };
}
