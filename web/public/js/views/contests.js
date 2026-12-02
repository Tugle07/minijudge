import { api } from '../api.js?v=548eb69b';
import { esc } from '../ui.js?v=b26a450b';

const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
export const fmtDuration = (ms) => {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}` : `${m} phút`;
};
export function fmtCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${pad(m)}:${pad(s % 60)}`;
}

const PHASE = {
  upcoming: ['Sắp diễn ra', 'var(--ce)'],
  running: ['Đang diễn ra', 'var(--ac)'],
  ended: ['Đã kết thúc', 'var(--pd)'],
  draft: ['Nháp (chỉ Admin thấy)', 'var(--tle)'],
};

const CONTEST_FILTERS = [
  ['all', 'Tất cả'],
  ['running', 'Đang diễn ra'],
  ['upcoming', 'Sắp mở'],
  ['ended', 'Đã kết thúc'],
];

export async function render(ctx) {
  ctx.view.innerHTML = '<main class="page" style="max-width:900px" data-list></main>';
  const root = ctx.view.querySelector('[data-list]');
  let data;
  let offset = 0;
  let statusFilter = 'all';
  let alive = true;

  function draw() {
    if (!alive || !data) return;
    const now = Date.now() + offset;
    const allContests = Array.isArray(data.contests) ? data.contests : [];
    const card = (c) => {
      const [label, color] = PHASE[c.phase] || PHASE.ended;
      const when =
        c.phase === 'upcoming'
          ? `Bắt đầu sau <b class="mono" data-countdown-start="${c.startAt}">${fmtCountdown(c.startAt - now)}</b>`
          : c.phase === 'running'
            ? `Còn <b class="mono" data-countdown-end="${c.endAt}">${fmtCountdown(c.endAt - now)}</b>`
            : `Kết thúc lúc ${fmtTime(c.endAt)}`;
      const isAdmin = ctx.user?.role === 'admin';
      const cta = c.phase === 'running'
        ? (c.finished ? (c.canSeeBoard ? 'Xem bảng xếp hạng' : 'Xem bài đã nộp') : c.joined ? 'Tiếp tục làm bài' : 'Vào phòng thi')
        : c.phase === 'ended'
          ? (c.canSeeBoard ? 'Xem bảng xếp hạng' : 'Xem kết quả')
          : (c.phase === 'draft' && isAdmin ? 'Xem trước (Admin)' : 'Xem thông tin');
      const targetUrl = (c.phase === 'draft' && isAdmin) ? `#/contest/${c.id}?preview=1` : `#/contest/${c.id}`;
      return `
        <button class="contest-card ${c.phase}" data-go="${targetUrl}">
          <div class="contest-card-top">
            <span class="pill" style="color:${color}">${label}</span>
            ${c.visibility === 'restricted' ? '<span class="pill" style="background:color-mix(in oklch, #ea580c 15%, transparent);color:#ea580c;border:1px solid color-mix(in oklch, #ea580c 35%, transparent);font-size:11px;padding:2px 7px;font-weight:600">🔒 Chỉ định</span>' : ''}
            <span class="faint" style="font-size:13px">${c.problemCount} bài · ${fmtDuration(c.endAt - c.startAt)}</span>
          </div>
          <b class="contest-card-title">${esc(c.title)}</b>
          <span class="muted" style="font-size:14px">${fmtTime(c.startAt)} – ${fmtTime(c.endAt)}</span>
          <div class="contest-card-foot"><span style="font-size:14px">${when}</span><span class="btn ${c.phase === 'running' && !c.finished ? 'btn-go' : ''}">${cta}</span></div>
          ${c.allowed ? '' : '<span class="faint" style="font-size:13px">Bạn không có trong danh sách thí sinh của cuộc thi này.</span>'}
        </button>`;
    };

    const byKey = {
      running: allContests.filter((c) => c.phase === 'running'),
      upcoming: allContests.filter((c) => c.phase === 'upcoming' || c.phase === 'draft'),
      ended: allContests.filter((c) => c.phase === 'ended'),
    };
    const counts = {
      all: allContests.length,
      running: byKey.running.length,
      upcoming: byKey.upcoming.length,
      ended: byKey.ended.length,
    };

    const allGroups = [
      ['running', 'Đang diễn ra', byKey.running],
      ['upcoming', 'Sắp mở', byKey.upcoming],
      ['ended', 'Đã kết thúc', byKey.ended],
    ];
    const groups = allGroups
      .filter(([key, , list]) => (statusFilter === 'all' || statusFilter === key) && list.length);

    const filterBar = `
      <div class="chip-row contest-filters" role="group" aria-label="Lọc trạng thái cuộc thi">
        ${CONTEST_FILTERS.map(([k, lbl]) => `
          <button type="button" class="chip ${statusFilter === k ? 'on' : ''}" data-contest-filter="${k}" aria-pressed="${statusFilter === k}">
            <span>${lbl}</span><span class="count">${counts[k]}</span>
          </button>
        `).join('')}
      </div>`;

    const bodyHtml = groups.length
      ? groups.map(([, title, list]) => `<section class="contest-group"><h2 class="section-title">${title}</h2>${list.map(card).join('')}</section>`).join('')
      : allContests.length
        ? '<div class="empty-box"><b>Không có cuộc thi nào ở trạng thái này</b><span class="muted">Chọn trạng thái khác hoặc quay lại danh sách tất cả.</span><button type="button" class="btn" data-contest-filter="all">Xem tất cả</button></div>'
        : '<div class="empty-box"><b>Chưa có cuộc thi nào</b><span class="muted">Khi giáo viên mở cuộc thi, nó sẽ hiện ở đây.</span></div>';

    root.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px">
        <h1 class="page-title">Cuộc thi</h1>
        <p class="muted" style="margin:0">Làm bài trong phòng thi: toàn màn hình, một tab, chấm điểm theo subtask.</p>
      </div>
      ${filterBar}
      ${bodyHtml}`;
  }

  const onClick = (e) => {
    const btn = e.target?.closest?.('[data-contest-filter]');
    if (!btn) return;
    const next = btn.dataset.contestFilter;
    if (!next || next === statusFilter) return;
    statusFilter = next;
    draw();
  };
  root.addEventListener('click', onClick);

  async function load() {
    data = await api('/api/contests');
    if (!alive) return;
    offset = data.now - Date.now();
    draw();
  }
  await load();

  // Chỉ cập nhật văn bản đếm ngược mỗi giây, không vẽ lại toàn bộ DOM tránh nhấp nháy
  function updateCountdowns() {
    if (!alive) return;
    const now = Date.now() + offset;
    let needsFullRedraw = false;

    root.querySelectorAll('[data-countdown-start]').forEach((el) => {
      const startAt = Number(el.dataset.countdownStart);
      const diff = startAt - now;
      if (diff <= 0) {
        needsFullRedraw = true;
      } else {
        el.textContent = fmtCountdown(diff);
      }
    });

    root.querySelectorAll('[data-countdown-end]').forEach((el) => {
      const endAt = Number(el.dataset.countdownEnd);
      const diff = endAt - now;
      if (diff <= 0) {
        needsFullRedraw = true;
      } else {
        el.textContent = fmtCountdown(diff);
      }
    });

    if (needsFullRedraw) {
      load().catch(() => {});
    }
  }

  const tick = setInterval(updateCountdowns, 1000);
  const refresh = setInterval(async () => {
    try {
      const fresh = await api('/api/contests');
      if (!alive) return;
      const oldKeys = data?.contests?.map((c) => `${c.id}:${c.phase}:${c.allowed}:${c.finished}:${c.canSeeBoard}`).join('|');
      const newKeys = fresh?.contests?.map((c) => `${c.id}:${c.phase}:${c.allowed}:${c.finished}:${c.canSeeBoard}`).join('|');
      if (oldKeys !== newKeys) {
        data = fresh;
        offset = data.now - Date.now();
        draw();
      }
    } catch {}
  }, 4000);

  return () => {
    alive = false;
    clearInterval(tick);
    clearInterval(refresh);
    root.removeEventListener('click', onClick);
  };
}
