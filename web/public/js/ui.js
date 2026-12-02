export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const VERDICTS = {
  AC: ['Accepted', '--ac'],
  WA: ['Wrong Answer', '--wa'],
  TLE: ['Time Limit Exceeded', '--tle'],
  MLE: ['Memory Limit Exceeded', '--mle'],
  RE: ['Runtime Error', '--re'],
  CE: ['Compilation Error', '--ce'],
  IE: ['Internal Error', '--pd'],
  PENDING: ['Đang chấm…', '--pd'],
};

export const verdictLabel = (v) => (VERDICTS[v] || VERDICTS.IE)[0];
export const verdictVar = (v) => `var(${(VERDICTS[v] || VERDICTS.IE)[1]})`;
export const verdictAbbr = (v) => (v === 'PENDING' ? '…' : v);
export const badge = (v) => `<b class="vbadge" style="--v:${verdictVar(v)}">${esc(verdictAbbr(v))}</b>`;
export const verdictText = (v, label = verdictLabel(v)) =>
  `<span class="vtext" style="--v:${verdictVar(v)}">${badge(v)}<span class="ellipsis">${esc(label)}</span></span>`;

/* Độ khó hiển thị bằng thước 3 vạch, không dùng màu verdict để tránh nhầm với kết quả chấm. */
const DIFF_LEVEL = { 'Dễ': 1, 'Trung bình': 2, 'Khó': 3 };
export const diffColor = () => 'var(--fg2)';
export const diffMeter = (d) => {
  const n = DIFF_LEVEL[d] || 0;
  return `<span class="diff" title="Độ khó: ${esc(d || '—')}"><i aria-hidden="true">${[1, 2, 3].map((k) => `<b class="${k <= n ? 'on' : ''}"></b>`).join('')}</i>${esc(d || '—')}</span>`;
};

export const SPINNER = '<span class="spinner" aria-hidden="true"></span>';

export const LANGS = {
  c: { name: 'C', badge: 'C11 · gcc', color: 'var(--fg2)' },
  cpp14: { name: 'C++14', badge: 'C++14 · g++', color: '#06b6d4' },
  cpp: { name: 'C++17', badge: 'C++17 · g++', color: '#3b82f6' },
  cpp20: { name: 'C++20', badge: 'C++20 · g++', color: '#6366f1' },
  py: { name: 'Python 3', badge: 'Python 3', color: '#eab308' },
  pypy3: { name: 'PyPy 3', badge: 'PyPy 3', color: '#f97316' },
  js: { name: 'Node.js', badge: 'JavaScript · Node', color: '#10b981' },
};
export const langName = (l = 'c') => {
  const norm =
    l === 'python' || l === 'py3'
      ? 'py'
      : l === 'c++' || l === 'cpp17'
        ? 'cpp'
        : l === 'c++14'
          ? 'cpp14'
          : l === 'c++20'
            ? 'cpp20'
            : l === 'pypy'
              ? 'pypy3'
              : l === 'javascript' || l === 'node' || l === 'nodejs'
                ? 'js'
                : l || 'c';
  return LANGS[norm]?.name || 'C';
};
export const langBadge = (l = 'c') => {
  const norm =
    l === 'python' || l === 'py3'
      ? 'py'
      : l === 'c++' || l === 'cpp17'
        ? 'cpp'
        : l === 'c++14'
          ? 'cpp14'
          : l === 'c++20'
            ? 'cpp20'
            : l === 'pypy'
              ? 'pypy3'
              : l === 'javascript' || l === 'node' || l === 'nodejs'
                ? 'js'
                : l || 'c';
  const info = LANGS[norm] || LANGS.c;
  return `<span class="pill mono" style="font-size:11px;padding:1px 6px;border-radius:4px;background:color-mix(in oklch, ${info.color} 15%, transparent);color:${info.color};font-weight:600;">${esc(info.name)}</span>`;
};
export const SHIMMER = '<div class="shimmer-track"><div></div></div>';

const NEW_FOR_MS = 3 * 86_400_000;
export function setStatus(set) {
  if (set.status === 'closed') return ['Đã đóng', 'var(--pd)'];
  if (set.deadline) {
    const d = set.deadline;
    if (Date.parse(d) < Date.now()) return ['Hết hạn', 'var(--pd)'];
    return [`Hạn nộp ${d.slice(8, 10)}/${d.slice(5, 7)}`, 'var(--tle)'];
  }
  if (set.openAt && Date.now() - Date.parse(set.openAt) < NEW_FOR_MS) return ['Mới', 'var(--ce)'];
  return ['Đang mở', 'var(--ac)'];
}
export const pillStyle = (color) => `color:${color}`;

