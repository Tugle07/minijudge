import { api } from '../api.js?v=548eb69b';
import { esc, fmtWhen } from '../ui.js?v=b772bd8a';

function fmtDueLeft(deadlineMs) {
  const diff = deadlineMs - Date.now();
  if (diff <= 0) return 'Sắp hết hạn';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Còn ${Math.max(1, mins)} phút`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins && hours < 12 ? `Còn ${hours}g ${remMins}p` : `Còn ${hours} giờ`;
}

export function resumeStripHtml(resume = {}) {
  const last = resume?.lastAttempt || null;
  const deadlines = Array.isArray(resume?.upcomingDeadlines) ? resume.upcomingDeadlines : [];
  if (!last && !deadlines.length) return '';

  const cards = [];
  if (last) {
    const href = `#/problem/${encodeURIComponent(last.problemId)}${last.setId ? `?set=${encodeURIComponent(last.setId)}` : ''}`;
    const statusBadge = last.status === 'tried' ? 'Đã thử · Chưa AC' : 'Đang làm dở';
    cards.push(`
      <div class="home-resume-card is-attempt" data-go="${href}" role="button" tabindex="0">
        <div class="home-resume-top">
          <span class="home-resume-pill is-attempt">${statusBadge}</span>
          <span class="home-resume-time">${esc(fmtWhen(last.startedAt))}</span>
        </div>
        <div class="home-resume-title">
          <span class="mono home-resume-pid">${esc(last.problemId)}</span>
          <span>${esc(last.title)}</span>
        </div>
        <div class="home-resume-foot">
          <span class="home-resume-meta">${last.setTitle ? esc(last.setTitle) : esc(last.difficulty || 'Luyện tập')}</span>
          <span class="home-resume-cta">Làm tiếp ➔</span>
        </div>
      </div>`);
  }

  for (const d of deadlines) {
    const href = `#/class/${encodeURIComponent(d.classroomId)}`;
    const progressTxt = d.totalCount > 0 ? `${d.solvedCount}/${d.totalCount} bài` : '';
    cards.push(`
      <div class="home-resume-card is-deadline" data-go="${href}" role="button" tabindex="0">
        <div class="home-resume-top">
          <span class="home-resume-pill is-deadline">⏰ ${esc(fmtDueLeft(d.deadline))}${d.isTimed ? ' · Tính giờ' : ''}</span>
          <span class="home-resume-time">${esc(fmtWhen(d.deadline))}</span>
        </div>
        <div class="home-resume-title">${esc(d.title)}</div>
        <div class="home-resume-foot">
          <span class="home-resume-meta">${esc(d.className)}${progressTxt ? ` · <b>${progressTxt}</b>` : ''}</span>
          <span class="home-resume-cta">Vào lớp →</span>
        </div>
      </div>`);
  }

  const subText = last && deadlines.length
    ? 'Bài làm dở &amp; hạn nộp sắp tới'
    : (last ? 'Bài tập bạn vừa thực hành gần nhất' : 'Bài tập lớp cần nộp trong 48 giờ tới');

  return `
    <section class="home-resume" aria-label="Tiếp tục ngay">
      <div class="home-resume-head">
        <span class="home-resume-eyebrow">⚡ Tiếp tục ngay</span>
        <span class="home-resume-sub">${subText}</span>
      </div>
      <div class="home-resume-grid">
        ${cards.join('')}
      </div>
    </section>`;
}

function parseRating(str) {
  if (!str) return 5.0;
  const m = String(str).match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return 5.0;
  let val = parseFloat(m[1].replace(',', '.'));
  if (isNaN(val)) return 5.0;
  if (val > 5 && val <= 10) val = val / 2;
  return Math.max(0, Math.min(5, val));
}

function renderStarsHtml(ratingStr) {
  const score = parseRating(ratingStr);
  const stars = [1, 2, 3, 4, 5].map((i) => {
    const diff = score - (i - 1);
    if (diff >= 0.85) {
      return '<span style="color:#f59e0b">★</span>';
    } else if (diff >= 0.15) {
      const fillPct = Math.round(diff * 100);
      return `<span style="position:relative;display:inline-block;color:rgba(148,163,184,0.35);line-height:1">★<span style="position:absolute;top:0;left:0;width:${fillPct}%;overflow:hidden;color:#f59e0b;white-space:nowrap;line-height:1">★</span></span>`;
    } else {
      return '<span style="color:rgba(148,163,184,0.35)">★</span>';
    }
  }).join('');
  return `<span class="course-stars-flex" title="${score.toFixed(1)}/5 sao" style="display:inline-flex;gap:2px;font-size:13px;line-height:1;user-select:none">${stars}</span>`;
}

