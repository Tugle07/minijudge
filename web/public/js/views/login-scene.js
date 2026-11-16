/* Khung cảnh "góc làm việc" trên trang login.
 * Mọi tọa độ đo theo pixel của ảnh nền (SCENE.w × SCENE.h) rồi đổi ra % nên luôn khớp vật thể
 * ở mọi tỉ lệ màn hình / mức zoom. Thay ảnh mới: chỉ cần đo lại các số dưới đây. */
import { esc } from '../ui.js?v=31';
import { openBook } from './book-reader.js?v=2';

export const SCENE = {
  w: 1376,
  h: 768,
  /* Trùm kín vùng chữ sáng của màn hình (ảnh mới: màn hình còn chữ loạn) để phủ IDE lên. */
  monitor: { x1: 390, y1: 160, x2: 983, y2: 404 },
  /* Khung kệ ôm chồng sách: 2 trụ đứng + đáy (toạ độ ảnh gốc). */
  shelf: [
    '60,500 76,499 76,636 58,650',
    '335,503 352,505 357,630 340,626',
    '56,632 358,626 362,652 58,658',
  ],
  /* Chồng sách từ trên xuống; mỗi cuốn là một đa giác bám theo phối cảnh.
   * id khớp với web/public/content/books.json. */
  books: [
    { id: 'dsa', points: '78,517 127,499 337,503 337,531 296,551 78,551' },
    { id: 'cpp', points: '75,551 296,551 337,531 337,556 293,574 75,574' },
    { id: 'oop', points: '75,574 293,574 337,556 337,583 290,602 75,602' },
    { id: 'python', points: '75,602 290,602 337,583 337,611 290,629 75,629' },
  ],
};

const pct = (v, total) => `${((v / total) * 100).toFixed(3)}%`;
const boxStyle = ({ x1, y1, x2, y2 }) =>
  `left:${pct(x1, SCENE.w)};top:${pct(y1, SCENE.h)};width:${pct(x2 - x1, SCENE.w)};height:${pct(y2 - y1, SCENE.h)}`;

/* Tâm màn hình (dùng làm điểm phóng camera khi mở form đăng nhập). */
export const MONITOR_ORIGIN = `${pct((SCENE.monitor.x1 + SCENE.monitor.x2) / 2, SCENE.w)} ${pct((SCENE.monitor.y1 + SCENE.monitor.y2) / 2, SCENE.h)}`;

const BOOK_LABELS = { dsa: 'Giải thuật', cpp: 'C++', oop: 'Hướng đối tượng', python: 'Python' };

/* Kệ sách dựng đứng (HTML/CSS) đặt lên mặt bàn, bên trái màn hình.
 * Vị trí & kích thước tính theo % ảnh nền, cùng hệ với mọi vật thể khác. */
const SHELF_BOX = { left: 12.5, bottom: 10.5, width: 13.5, height: 20 };
const SPINES = [
  { id: 'dsa', label: 'Giải thuật', color: '#50222a', h: 87, w: 14 },
  { id: 'cpp', label: 'C / C++', color: '#1c3146', h: 80, w: 12 },
  { id: 'oop', label: 'Lập trình HĐT', color: '#232c42', h: 84, w: 13 },
  { id: 'python', label: 'Python', color: '#55203c', h: 77, w: 12 },
];

export function sceneObjectsMarkup() {
  const spines = SPINES.map(
    (s) => `<button type="button" class="spine" data-book="${s.id}"
        style="--c:${s.color};--h:${s.h}%;--w:${s.w}cqw" aria-label="Mở sách ${esc(s.label)}">
        <span class="spine-label">${esc(s.label)}</span></button>`,
  ).join('');
  const shelfStyle = `left:${SHELF_BOX.left}%;bottom:${SHELF_BOX.bottom}%;width:${SHELF_BOX.width}%;height:${SHELF_BOX.height}%`;
  return `
    <button type="button" class="scene-hot scene-hot-window" data-scene="daynight" style="left:0;top:0;width:16.5%;height:72%"
      aria-label="Đổi thời gian Ngày / Đêm"><span class="scene-tip">Cửa sổ · Đổi Ngày / Đêm</span></button>
    <div class="scene-monitor" style="${boxStyle(SCENE.monitor)}" aria-hidden="true">
      <div class="ide">
        <div class="ide-bar"><span></span><span></span><span></span><em>main.c — MiniJudge</em></div>
        <pre class="ide-code"><code></code><i class="ide-caret"></i></pre>
        <pre class="ide-term"></pre>
      </div>
    </div>
    <button type="button" class="scene-hot scene-hot-monitor" data-scene="monitor" style="${boxStyle(SCENE.monitor)}"
      aria-label="Ngồi vào bàn: đăng nhập"><span class="scene-tip">Ngồi vào bàn · Đăng nhập</span></button>
    <div class="deskshelf" style="${shelfStyle}">
      <div class="deskshelf-box" aria-hidden="true">
        <div class="shelf-side shelf-side-l"></div>
        <div class="shelf-side shelf-side-r"></div>
        <div class="shelf-back"></div>
        <div class="shelf-top"></div>
      </div>
      <div class="deskshelf-row">${spines}</div>
      <div class="deskshelf-plank" aria-hidden="true"></div>
    </div>
    <div class="scene-swipe-hint" aria-hidden="true">← Vuốt để nhìn quanh bàn →</div>
  `;
}