const pad = (n) => String(n).padStart(2, '0');
/* "Vừa xong", "Hôm nay 21:40", "Hôm qua 20:58", "21:20, 08/10" */
export function fmtWhen(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const now = new Date();
  if (now - d < 60_000) return 'Vừa xong';
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ms >= startOfToday) return `Hôm nay ${hm}`;
  if (ms >= startOfToday - 86_400_000) return `Hôm qua ${hm}`;
  return `${hm}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/* Định dạng thời lượng làm bài: "24p 15s", "1h 10p" */
export function fmtWorkTime(ms) {
  if (!ms || ms <= 0) return '—';
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const remM = m % 60;
    return `${h}h ${remM}p`;
  }
  return `${m}p ${pad(s)}s`;
}

/* Định dạng giờ đồng hồ chính xác: "14:28:15" */
export function fmtClock(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const statLine = (s) =>
  s.verdict === 'CE' || s.verdict === 'PENDING' || s.verdict === 'IE'
    ? '—'
    : `${s.verdict === 'TLE' ? '> ' : ''}${s.time_ms ?? s.timeMs ?? 0} ms · ${s.memory_kb ?? s.memoryKb ?? 0} KB`;

/* Avatar trung tính: chữ viết tắt là đủ phân biệt, không cần mỗi người một màu. */
export const avatarColor = () => 'var(--bg3)';
export const initials = (name = '', fullName = '') => {
  let target = String(fullName || '').trim() || String(name || '').trim();
  // Bỏ phần chú thích trong ngoặc đơn như (teacher_lan) nếu có
  target = target.replace(/\s*\([^)]*\)/g, '').trim();
  if (!target) return '?';
  const words = target.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length >= 2) {
    const w1 = words[words.length - 2];
    const w2 = words[words.length - 1];
    const c1 = (w1.match(/[\p{L}\p{N}]/u) || [''])[0];
    const c2 = (w2.match(/[\p{L}\p{N}]/u) || [''])[0];
    return (c1 + c2).toUpperCase() || target.slice(0, 2).toUpperCase();
  }
  if (words.length === 1) {
    const w = words[0];
    return w.slice(0, 2).toUpperCase();
  }
  return String(name).slice(0, 2).toUpperCase() || '?';
};

export function renderAvatar(nameOrUser = '', avatar = '', size = 26, fullName = '') {
  let name = '';
  let av = avatar;
  let fn = fullName;
  let sz = size;
  if (typeof nameOrUser === 'object' && nameOrUser !== null) {
    name = nameOrUser.username || nameOrUser.name || '';
    av = nameOrUser.avatar || (typeof avatar === 'string' ? avatar : '') || '';
    fn = nameOrUser.fullName || nameOrUser.full_name || fullName || '';
    if (typeof avatar === 'number') sz = avatar;
  } else {
    name = String(nameOrUser || '');
    if (typeof avatar === 'number') {
      sz = avatar;
      av = '';
    }
  }
  const safeName = fn || name;
  const initText = initials(name, fn);
  if (av && (av.startsWith('data:image/') || av.startsWith('http://') || av.startsWith('https://'))) {
    return `<img class="avatar" src="${esc(av)}" alt="${esc(safeName)}" referrerpolicy="no-referrer" loading="lazy" data-avatar-fallback="${esc(initText)}" data-avatar-size="${sz}" style="width:${sz}px;height:${sz}px;object-fit:cover;border-radius:50%;display:inline-block;vertical-align:middle;flex-shrink:0;" />`;
  }
  return `<span class="avatar" style="width:${sz}px;height:${sz}px;font-size:${Math.max(9, Math.round(sz * 0.42))}px;background:${avatarColor()};display:inline-grid;place-items:center;border-radius:50%;vertical-align:middle;font-weight:600;flex-shrink:0;">${esc(initText)}</span>`;
}

if (typeof document !== 'undefined') {
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.classList.contains('avatar') || !img.dataset.avatarFallback) return;
      const sz = Number(img.dataset.avatarSize) || 26;
      const span = document.createElement('span');
      span.className = 'avatar';
      span.style.cssText = `width:${sz}px;height:${sz}px;font-size:${Math.max(9, Math.round(sz * 0.42))}px;background:${avatarColor()};display:inline-grid;place-items:center;border-radius:50%;vertical-align:middle;font-weight:600;flex-shrink:0;`;
      span.textContent = img.dataset.avatarFallback;
      img.replaceWith(span);
    },
    true,
  );
}

/* Markdown + công thức $...$ (KaTeX). Tách công thức ra trước để marked không phá dấu _ và \. */
export function renderMarkdown(md) {
  if (!md) return '';
  if (!window.marked) return `<p>${esc(md)}</p>`;
  const formulas = [];
  const guarded = md.replace(/\$([^$\n]+)\$/g, (_, tex) => `@@MATH${formulas.push(tex) - 1}@@`);
  return marked.parse(guarded).replace(/@@MATH(\d+)@@/g, (_, i) => {
    const tex = formulas[Number(i)];
    return window.katex ? katex.renderToString(tex, { throwOnError: false }) : `<code>${esc(tex)}</code>`;
  });
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2400);
}

export const isWide = () => window.matchMedia('(min-width: 820px)').matches;

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

export const themeIcon = (t = currentTheme()) =>
  t === 'dark'
    ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="pointer-events:none;display:block"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`
    : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="pointer-events:none;display:block"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;

