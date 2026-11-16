/* Khung cảnh "góc làm việc" trên trang login.
 * Mọi tọa độ đo theo pixel của ảnh nền (SCENE.w × SCENE.h) rồi đổi ra % nên luôn khớp vật thể
 * ở mọi tỉ lệ màn hình / mức zoom. Thay ảnh mới: chỉ cần đo lại các số dưới đây. */
import { esc } from '../ui.js?v=31';
import { openBook } from './book-reader.js?v=2';

export const SCENE = {
  w: 1376,
  h: 768,
  monitor: { x1: 403, y1: 222, x2: 970, y2: 487 },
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

export function sceneObjectsMarkup() {
  const shelf = SCENE.shelf.map((p) => `<polygon points="${p}" />`).join('');
  const books = SCENE.books
    .map(
      (b) =>
        `<polygon class="hot-book" data-book="${b.id}" points="${b.points}" tabindex="0" role="button"
          aria-label="Mở sách ${esc(BOOK_LABELS[b.id] || b.id)}"><title>${esc(BOOK_LABELS[b.id] || b.id)}</title></polygon>`,
    )
    .join('');
  return `
    <div class="scene-monitor" style="${boxStyle(SCENE.monitor)}" aria-hidden="true">
      <div class="ide">
        <div class="ide-bar"><span></span><span></span><span></span><em>main.c — MiniJudge</em></div>
        <pre class="ide-code"><code></code><i class="ide-caret"></i></pre>
        <pre class="ide-term"></pre>
      </div>
    </div>
    <button type="button" class="scene-hot scene-hot-monitor" data-scene="monitor" style="${boxStyle(SCENE.monitor)}"
      aria-label="Ngồi vào bàn: đăng nhập"><span class="scene-tip">Ngồi vào bàn · Đăng nhập</span></button>
    <svg class="scene-hotspots" viewBox="0 0 ${SCENE.w} ${SCENE.h}" preserveAspectRatio="none">
      <g class="scene-shelf" aria-hidden="true">${shelf}</g>
      ${books}
    </svg>
    <div class="scene-tip-float" hidden></div>
    <div class="scene-swipe-hint" aria-hidden="true">← Vuốt để nhìn quanh bàn →</div>
  `;
}

const polyCentroidTop = (points) => {
  const pts = points.split(' ').map((p) => p.split(',').map(Number));
  const cx = pts.reduce((s, [x]) => s + x, 0) / pts.length;
  const top = Math.min(...pts.map(([, y]) => y));
  return { cx, top };
};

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

  const onClick = (e) => {
    const book = e.target.closest('[data-book]');
    if (book) {
      e.preventDefault();
      e.stopPropagation();
      openBook(book.dataset.book, { onAction: onStart, returnFocus: book });
      return;
    }
    if (e.target.closest('[data-scene="monitor"]')) {
      e.preventDefault();
      e.stopPropagation();
      onStart();
    }
  };
  root.addEventListener('click', onClick);

  /* Đa giác SVG không tự coi Enter/Space là click, nên xử lý tay. */
  const onKey = (e) => {
    const book = e.target.closest('[data-book]');
    if (book && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openBook(book.dataset.book, { onAction: onStart, returnFocus: book });
    }
  };
  root.addEventListener('keydown', onKey);

  /* Nhãn tên sách nổi lên theo đúng đỉnh đa giác (vì đa giác SVG không gắn tooltip HTML được). */
  const tip = root.querySelector('.scene-tip-float');
  const showTip = (e) => {
    const poly = e.target.closest('.hot-book');
    if (!poly || !tip) return;
    const { cx, top } = polyCentroidTop(poly.getAttribute('points'));
    tip.textContent = BOOK_LABELS[poly.dataset.book] || poly.dataset.book;
    tip.style.left = `${(cx / SCENE.w) * 100}%`;
    tip.style.top = `${(top / SCENE.h) * 100}%`;
    tip.hidden = false;
  };
  const hideTip = () => tip && (tip.hidden = true);
  root.addEventListener('pointerover', showTip);
  root.addEventListener('pointerout', hideTip);
  root.addEventListener('focusin', showTip);
  root.addEventListener('focusout', hideTip);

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
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('pointerover', showTip);
    root.removeEventListener('pointerout', hideTip);
    root.removeEventListener('focusin', showTip);
    root.removeEventListener('focusout', hideTip);
    portrait.removeEventListener('change', centerOnMonitor);
    window.removeEventListener('resize', onResize);
    viewport?.removeEventListener('scroll', onScroll);
  };
}