/* Lời giải mẫu gõ trên màn hình: [lớp tô màu, đoạn chữ] */
const CODE = [
  ['pp', '#include'], ['', ' '], ['str', '<stdio.h>'], ['', '\n\n'],
  ['kw', 'int'], ['', ' '], ['fn', 'main'], ['', '('], ['kw', 'void'], ['', ') {\n    '],
  ['kw', 'long long'], ['', ' a, b;\n    '],
  ['fn', 'scanf'], ['', '('], ['str', '"%lld %lld"'], ['', ', &a, &b);\n    '],
  ['fn', 'printf'], ['', '('], ['str', '"%lld\\n"'], ['', ', a + b);\n    '],
  ['kw', 'return'], ['', ' '], ['num', '0'], ['', ';\n}\n'],
];
const TERM = [
  ['cmd', '$ minijudge nop P01 main.c'],
  ['', 'Biên dịch ........ OK'],
  ['', 'Test  1-4  ✓ ✓ ✓ ✓'],
  ['', 'Test  5-8  ✓ ✓ ✓ ✓'],
  ['', 'Test 9-12  ✓ ✓ ✓ ✓'],
  ['ac', 'Kết quả: AC 12/12 · 0 ms'],
];

function codeHtml(chars) {
  let left = chars;
  let out = '';
  for (const [cls, text] of CODE) {
    if (left <= 0) break;
    const part = text.slice(0, left);
    left -= part.length;
    out += cls ? `<span class="tk-${cls}">${esc(part)}</span>` : esc(part);
  }
  return out;
}
const CODE_TEXT = CODE.map(([, t]) => t).join('');
const CODE_LEN = CODE_TEXT.length;

function termHtml(lines) {
  return TERM.slice(0, lines)
    .map(([cls, text]) => (cls ? `<span class="tm-${cls}">${esc(text)}</span>` : esc(text)))
    .join('\n');
}

/* Gắn hành vi cho khung cảnh. Trả về hàm dọn dẹp. */
export function mountScene(root, { onStart }) {
  const codeEl = root.querySelector('.ide-code code');
  const termEl = root.querySelector('.ide-term');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = 0;
  let stopped = false;

  const later = (fn, ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => (document.hidden ? later(fn, 500) : fn()), ms);
  };

  function play(chars = 0, lines = 0) {
    if (stopped || !codeEl) return;
    if (chars < CODE_LEN) {
      codeEl.innerHTML = codeHtml(chars + 1);
      termEl.innerHTML = '';
      return later(() => play(chars + 1, 0), CODE_TEXT[chars] === '\n' ? 140 : 28 + Math.random() * 45);
    }
    if (lines < TERM.length) {
      termEl.innerHTML = termHtml(lines + 1);
      return later(() => play(chars, lines + 1), lines === 0 ? 700 : 380);
    }
    later(() => play(0, 0), 5200);
  }

  if (reduced) {
    codeEl.innerHTML = codeHtml(CODE_LEN);
    termEl.innerHTML = termHtml(TERM.length);
  } else {
    play();
  }

  const art = root.classList?.contains('scene') ? root : (root.querySelector('.scene') || root);
  /* Khôi phục lựa chọn ngày/đêm đã lưu. */
  try {
    if (localStorage.getItem('mj-login-time') === 'day') art?.classList.add('day');
  } catch {}

  const onClick = (e) => {
    const book = e.target.closest('[data-book]');
    if (book) {
      e.preventDefault();
      e.stopPropagation();
      openBook(book.dataset.book, { onAction: onStart, returnFocus: book });
      return;
    }
    if (e.target.closest('[data-scene="daynight"]')) {
      e.stopPropagation();
      const day = art?.classList.toggle('day');
      try {
        localStorage.setItem('mj-login-time', day ? 'day' : 'night');
      } catch {}
      return;
    }
    if (e.target.closest('[data-scene="blind"]')) {
      e.stopPropagation();
      art?.classList.toggle('blind-closed');
      return;
    }
    if (e.target.closest('[data-scene="monitor"]')) {
      e.preventDefault();
      e.stopPropagation();
      onStart();
    }
  };
  root.addEventListener('click', onClick);

  /* Màn dọc: khung cảnh rộng hơn màn hình, vuốt ngang để nhìn quanh. Mở ra thì đứng giữa màn hình cong. */
  const viewport = root.parentElement;
  const portrait = matchMedia('(max-aspect-ratio: 10/11)');
  let autoScrolling = false;
  const centerOnMonitor = () => {
    if (!portrait.matches || !viewport) return;
    const cx = ((SCENE.monitor.x1 + SCENE.monitor.x2) / 2 / SCENE.w) * root.offsetWidth;
    autoScrolling = true;
    viewport.scrollLeft = cx - viewport.clientWidth / 2;
    requestAnimationFrame(() => (autoScrolling = false));
  };
  const onScroll = () => {
    if (!autoScrolling) viewport.classList.add('has-swiped');
  };
  centerOnMonitor();
  requestAnimationFrame(centerOnMonitor);
  portrait.addEventListener('change', centerOnMonitor);
  const onResize = () => viewport?.classList.contains('has-swiped') || centerOnMonitor();
  window.addEventListener('resize', onResize);
  viewport?.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    stopped = true;
    clearTimeout(timer);
    root.removeEventListener('click', onClick);
    portrait.removeEventListener('change', centerOnMonitor);
    window.removeEventListener('resize', onResize);
    viewport?.removeEventListener('scroll', onScroll);
  };
}