export const themeTooltip = (t = currentTheme()) =>
  t === 'dark'
    ? 'Chế độ nền tối (Bấm để chuyển sang nền sáng)'
    : 'Chế độ nền sáng (Bấm để chuyển sang nền tối)';

export const themeText = () => (currentTheme() === 'dark' ? 'Nền tối' : 'Nền sáng');

export const themeButton = () => {
  const isDark = currentTheme() === 'dark';
  return `
<label class="theme-switch" title="${isDark ? 'Chế độ nền tối (Gạt để chuyển sang sáng)' : 'Chế độ nền sáng (Gạt để chuyển sang tối)'}">
  <span class="theme-sun"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="#ffd43b"><circle r="5" cy="12" cx="12"></circle><path d="m21 13h-1a1 1 0 0 1 0-2h1a1 1 0 0 1 0 2zm-17 0h-1a1 1 0 0 1 0-2h1a1 1 0 0 1 0 2zm13.66-5.66a1 1 0 0 1 -.66-.29 1 1 0 0 1 0-1.41l.71-.71a1 1 0 1 1 1.41 1.41l-.71.71a1 1 0 0 1 -.75.29zm-12.02 12.02a1 1 0 0 1 -.71-.29 1 1 0 0 1 0-1.41l.71-.66a1 1 0 0 1 1.41 1.41l-.71.71a1 1 0 0 1 -.7.24zm6.36-14.36a1 1 0 0 1 -1-1v-1a1 1 0 0 1 2 0v1a1 1 0 0 1 -1 1zm0 17a1 1 0 0 1 -1-1v-1a1 1 0 0 1 2 0v1a1 1 0 0 1 -1 1zm-5.66-14.66a1 1 0 0 1 -.7-.29l-.71-.71a1 1 0 0 1 1.41-1.41l.71.71a1 1 0 0 1 0 1.41 1 1 0 0 1 -.71.29zm12.02 12.02a1 1 0 0 1 -.7-.29l-.66-.71a1 1 0 0 1 1.36-1.36l.71.71a1 1 0 0 1 0 1.41 1 1 0 0 1 -.71.24z"></path></g></svg></span>
  <span class="theme-moon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 512"><path d="m223.5 32c-123.5 0-223.5 100.3-223.5 224s100 224 223.5 224c60.6 0 115.5-24.2 155.8-63.4 5-4.9 6.3-12.5 3.1-18.7s-10.1-9.7-17-8.5c-9.8 1.7-19.8 2.6-30.1 2.6-96.9 0-175.5-78.8-175.5-176 0-65.8 36-123.1 89.3-153.3 6.1-3.5 9.2-10.5 7.7-17.3s-7.3-11.9-14.3-12.5c-6.3-.5-12.6-.8-19-.8z"></path></svg></span>   
  <input type="checkbox" class="theme-switch-input" data-act="theme" ${isDark ? 'checked' : ''} aria-label="Đổi nền sáng/tối">
  <span class="theme-slider"></span>
</label>`;
};
