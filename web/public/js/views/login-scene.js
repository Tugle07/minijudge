/* Khung cảnh "góc làm việc" trên trang login.
 * Mọi tọa độ đo theo pixel của ảnh nền (SCENE.w × SCENE.h) rồi đổi ra % nên luôn khớp vật thể
 * ở mọi tỉ lệ màn hình / mức zoom. Thay ảnh mới: chỉ cần đo lại các số dưới đây. */
import { esc } from '../ui.js?v=31';
import { openBook } from './book-reader.js?v=2';

export const SCENE = {
  w: 1376,
  h: 768,
  monitor: { x1: 403, y1: 222, x2: 970, y2: 487 },
  /* Chồng sách từ trên xuống; id khớp với web/public/content/books.json */
  books: [
    { id: 'dsa', x1: 76, y1: 498, x2: 338, y2: 550 },
    { id: 'cpp', x1: 74, y1: 550, x2: 338, y2: 574 },
    { id: 'oop', x1: 74, y1: 574, x2: 336, y2: 602 },
    { id: 'python', x1: 74, y1: 602, x2: 336, y2: 629 },
  ],
};

const pct = (v, total) => `${((v / total) * 100).toFixed(3)}%`;
const boxStyle = ({ x1, y1, x2, y2 }) =>
  `left:${pct(x1, SCENE.w)};top:${pct(y1, SCENE.h)};width:${pct(x2 - x1, SCENE.w)};height:${pct(y2 - y1, SCENE.h)}`;

/* Tâm màn hình (dùng làm điểm phóng camera khi mở form đăng nhập). */
export const MONITOR_ORIGIN = `${pct((SCENE.monitor.x1 + SCENE.monitor.x2) / 2, SCENE.w)} ${pct((SCENE.monitor.y1 + SCENE.monitor.y2) / 2, SCENE.h)}`;

const BOOK_LABELS = { dsa: 'Giải thuật', cpp: 'C++', oop: 'Hướng đối tượng', python: 'Python' };

export function sceneObjectsMarkup() {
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
    ${SCENE.books
      .map(
        (b) => `<button type="button" class="scene-hot scene-hot-book" data-book="${b.id}" style="${boxStyle(b)}"
          aria-label="Mở sách ${esc(BOOK_LABELS[b.id] || b.id)}"><span class="scene-tip">${esc(BOOK_LABELS[b.id] || b.id)}</span></button>`,
      )
      .join('')}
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
