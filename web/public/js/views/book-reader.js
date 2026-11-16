/* Mở một cuốn sách trên bàn thành flip book (thư viện StPageFlip, nạp khi cần).
 * Nội dung sách: web/public/content/books.json */
import { esc } from '../ui.js?v=31';

const PAGE_FLIP_SRC = 'vendor/page-flip.browser.js?v=1';
let booksPromise = null;
let libPromise = null;
let current = null;

function loadBooks() {
  booksPromise ??= fetch('content/books.json?v=1')
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  return booksPromise;
}

function loadLib() {
  if (window.St?.PageFlip) return Promise.resolve();
  libPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PAGE_FLIP_SRC;
    s.onload = resolve;
    s.onerror = () => {
      libPromise = null;
      reject(new Error('Không tải được trình đọc sách'));
    };
    document.head.append(s);
  });
  return libPromise;
}

/* Markdown tối giản: đoạn văn, gạch đầu dòng "- ", **đậm**, `code`. */
function miniMarkdown(text = '') {
  const inline = (s) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  return String(text)
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((l) => /^\s*-\s+/.test(l))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*-\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p>${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');
}

function pagesHtml(book) {
  const color = /^#[0-9a-f]{3,8}$/i.test(book.color || '') ? book.color : '#1e3a8a';
  const pages = Array.isArray(book.pages) && book.pages.length ? book.pages : [{ title: 'Đang soạn', body: 'Nội dung cuốn sách này đang được chuẩn bị.' }];
  const inner = pages.map(
    (p, i) => `
      <div class="book-page">
        <div class="book-page-in">
          ${p.title ? `<h3>${esc(p.title)}</h3>` : ''}
          <div class="book-body">${miniMarkdown(p.body)}</div>
          <span class="book-num">${i + 1}</span>
        </div>
      </div>`,
  );
  /* StPageFlip cần số trang chẵn khi có bìa: chèn trang trắng nếu lẻ. */
  if (inner.length % 2 === 1) inner.push('<div class="book-page"><div class="book-page-in book-blank"></div></div>');
  return `
    <div class="book-page book-cover" data-density="hard">
      <div class="book-cover-in" style="--book:${color}">
        <span class="book-kicker">MiniJudge · Khóa học</span>
        <h2>${esc(book.title || book.spine || '')}</h2>
        ${book.subtitle ? `<p>${esc(book.subtitle)}</p>` : ''}
        <span class="book-hint">Lật trang để đọc →</span>
      </div>
    </div>
    ${inner.join('')}
    <div class="book-page book-cover book-back" data-density="hard">
      <div class="book-cover-in" style="--book:${color}">
        <h2>${esc(book.spine || book.title || '')}</h2>
        <button type="button" class="btn-start" data-book-action>${esc(book.actionLabel || 'Đăng nhập để học')}</button>
      </div>
    </div>`;
}

export function closeBook() {
  if (!current) return;
  const { overlay, flip, onKey, returnFocus } = current;
  current = null;
  document.removeEventListener('keydown', onKey, true);
  overlay.classList.remove('open');
  setTimeout(() => {
    try {
      flip?.destroy();
    } catch {}
    overlay.remove();
  }, 280);
  returnFocus?.focus?.({ preventScroll: true });
}

export async function openBook(id, { onAction, returnFocus } = {}) {
  if (current) closeBook();
  const overlay = document.createElement('div');
  overlay.className = 'book-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <button type="button" class="book-close" aria-label="Đóng sách">✕</button>
    <div class="book-stage"><div class="book-loading">Đang mở sách…</div></div>`;
  document.body.append(overlay);
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeBook();
    } else if (current?.flip && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.key === 'ArrowRight' ? current.flip.flipNext() : current.flip.flipPrev();
    }
  };
  current = { overlay, flip: null, onKey, returnFocus };
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => overlay.classList.add('open'));

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('.book-close')) closeBook();
    else if (e.target.closest('[data-book-action]')) {
      closeBook();
      onAction?.();
    }
  });

  const stage = overlay.querySelector('.book-stage');
  try {
    const [books] = await Promise.all([loadBooks(), loadLib()]);
    const book = books.find((b) => b.id === id) || { id, spine: id, pages: [] };
    if (!current || current.overlay !== overlay) return;
    stage.innerHTML = `<div class="book-flip">${pagesHtml(book)}</div>`;
    overlay.setAttribute('aria-label', `Sách: ${book.title || book.spine || id}`);
    const el = stage.querySelector('.book-flip');
    const flip = new window.St.PageFlip(el, {
      width: 420,
      height: 560,
      size: 'stretch',
      minWidth: 240,
      maxWidth: 520,
      minHeight: 320,
      maxHeight: 700,
      showCover: true,
      maxShadowOpacity: 0.45,
      mobileScrollSupport: false,
      useMouseEvents: true,
    });
    flip.loadFromHTML(el.querySelectorAll('.book-page'));
    current.flip = flip;
    overlay.querySelector('.book-close').focus({ preventScroll: true });
  } catch (err) {
    stage.innerHTML = `<div class="book-loading">${esc(err.message || 'Không mở được sách')}</div>`;
  }
}