const THEME_PRESETS = {
  blue: { gradient: 'linear-gradient(135deg, #090d16 0%, #1e3a8a 50%, #0284c7 100%)', avatar: '👨‍💻' },
  amber: { gradient: 'linear-gradient(135deg, #18181b 0%, #7c2d12 50%, #ea580c 100%)', avatar: '⚡' },
  purple: { gradient: 'linear-gradient(135deg, #09090b 0%, #4c1d95 50%, #8b5cf6 100%)', avatar: '🏆' },
  emerald: { gradient: 'linear-gradient(135deg, #064e3b 0%, #047857 50%, #10b981 100%)', avatar: '🚀' },
  ruby: { gradient: 'linear-gradient(135deg, #881337 0%, #be123c 50%, #f43f5e 100%)', avatar: '🎯' },
  cyan: { gradient: 'linear-gradient(135deg, #083344 0%, #0e7490 50%, #06b6d4 100%)', avatar: '💻' },
  dark: { gradient: 'linear-gradient(135deg, #18181b 0%, #27272a 50%, #3f3f46 100%)', avatar: '⚙️' },
};

const DEFAULT_COURSE_METAS = {
  'Kỹ Thuật Lập Trình - [ C ]': {
    badge: 'CHÍNH QUY · UTC2',
    tech: 'C11 · GCC -O2',
    sub: '11 Chương bài học bám sát chuẩn đầu ra KTLT',
    dept: 'Bộ môn Kỹ thuật Lập trình · UTC2',
    theme: 'blue',
    rating: '5.0 (Đề cương chính thức)',
    highlights: [
      '11 Chương bài học bám sát đề cương chuẩn',
      'Website chấm tự động 24/7 với hệ thống MiniJudge',
      'Hơn 100 bài tập thực hành từ cơ bản đến nâng cao',
    ],
    infoItems: [
      { icon: '📖', text: '11 Chương / Khối bài học' },
      { icon: '💻', text: '109 Bài tập thực hành' },
      { icon: '🏛️', text: 'Bộ môn Kỹ thuật Lập trình · UTC2' },
      { icon: '🎯', text: 'Mở tự do 24/7 · Nộp bài tự động' },
    ],
  },
  'Luyện thi & Thực hành': {
    badge: 'THỰC CHIẾN · PHÒNG THI',
    tech: 'ICPC · SUBTASK',
    sub: 'Bộ đề thi Giữa kỳ, Cuối kỳ & Đề K13 thật',
    dept: 'Bộ môn Kỹ thuật Lập trình · UTC2',
    theme: 'amber',
    highlights: [
      'Đề thi thực hành giữa kỳ & cuối kỳ có giới hạn',
      'Chấm tự động theo thời gian thực (Subtask/ICPC)',
      'Rèn luyện kỹ năng giải đề dưới áp lực thời gian',
    ],
  },
  'Luyện thi & Đánh giá năng lực': {
    badge: 'THỰC CHIẾN · PHÒNG THI',
    tech: 'ICPC · SUBTASK',
    sub: 'Bộ đề thi Giữa kỳ, Cuối kỳ & Đề K13 thật',
    dept: 'Bộ môn Kỹ thuật Lập trình · UTC2',
    theme: 'amber',
    highlights: [
      'Đề thi thực hành giữa kỳ & cuối kỳ có giới hạn',
      'Chấm tự động theo thời gian thực (Subtask/ICPC)',
      'Rèn luyện kỹ năng giải đề dưới áp lực thời gian',
    ],
  },
  'Chinh phục điểm 10 & Olympic': {
    badge: 'NÂNG CAO · OLYMPIC',
    tech: 'ALGORITHM · ICPC',
    sub: 'Tư duy thuật toán & Bộ đề thử thách phân loại',
    dept: 'Đội tuyển Olympic Tin học UTC2',
    theme: 'purple',
    highlights: [
      'Tư duy thuật toán phân loại & tối ưu thời gian chạy',
      'Bộ đề thử thách tổng hợp dành cho sinh viên xuất sắc',
      'Chuẩn bị nền tảng tham gia Olympic Tin học SV',
    ],
  },
  'Nâng cao': {
    badge: 'NÂNG CAO · OLYMPIC',
    tech: 'ALGORITHM · ICPC',
    sub: 'Tư duy thuật toán & Bộ đề thử thách phân loại',
    dept: 'Đội tuyển Olympic Tin học UTC2',
    theme: 'purple',
    highlights: [
      'Tư duy thuật toán phân loại & tối ưu thời gian chạy',
      'Bộ đề thử thách tổng hợp dành cho sinh viên xuất sắc',
      'Chuẩn bị nền tảng tham gia Olympic Tin học SV',
    ],
  },
};

export async function render(ctx) {
  const { summary, sets, banner, coursesMeta = {}, resume = {} } = await api('/api/home');

  const total = sets.reduce((t, s) => t + s.count, 0);
  const next = sets.find((s) => s.count && s.ac < s.count);
  const stat = (label, value, unit) =>
    `<div class="ov-stat"><span>${label}</span><b class="num">${value}</b><small>${unit}</small></div>`;

  ctx.view.innerHTML = `
    <main class="page home">
      <section class="overview">
        <div class="ov-head">
          <h1 class="page-title">Khóa học Lập trình</h1>
          ${
            next
              ? `<button class="btn-primary ov-next" data-go="#/set/${encodeURIComponent(next.id)}"><span>Theo lộ trình: ${esc(next.title)}</span><span class="num ov-next-n">${next.ac}/${next.count}</span></button>`
              : '<span class="muted">Đã AC toàn bộ bài hiện có.</span>'
          }
        </div>
        <div class="ov-stats">
          ${stat('Đã giải', summary.solved, `/ ${total} bài`)}
          ${stat('Đã thử, chưa AC', Math.max(0, summary.tried - summary.solved), 'bài')}
          ${stat('Chuỗi nộp bài', summary.streak, 'ngày liên tiếp')}
          ${stat('Tỷ lệ hoàn thành', total ? `${Math.round((summary.solved / total) * 100)}%` : '0%', `${summary.solved}/${total} bài`)}
        </div>
      </section>
      ${banner ? `<div class="banner-preview" role="note"><span style="text-wrap:pretty">${esc(banner)}</span></div>` : ''}
      ${resumeStripHtml(resume)}

      <div data-grid></div>
    </main>`;

  let alive = true;
  const rafIds = new Set();
  if (typeof requestAnimationFrame === 'function') {
    /* Số liệu tổng quan đếm dần lên khi mở trang */
    ctx.view.querySelectorAll('.ov-stat b').forEach((el) => {
      const m = el.textContent.match(/^(\d+)(.*)$/);
      if (!m) return;
      const end = parseInt(m[1], 10);
      const t0 = performance.now();
      const step = (t) => {
        if (!alive) return;
        const k = Math.min(1, (t - t0) / 700);
        el.textContent = `${Math.round(end * (1 - (1 - k) ** 3))}${m[2]}`;
        if (k < 1) {
          const id = requestAnimationFrame(step);
          rafIds.add(id);
        }
      };
      const id = requestAnimationFrame(step);
      rafIds.add(id);
    });
  }

  const onResumeKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target?.closest?.('.home-resume-card[data-go]');
    if (!card) return;
    e.preventDefault();
    card.click();
  };
  ctx.view.addEventListener?.('keydown', onResumeKey);

  const grid = ctx.view.querySelector('[data-grid]');

  function courseCard(name, items, index) {
    const totalP = items.reduce((t, s) => t + s.count, 0);
    const solvedP = items.reduce((t, s) => t + s.ac, 0);
    const pct = totalP ? Math.round((solvedP / totalP) * 100) : 0;
    const isDone = totalP && solvedP === totalP;
    const href = `#/course/${encodeURIComponent(name)}`;

    const meta = {
      ...(DEFAULT_COURSE_METAS[name] || {}),
      ...(coursesMeta[name] || {}),
    };
    const themeKey = meta.theme || ['blue', 'amber', 'purple', 'emerald'][index % 4];
    const theme = THEME_PRESETS[themeKey] || THEME_PRESETS.blue;
    const bannerGradient = (meta.customColor && meta.customColor.trim())
      ? `linear-gradient(135deg, #090d16 0%, ${meta.customColor.trim()} 65%, color-mix(in srgb, ${meta.customColor.trim()} 75%, #ffffff) 100%)`
      : theme.gradient;

    const badge = meta.badge || 'CHÍNH QUY · UTC2';
    const tech = meta.tech || 'C11 · GCC -O2';
    const sub = meta.sub || `${items.length} Khối bài học bám sát chương trình`;
    const dept = meta.dept || 'Bộ môn Kỹ thuật Lập trình · UTC2';

    const infoItems = Array.isArray(meta.infoItems) && meta.infoItems.length === 4
      ? meta.infoItems
      : [
          { icon: '📖', text: meta.customSetsLabel || `${items.length} Chương / Khối bài học` },
          { icon: '💻', text: meta.customProblemsLabel || `${totalP} Bài tập thực hành` },
          { icon: '🏛️', text: meta.dept || dept },
          { icon: '🎯', text: meta.schedule || 'Mở tự do 24/7 · Nộp bài tự động' },
        ];

    return `
      <div class="course-card-pro" data-go="${href}">
        <div class="course-banner" style="background:${bannerGradient}">
          <div class="course-banner-top">
            <span class="course-badge">${esc(badge)}</span>
            <span class="course-tech-tag">${esc(tech)}</span>
          </div>
          <div class="course-banner-bottom" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin-top:auto">
            <div style="min-width:0;flex:1">
              <div class="course-banner-title">${esc(name)}</div>
              <div class="course-banner-sub">${esc(sub)}</div>
            </div>
            <span class="course-banner-avatar">${theme.avatar}</span>
          </div>
        </div>
        <div class="course-content">
          <div class="course-rating-row">
            <span class="course-rating-text" style="font-weight:600;color:var(--ac);font-size:12.5px">📘 ${esc(meta.rating || 'Đề cương chính thức')}</span>
          </div>
          <h3 class="course-title-main">${esc(name)}</h3>
          <div class="course-meta-list">
            ${infoItems.map((it) => `
              <div class="course-meta-item">
                <i>${esc(it.icon || '•')}</i> <span><b>${esc(it.text || '')}</b></span>
              </div>
            `).join('')}
          </div>
          <div class="course-progress-box">
            <div class="course-progress-label">
              <span>Tiến độ cá nhân</span>
              <b>${solvedP}/${totalP} bài (${pct}%)</b>
            </div>
            <div class="course-progress-bar">
              <div style="width:${pct}%"></div>
            </div>
            <button class="course-cta-btn" type="button">
              ${isDone ? 'Xem lại lộ trình ✓' : solvedP > 0 ? 'Tiếp tục học ➔' : 'Vào học ngay ➔'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function draw() {
    // Group sets by course
    const groups = new Map();
    for (const s of sets) {
      const g = (s.group || '').trim();
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(s);
    }

    // Courses (named groups)
    const courses = [];
    for (const [name, items] of groups.entries()) {
      if (!name) continue;
      const cm = coursesMeta[name];
      if (cm && (cm.visibility === 'unlisted' || cm.visibility === 'draft')) {
        continue;
      }
      courses.push({ name, items });
    }

    if (!courses.length) {
      grid.innerHTML = `
        <div class="empty-box">
          <b style="font-size:17px;font-weight:600">Chưa có khóa học nào được công bố</b>
          <span class="muted" style="font-size:14px">Các khóa học sẽ sớm được Giảng viên cập nhật.</span>
        </div>`;
      return;
    }

    // Render Course Cards Grid - Trang luyện tập CHỈ hiển thị các khóa học
    const html = `
      <section class="courses-section">
        <div class="courses-head" style="align-items:center;">
          <h2 style="margin:0;">Khóa học & Lộ trình đào tạo</h2>
          <span class="count">${courses.length} khóa học</span>
        </div>
        <div class="courses-grid">
          ${courses.map((c, i) => courseCard(c.name, c.items, i)).join('')}
        </div>
      </section>
    `;

    grid.innerHTML = html;
  }

  draw();

  return () => {
    alive = false;
    if (typeof cancelAnimationFrame === 'function') {
      for (const id of rafIds) cancelAnimationFrame(id);
    }
    rafIds.clear();
    ctx.view.removeEventListener?.('keydown', onResumeKey);
  };
}
