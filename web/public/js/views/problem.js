import { api } from '../api.js?v=548eb69b';
import { readDraft as draftGet, saveDraft as draftSet } from '../drafts.js?v=9506c3cf';
import { mountEditor } from '../editor.js?v=ebb38752';

import { badge, diffMeter, esc, fmtWhen, langBadge, renderMarkdown, statLine, toast, verdictLabel, verdictVar } from '../ui.js?v=50ff88ed';
import { highlightCode } from '../highlight.js?v=51a2d81b';
import { compileErrorsHtml, resultHtml, runResultHtml } from './problem-result.js?v=df3d6695';

export function assistToggleMeta(lang) {
  if (lang === 'py' || lang === 'pypy3') {
    return {
      title: 'Gợi ý từ trong mã nguồn Python khi gõ',
      label: 'Gợi ý từ Python',
    };
  }
  if (lang === 'js') {
    return {
      title: 'Gợi ý từ trong mã nguồn JavaScript khi gõ',
      label: 'Gợi ý từ JS',
    };
  }
  if (lang === 'cpp' || lang === 'cpp14' || lang === 'cpp20') {
    return {
      title: 'Gợi ý từ khóa và hàm C/C++ khi gõ',
      label: 'Gợi ý code C++',
    };
  }
  return {
    title: 'Gợi ý từ khóa và hàm C khi gõ',
    label: 'Gợi ý code',
  };
}

const TEMPLATES = {
  c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
  cpp14: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(NULL);\n    \n    return 0;\n}\n',
  cpp: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(NULL);\n    \n    return 0;\n}\n',
  cpp20: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(nullptr);\n    \n    return 0;\n}\n',
  py: '# Đọc dữ liệu từ sys.stdin và in ra màn hình\nimport sys\n\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n',
  pypy3: '# Đọc dữ liệu từ sys.stdin và in ra màn hình\nimport sys\n\ndef main():\n    pass\n\nif __name__ == "__main__":\n    main()\n',
  js: "const fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n\n",
};
const LANG_CHIPS = {
  c: 'C11 · gcc -O2',
  cpp14: 'C++14 · g++ -O2',
  cpp: 'C++17 · g++ -O2',
  cpp20: 'C++20 · g++ -O2',
  py: 'Python 3.11',
  pypy3: 'PyPy 3',
  js: 'Node.js',
};
const FILE_ACCEPTS = {
  c: '.c,text/x-c,text/plain',
  cpp14: '.cpp,.cc,.cxx,.h,.hpp,text/x-c++src,text/plain',
  cpp: '.cpp,.cc,.cxx,.h,.hpp,text/x-c++src,text/plain',
  cpp20: '.cpp,.cc,.cxx,.h,.hpp,text/x-c++src,text/plain',
  py: '.py,text/x-python,text/plain',
  pypy3: '.py,text/x-python,text/plain',
  js: '.js,.mjs,text/javascript,text/plain',
};
const FILE_EXTS = {
  c: 'c',
  cpp14: 'cpp',
  cpp: 'cpp',
  cpp20: 'cpp',
  py: 'py',
  pypy3: 'py',
  js: 'js',
};
const LANG_LABELS = {
  c: 'C (C11)',
  cpp14: 'C++ (C++14)',
  cpp: 'C++ (C++17)',
  cpp20: 'C++ (C++20)',
  py: 'Python (Python 3)',
  pypy3: 'Python (PyPy 3)',
  js: 'JavaScript (Node.js)',
};
// Nhãn ngắn cho ô chọn ngôn ngữ trên thanh công cụ (đỡ tốn diện tích).
const LANG_SHORT = {
  c: 'C11',
  cpp14: 'C++14',
  cpp: 'C++17',
  cpp20: 'C++20',
  py: 'Python 3',
  pypy3: 'PyPy 3',
  js: 'Node.js',
};
const SPINNER_SM = '<span class="spin-sm" aria-hidden="true"></span>';
const POLL_MS = 160;
const readDraft = (id, lang = 'c') => draftGet(`code-${id}-${lang}`) ?? (lang === 'c' ? draftGet(`code-${id}`) : null);
const saveDraft = (id, lang, code) => {
  draftSet(`code-${id}-${lang}`, code);
  if (lang === 'c') draftSet(`code-${id}`, code);
};
const getLastLang = (id) => {
  try { return localStorage.getItem(`mj-prob-lang-${id}`) || localStorage.getItem('mj-last-lang'); } catch { return null; }
};
const setLastLang = (id, lang) => {
  try {
    localStorage.setItem(`mj-prob-lang-${id}`, lang);
    localStorage.setItem('mj-last-lang', lang);
  } catch {}
};

const MY_LABEL = { ac: ['Bạn đã AC bài này', 'var(--ac)'], tried: ['Bạn đã nộp, chưa AC', 'var(--wa)'] };

/* Dải A, B, C… trên đầu trang bài tập — thanh điều hướng nhanh như trong phòng thi.
 * Màu viền: xanh nếu đã AC, cam nếu đã thử chưa AC. Phím tắt Alt + A/B/C… nhảy sang bài tương ứng. */
function letter(i) {
  // A..Z rồi AA, AB, AC… (kiểu cột Excel) cho khối/đề thi quá 26 bài, vẫn giữ chất ICPC.
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
function setNavHtml(p, set) {
  if (!set) return { top: '', strip: '' };
  const list = set.problems;
  const i = list.findIndex((x) => x.id === p.id);
  const prev = list[i - 1];
  const next = list[i + 1];
  const sParam = set.set?.id ? `?set=${encodeURIComponent(set.set.id)}` : '';
  const go = (x, label) => (x ? `<button class="nav-btn" data-go="#/problem/${encodeURIComponent(x.id)}${sParam}" title="${esc(x.id)} — ${esc(x.title)}">${label}</button>` : `<button class="nav-btn" disabled>${label}</button>`);
  const cls = (x) => (x.my === 'ac' ? 'full' : x.my === 'tried' ? 'part' : 'todo');
  return {
    top: i < 0 ? '' : `<div class="prob-nav">${go(prev, '‹ Bài trước')}<span class="mono muted">${i + 1}/${list.length}</span>${go(next, 'Bài sau ›')}</div>`,
    strip: `
      <nav class="exam-rail set-rail" aria-label="Danh sách bài trong khối">
        <span class="rail-count"><b>${list.length} bài</b><small>Đã AC ${set.set.ac}/${set.set.count}</small></span>
        ${list
          .map((x, j) => `<button class="exam-tab ${cls(x)} ${x.id === p.id ? 'on' : ''}" data-go="#/problem/${encodeURIComponent(x.id)}${sParam}" title="${esc(x.id)}. ${esc(x.title)} · Alt + ${letter(j)}" aria-label="Bài ${letter(j)}: ${esc(x.title)}">${letter(j)}</button>`)
          .join('')}
      </nav>`,
  };
}

function statementHtml(p, set) {
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const nav = setNavHtml(p, set);
  const me = set?.problems.find((x) => x.id === p.id);
  const mine = MY_LABEL[p.my];
  const samples = p.samples
    .map(
      (s, i) => `
      <div class="sample">
        <div><div class="sample-head">INPUT #${i + 1}<button data-copy="${i}:input">Sao chép</button></div><pre>${esc(s.input)}</pre></div>
        <div><div class="sample-head">OUTPUT #${i + 1}<button data-copy="${i}:output">Sao chép</button></div><pre>${esc(s.output)}</pre></div>
      </div>`,
    )
    .join('');
  return `
    <div class="prob-top">
      <nav class="crumbs" aria-label="breadcrumb">
        ${
          p.set
            ? `<button class="link-btn" data-go="#/home">Khóa học</button><span>›</span><button class="link-btn" data-go="#/set/${encodeURIComponent(p.set.id)}">${esc(p.set.short)}</button>`
            : `<button class="link-btn" data-go="#/problems">Bài tập</button>`
        }
        <span>›</span><span class="current">${esc(p.id)}</span>
      </nav>
      ${nav.top}
    </div>
    <div class="prob-head">
      <h1 class="prob-title">${esc(p.title)} <span class="prob-id mono">${esc(p.id)}</span></h1>
      ${mine ? `<span class="pill" style="color:${mine[1]}">${mine[0]}</span>` : ''}
    </div>
    <dl class="prob-facts">
      ${fact('Thời gian', `<span class="num">${p.timeMs} ms</span>`)}${fact('Bộ nhớ', `<span class="num">${p.memoryMb} MB</span>`)}${fact('Số test', `<span class="num">${p.tests}</span>`)}
      ${fact('Độ khó', diffMeter(p.difficulty))}
    </dl>
    <article class="statement">${renderMarkdown(p.statement)}</article>
    ${samples ? `<div class="samples"><h3 class="section-title">Ví dụ</h3>${samples}</div>` : ''}
    ${p.hint ? `<div class="hint"><button data-hint aria-expanded="false"><span>Gợi ý</span><span>Xem gợi ý</span></button><div class="hint-body" hidden>${renderMarkdown(p.hint)}</div></div>` : ''}`;
}

export async function render(ctx) {
  const setId = ctx.query?.get('set') || '';
  let p;
  try {
    p = await api(`/api/problems/${encodeURIComponent(ctx.arg || '')}${setId ? `?set=${encodeURIComponent(setId)}` : ''}`);
  } catch (err) {
    const isRestricted = err.status === 403 || err.data?.code === 'restricted';
    const msg = isRestricted
      ? 'Bài tập này được đặt ở chế độ riêng tư, chỉ tài khoản được chỉ định mới có thể truy cập.'
      : (err.message || 'Không tìm thấy đề');
    ctx.view.innerHTML = `
      <main class="page" style="max-width:720px;padding-top:48px">
        <div class="empty-box" style="padding:40px 24px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px">
          <span style="font-size:42px">${isRestricted ? '🔒' : '🔍'}</span>
          <b style="font-size:16px">${esc(msg)}</b>
          <button class="btn" data-go="#/home" style="margin-top:8px">Về danh sách bài tập</button>
        </div>
      </main>`;
    return;
  }
  const activeSetId = setId || p.set?.id || '';
  const set = activeSetId ? await api(`/api/sets/${encodeURIComponent(activeSetId)}`).catch(() => null) : null;
  const allowedLangs = Array.isArray(p.allowedLangs) && p.allowedLangs.length ? p.allowedLangs : ['c'];
  const probLang = (() => {
    try { return localStorage.getItem(`mj-prob-lang-${p.id}`); } catch { return null; }
  })();
  let currentLang;
  if (probLang && allowedLangs.includes(probLang)) {
    currentLang = probLang;
  } else if (p.defaultLang && allowedLangs.includes(p.defaultLang)) {
    currentLang = p.defaultLang;
  } else {
    const lastGlobal = (() => {
      try { return localStorage.getItem('mj-last-lang'); } catch { return null; }
    })();
    currentLang = (lastGlobal && allowedLangs.includes(lastGlobal)) ? lastGlobal : (allowedLangs[0] || 'c');
  }

  const state = {
    lang: currentLang,
    allowedLangs,
    samples: p.samples.map(() => ({ status: 'idle' })),
    tab: ctx.extra === 'history' ? 'history' : 'submit',
    result: { phase: 'idle' },
    run: null,
    history: [],
    detail: null,
    timer: null,
    revealTimer: null,
    alive: true,
  };

  const assistMeta = assistToggleMeta(state.lang);
  const isPyInit = state.lang === 'py' || state.lang === 'pypy3' || state.lang === 'js';
  const nav = setNavHtml(p, set);
  ctx.view.innerHTML = `
    ${nav.strip}
    <div class="split exam-body" data-split>
      <section class="pane-left exam-left" aria-label="Đề bài"><div class="pane-left-inner">${statementHtml(p, set)}</div></section>
      <div class="exam-sep" data-sep role="separator" aria-orientation="vertical" aria-label="Kéo để chỉnh độ rộng" tabindex="0"></div>
      <section class="pane-right exam-right" aria-label="Soạn mã và nộp bài">
        <div class="mobile-head narrow-only">
          <button class="link-btn" data-close-editor style="color:var(--fg);height:36px">‹ Đề bài</button>
          <span class="mono muted" style="font-size:14px" data-file-label>${esc(p.id)}.${FILE_EXTS[state.lang] || 'c'}</span>
          <button class="btn-primary" data-submit style="height:36px;padding:0 14px;font-size:14px">Nộp bài</button>
        </div>
        <header class="toolbar">
          ${allowedLangs.length > 1
            ? `<select class="lang-select" data-lang aria-label="Ngôn ngữ lập trình" style="background:var(--bg3);color:var(--fg);border:1px solid var(--line);border-radius:var(--r-sm);font-weight:600;font-size:13px;padding:4px 8px;cursor:pointer;">
                ${allowedLangs.map((l) => `<option value="${l}" ${state.lang === l ? 'selected' : ''}>${LANG_SHORT[l] || l}${p.defaultLang === l ? ' ★' : ''}</option>`).join('')}
              </select>`
            : `<span class="lang-chip">${LANG_CHIPS[state.lang] || 'C11 · gcc -O2'}</span>`
          }
          <div class="zoom" role="group" aria-label="Cỡ chữ"><button data-zoom="-1" title="Chữ nhỏ hơn"><span class="tb-label">A</span>−</button><button data-zoom="1" title="Chữ lớn hơn"><span class="tb-label">A</span>+</button></div>
          <button class="file-btn icon-always" data-reset title="Xóa code, quay về khung mẫu"><svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg><span class="tb-label">Khung mẫu</span></button>
          <label class="file-btn icon-always" title="Tải file từ máy lên"><svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg><span class="tb-label" data-upload-text>Tải file .${FILE_EXTS[state.lang] || 'c'}</span><input type="file" accept="${FILE_ACCEPTS[state.lang] || '.c,text/x-c,text/plain'}" data-file /></label>
          <button type="button" class="file-btn icon-always" data-download-code title="Tải mã nguồn hiện tại về máy (.${FILE_EXTS[state.lang] || 'c'})"><svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span class="tb-label">Tải code về</span></button>
          <span class="faint wide-only" style="font-size:12.5px" data-saved></span>
          <div class="spacer"></div>
          <button class="btn-submit wide-only" data-submit title="Ctrl + Enter">Nộp bài</button>
        </header>
        <div class="editor" data-editor><div class="editor-loading">Đang tải trình soạn code…</div></div>
        <div class="editor-status">
          <span data-cursor>Dòng 1, cột 1</span>
          <label class="assist-toggle wide-only" data-assist-wrap title="${esc(assistMeta.title)}"><input type="checkbox" data-assist role="switch" /><span class="sw" aria-hidden="true"></span><span data-assist-label>${esc(assistMeta.label)}</span></label>
          <span class="diag-pills" data-diag-pills aria-label="Kết quả kiểm tra cú pháp"${isPyInit ? ' hidden' : ''}>
            <span class="diag-pill err" data-diag-err title="Số lỗi cú pháp"><span class="diag-i" aria-hidden="true">⊘</span><b data-diag-err-n>0</b></span>
            <span class="diag-pill warn" data-diag-warn title="Số cảnh báo"><span class="diag-i" aria-hidden="true">△</span><b data-diag-warn-n>0</b></span>
          </span>
        </div>
        <div class="editor-sep" data-editor-sep role="separator" aria-orientation="horizontal" aria-label="Kéo xuống để mở rộng khung code" tabindex="0"></div>
        <div class="exam-io">
          <div class="io-col">
            <div class="io-head">
              <b>inp.txt</b>
              <span class="io-tools" data-fill-tools>
                ${p.samples.map((_, i) => `<button class="chip" data-fill="${i}" title="Dùng ví dụ ${i + 1} làm input">Ex.${i + 1}</button>`).join('')}
                <button class="chip" data-clear-input title="Xoá input">Xoá</button>
              </span>
            </div>
            <textarea data-run-input spellcheck="false" placeholder="Nhập dữ liệu rồi bấm Chạy"></textarea>
          </div>
          <div class="io-col">
            <div class="io-head">
              <b>out.txt</b>
              <button class="btn-dark io-run" data-run-go title="Ctrl + '">Chạy</button>
            </div>
            <div class="io-output" data-run-result></div>
          </div>
        </div>
      </section>
    </div>
    <dialog class="pf-dialog judge-modal" data-judge-modal>
      <div class="judge-modal-head">
        <div class="judge-modal-tabs" role="tablist">
          <button type="button" class="on" role="tab" data-rtab="submit">Kết quả chấm</button>
          <button type="button" role="tab" data-rtab="history">Lịch sử nộp (<span data-hcount>0</span>)</button>
        </div>
        <button type="button" class="judge-modal-close" data-close-judge-modal aria-label="Đóng">✕</button>
      </div>
      <div class="judge-modal-body">
        <div data-tab-content="submit">
          <div class="result judge-modal-result" data-result></div>
        </div>
        <div data-panel="history" class="history judge-modal-history" hidden></div>
      </div>
    </dialog>
    <div class="mobile-bar narrow-only"><span data-mobile-verdict></span><button class="btn-primary" data-open-editor>Viết code</button></div>`;

  const $ = (sel) => ctx.view.querySelector(sel);
  let savedTimer = null;
  let examTimerInterval = null;
  const editor = await mountEditor($('[data-editor]'), {
    value: readDraft(p.id, state.lang) ?? TEMPLATES[state.lang] ?? TEMPLATES.c,
    lang: state.lang,
    onChange: (code) => {
      saveDraft(p.id, state.lang, code);
      const el = $('[data-saved]');
      if (el) el.textContent = 'Đã lưu nháp';
      clearTimeout(savedTimer);
      savedTimer = setTimeout(() => {
        if (el) el.textContent = '';
      }, 1500);
    },
    onSubmit: () => submit(),
    onRun: () => runCustom(),
    onCursor: ({ line, col, lines }) => {
      const cur = $('[data-cursor]');
      if (cur) cur.textContent = `Dòng ${line}, cột ${col} · ${lines} dòng`;
    },
    onCheck: async (source) => {
      try {
        return (await api('/api/check', { method: 'POST', body: { source, lang: state.lang } })).log;
      } catch {
        return null;
      }
    },
    onLint: (s) => {
      const err = $('[data-diag-err]');
      const warn = $('[data-diag-warn]');
      if (!err || !warn) return;
      const en = Number(s.errors) || 0;
      const wn = Number(s.warnings) || 0;
      err.querySelector('[data-diag-err-n]').textContent = en;
      warn.querySelector('[data-diag-warn-n]').textContent = wn;
      err.classList.toggle('on', en > 0);
      warn.classList.toggle('on', wn > 0);
    },
  });

  (async () => {
    try {
      const sParam = set?.set?.id ? '&setId=' + encodeURIComponent(set.set.id) : '';
      const timedStatus = await api('/api/my-problem-assignment-status?problemId=' + encodeURIComponent(p.id) + sParam);
      if (!state.alive) return;
      if (timedStatus && timedStatus.isTimed) {
        let rem = timedStatus.remainingSeconds;
        const banner = document.createElement('div');
        banner.className = 'timed-exam-banner exam-assignment-banner';
        banner.style.cssText = 'background:#fef2f2;border:1.5px solid #ef4444;border-radius:10px;padding:10px 16px;margin:10px 0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;color:#991b1b;font-size:14px;';
        banner.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:18px">⏱️</span>
            <div>
              <b>BÀI THI / KIỂM TRA TÍNH GIỜ:</b> ${esc(timedStatus.assignmentTitle)} (${esc(timedStatus.className || '')})
              ${timedStatus.hideSolutions ? ' · <span style="font-size:12px;color:#dc2626;font-weight:600">🔒 Khóa test case & bài giải</span>' : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;font-family:var(--font-mono);font-size:15px;font-weight:700">
            <span>Thời gian còn lại:</span>
            <span data-clock style="padding:3px 10px;background:#ef4444;color:#fff;border-radius:6px;font-size:16px">--:--</span>
          </div>
        `;
        ctx.view.prepend(banner);

        const clockEl = banner.querySelector('[data-clock]');
        let ended = false;
        const updateClock = () => {
          if (!state.alive) {
            if (examTimerInterval) {
              clearInterval(examTimerInterval);
              examTimerInterval = null;
            }
            return;
          }
          if (rem <= 0) {
            ended = true;
            if (clockEl) {
              clockEl.textContent = 'HẾT GIỜ';
              clockEl.style.background = '#7f1d1d';
            }
            const subBtn = $('[data-submit]');
            if (subBtn) {
              subBtn.disabled = true;
              subBtn.textContent = 'Đã hết giờ nộp bài';
              subBtn.style.opacity = '0.5';
            }
            if (examTimerInterval) {
              clearInterval(examTimerInterval);
              examTimerInterval = null;
            }
            return;
          }
          const m = Math.floor(rem / 60);
          const sec = rem % 60;
          if (clockEl) clockEl.textContent = `${m}:${sec < 10 ? '0' : ''}${sec}`;
          rem--;
        };
        updateClock();
        if (state.alive && !ended) {
          examTimerInterval = setInterval(updateClock, 1000);
        }
      }
    } catch {}
  })();

  function syncLangUi(newLang) {
    const ext = FILE_EXTS[newLang] || 'c';
    const fileLabel = $('[data-file-label]');
    if (fileLabel) fileLabel.textContent = `${p.id}.${ext}`;
    const uploadText = $('[data-upload-text]');
    if (uploadText) uploadText.textContent = `Tải file .${ext}`;
    const fileInput = $('[data-file]');
    if (fileInput) fileInput.accept = FILE_ACCEPTS[newLang] || '.c,text/x-c,text/plain';
    const dlBtn = $('[data-download-code]');
    if (dlBtn) dlBtn.title = `Tải mã nguồn hiện tại về máy (.${ext})`;

    const meta = assistToggleMeta(newLang);
    const assistWrap = $('[data-assist-wrap]');
    if (assistWrap) assistWrap.title = meta.title;
    const assistLbl = $('[data-assist-label]');
    if (assistLbl) assistLbl.textContent = meta.label;

    const diagPills = $('[data-diag-pills]');
    if (diagPills) {
      const isPy = newLang === 'py' || newLang === 'pypy3' || newLang === 'js';
      diagPills.hidden = isPy;
      if (isPy) {
        const errEl = $('[data-diag-err]');
        const warnEl = $('[data-diag-warn]');
        if (errEl) {
          errEl.classList.remove('on');
          const en = errEl.querySelector('[data-diag-err-n]');
          if (en) en.textContent = '0';
        }
        if (warnEl) {
          warnEl.classList.remove('on');
          const wn = warnEl.querySelector('[data-diag-warn-n]');
          if (wn) wn.textContent = '0';
        }
      }
    }
    editor.setLang?.(newLang);
  }

  const langSel = $('[data-lang]');
  langSel?.addEventListener('change', (e) => {
    const newLang = e.target.value;
    if (newLang === state.lang) return;
    if (editor.value) saveDraft(p.id, state.lang, editor.value);
    state.lang = newLang;
    setLastLang(p.id, newLang);
    syncLangUi(newLang);
    editor.value = readDraft(p.id, state.lang) ?? TEMPLATES[state.lang] ?? TEMPLATES.c;
    editor.recheck?.();
  });

  const assistCheck = $('[data-assist]');
  if (assistCheck && editor.setAssist) {
    assistCheck.checked = editor.assist;
    assistCheck.addEventListener('change', (e) => {
      editor.setAssist(e.target.checked);
      toast(e.target.checked ? 'Đã bật gợi ý code' : 'Đã tắt gợi ý code');
    });
  }

  const runInput = $('[data-run-input]');
  if (runInput && !runInput.value) runInput.value = p.samples[0]?.input ?? '';
  const runOutput = $('[data-run-result]');
  if (runOutput) runOutput.innerHTML = runResultHtml();

  const tokens = (s) => String(s ?? '').trim().split(/\s+/).join(' ');
  function samplesHtml() {
    const running = state.samples.some((s) => s.status === 'running');
    const done = state.samples.filter((s) => s.status === 'pass' || s.status === 'fail' || s.status === 'error');
    const pass = state.samples.filter((s) => s.status === 'pass').length;
    const summary = state.samplesCE != null
      ? '<span class="bad-text">Code chưa biên dịch được — sửa các lỗi bên dưới</span>'
      : done.length === state.samples.length
      ? `<span class="${pass === done.length ? 'ok-text' : 'bad-text'}">${pass}/${done.length} test ví dụ đúng${pass === done.length ? ' — sẵn sàng nộp bài!' : ''}</span>`
      : '<span class="faint">Chạy code với các test ví dụ trong đề, không tính vào bài nộp.</span>';
    const card = (s, i) => {
      const icon = { idle: '○', running: SPINNER_SM, pass: '✓', fail: '✗', error: '!' }[s.status];
      const body = s.status === 'fail'
        ? `<div class="sample-cmp"><div><span>Đáp án</span><pre>${esc(p.samples[i].output)}</pre></div><div><span>Output của bạn</span><pre>${esc(s.output) || '<span class="faint">(không in gì)</span>'}</pre></div></div>`
        : s.status === 'error'
          ? `<div class="sample-err">${esc(s.message)}</div>`
          : '';
      return `<div class="sample-run ${s.status}"><div class="sample-run-head"><span class="sr-icon">${icon}</span><b>Ví dụ ${i + 1}</b><span class="faint mono">${s.time != null ? `${s.time} ms` : ''}</span></div>${body}</div>`;
    };
    return `
      <div class="samples-panel">
        <div class="run-actions"><button class="btn-run-all" data-run-samples ${running ? 'disabled' : ''}>Chạy ${state.samples.length} test ví dụ</button>${summary}</div>
        ${state.samplesCE != null ? compileErrorsHtml(state.samplesCE) : `<div class="sample-runs">${state.samples.map(card).join('')}</div>`}
      </div>`;
  }

  async function runSamples() {
    if (state.samples.some((s) => s.status === 'running')) return;
    if (!editor.value.trim()) return toast('Mã nguồn đang trống');
    state.tab = 'samples';
    state.samples = p.samples.map(() => ({ status: 'running' }));
    state.samplesCE = null;
    drawTabs();
    for (let i = 0; i < p.samples.length && state.alive; i++) {
      try {
        const input = p.samples[i].input;
        const r = await api('/api/run', { method: 'POST', body: { problemId: p.id, source: editor.value, input, lang: state.lang } });
        if (r.verdict === 'CE') {
          editor.showDiagnostics?.(r.compile_log);
          state.samples = state.samples.map(() => ({ status: 'error' }));
          state.samplesCE = r.compile_log || '';
          break;
        }
        state.samples[i] = r.verdict === 'OK'
          ? { status: tokens(r.output) === tokens(p.samples[i].output) ? 'pass' : 'fail', output: r.output, time: r.time_ms }
          : { status: 'error', message: `${verdictLabel(r.verdict)} (${r.verdict})`, time: r.time_ms };
      } catch (err) {
        state.samples[i] = { status: 'error', message: err.message };
      }
      if (state.alive && state.tab === 'samples') {
        const el = $('[data-samples]');
        if (el) el.innerHTML = samplesHtml();
      }
    }
    if (state.alive && state.tab === 'samples') {
      const el = $('[data-samples]');
      if (el) el.innerHTML = samplesHtml();
    }
  }

  async function runCustom() {
    if (state.run?.loading) return;
    if (!editor.value.trim()) return toast('Mã nguồn đang trống');
    state.run = { loading: true };
    const out = $('[data-run-result]');
    if (out) out.innerHTML = runResultHtml({ loading: true });
    ctx.view.querySelectorAll('[data-run-go]').forEach((b) => (b.disabled = true));
    try {
      state.run = await api('/api/run', { method: 'POST', body: { problemId: p.id, source: editor.value, input: runInput.value, lang: state.lang } });
      if (state.alive && state.run.compile_log) {
        editor.showDiagnostics?.(state.run.compile_log);
      }
    } catch (err) {
      state.run = { error: err.message };
    }
    ctx.view.querySelectorAll('[data-run-go]').forEach((b) => (b.disabled = false));
    if (state.alive && out) out.innerHTML = runResultHtml(state.run);
  }

  function drawTabs() {
    ctx.view.querySelectorAll('[data-rtab]').forEach((b) => b.classList.toggle('on', b.dataset.rtab === state.tab));
    const submitEl = $('[data-tab-content="submit"]');
    if (submitEl) submitEl.hidden = state.tab !== 'submit';
    const samplesEl = $('[data-tab-content="samples"]');
    if (samplesEl) {
      samplesEl.hidden = state.tab !== 'samples';
      if (state.tab === 'samples') {
        const sbox = $('[data-samples]');
        if (sbox) sbox.innerHTML = samplesHtml();
      }
    }
    const histEl = $('[data-panel="history"]');
    if (histEl) histEl.hidden = state.tab !== 'history';
  }

  function drawResult() {
    const rbox = $('[data-result]');
    if (rbox) rbox.innerHTML = resultHtml(state.result, p.tests);
    const judging = state.result.phase === 'judging';
    ctx.view.querySelectorAll('[data-submit]').forEach((b) => (b.disabled = judging));
    const v = state.result.sub?.verdict;
    const mv = $('[data-mobile-verdict]');
    if (mv) mv.innerHTML = state.result.phase === 'done' ? badge(v) : '';
  }

  function drawHistory() {
    const hc = $('[data-hcount]');
    if (hc) hc.textContent = state.history.length;
    const panel = $('[data-panel="history"]');
    if (!panel) return;
    if (state.detail) {
      const s = state.detail;
      panel.innerHTML = `
        <div class="sub-detail">
          <div class="sub-detail-head">
            <button class="link-btn" data-back-history>‹ Tất cả bài nộp</button>
            <span class="mono faint" style="font-size:13px">#${s.id} · ${langBadge(s.lang || 'c')} · ${fmtWhen(s.createdAt)}</span>
            <button class="btn" data-load-code style="height:30px;font-size:13px">Nạp code này vào trình soạn</button>
          </div>
          <div class="result" style="max-height:none">${resultHtml({ phase: s.verdict === 'PENDING' ? 'judging' : 'done', sub: s }, p.tests)}</div>
          <pre class="sub-code">${highlightCode(s.source, s.lang || 'c').html}</pre>
        </div>`;
      return;
    }
    panel.innerHTML = state.history.length
      ? state.history
          .map(
            (h) => `
          <div class="history-row clickable" data-sub="${h.id}" role="button" tabindex="0" title="Xem chi tiết và code">
            <span class="mono faint">#${h.id}</span>
            <span style="display:flex;flex-direction:column;gap:2px;min-width:0">
              <span class="vtext" style="--v:${verdictVar(h.verdict)};font-weight:500">${badge(h.verdict)}${langBadge(h.lang || 'c')}${esc(verdictLabel(h.verdict))}</span>
              <span class="faint" style="font-size:13px">${fmtWhen(h.created_at)}</span>
            </span>
            <span class="mono muted right" style="font-size:13px">${statLine(h)}</span>
          </div>`,
          )
          .join('')
      : '<p class="faint" style="font-size:14px;padding:8px">Bạn chưa nộp bài này.</p>';
  }

  async function loadHistory() {
    state.history = await api(`/api/submissions?problem=${encodeURIComponent(p.id)}`);
    if (state.alive) drawHistory();
  }

  function revealSubResult(sub) {
    clearTimeout(state.revealTimer);
    const fullTests = Array.isArray(sub?.tests) ? sub.tests : [];
    const curTests = Array.isArray(state.result?.sub?.tests) ? state.result.sub.tests : [];
    // Nếu bài có từ 2 test trở lên và judge hoàn tất nhanh hơn chu kỳ poll, phát hiệu ứng chạy từng test real-time
    if (sub.verdict !== 'CE' && sub.verdict !== 'IE' && fullTests.length > 1 && curTests.length < fullTests.length) {
      let shown = curTests.length;
      const stepMs = Math.max(55, Math.min(130, Math.round(650 / fullTests.length)));
      const tick = () => {
        if (!state.alive) return;
        shown += 1;
        if (shown < fullTests.length) {
          state.result = {
            phase: 'judging',
            sub: { ...sub, verdict: 'PENDING', tests: fullTests.slice(0, shown) },
          };
          drawResult();
          state.revealTimer = setTimeout(tick, stepMs);
        } else {
          state.result = { phase: 'done', sub };
          state.lastSubmit = sub;
          drawResult();
          editor.showDiagnostics?.(sub.compileLog);
          loadHistory();
        }
      };
      state.revealTimer = setTimeout(tick, stepMs);
      return;
    }
    state.result = { phase: 'done', sub };
    state.lastSubmit = sub;
    drawResult();
    editor.showDiagnostics?.(sub.compileLog);
    loadHistory();
  }

  async function poll(id) {
    try {
      const sub = await api(`/api/submissions/${id}`);
      if (!state.alive) return;
      if (sub.verdict === 'PENDING') {
        state.result = { phase: 'judging', sub };
        drawResult();
        state.timer = setTimeout(() => poll(id), POLL_MS);
        return;
      }
      revealSubResult(sub);
    } catch (err) {
      state.result = { phase: 'idle' };
      drawResult();
      toast(err.message);
    }
  }

  async function submit() {
    if (state.result.phase === 'judging') {
      openJudgeModal('submit');
      return;
    }
    if (!editor.value.trim()) return toast('Mã nguồn đang trống');
    Object.assign(state, { tab: 'submit', result: { phase: 'judging', sub: { verdict: 'PENDING', tests: [] } } });
    clearTimeout(state.revealTimer);
    drawTabs();
    drawResult();
    openJudgeModal('submit');
    try {
      const res = await api('/api/submissions', { method: 'POST', body: { problemId: p.id, source: editor.value, lang: state.lang } });
      state.result = { phase: 'judging', sub: { verdict: 'PENDING', queuePosition: res.queuePosition, queueTotal: res.queueTotal, tests: [] } };
      drawResult();
      poll(res.id);
    } catch (err) {
      state.result = { phase: 'idle' };
      drawResult();
      closeJudgeModal();
      toast(err.message);
    }
  }

  function openJudgeModal(tabName) {
    if (tabName) {
      state.tab = tabName;
      drawTabs();
    }
    const dlg = $('[data-judge-modal]');
    if (dlg && !dlg.open) {
      try { dlg.showModal(); } catch {}
    }
  }

  function closeJudgeModal() {
    const dlg = $('[data-judge-modal]');
    if (dlg && dlg.open) {
      try { dlg.close(); } catch {}
    }
  }

  const onClick = async (e) => {
    const t = e.target;
    const subRow = t.closest('[data-sub]');
    if (subRow) {
      state.detail = await api(`/api/submissions/${subRow.dataset.sub}`);
      return drawHistory();
    }
    if (t.closest('[data-close-judge-modal]')) return closeJudgeModal();
    if (t.matches('[data-judge-modal]')) return closeJudgeModal();
    if (t.closest('[data-back-history]')) return (state.detail = null), drawHistory();
    if (t.closest('[data-load-code]')) {
      const { id, source, lang: subLang } = state.detail;
      if (subLang && state.allowedLangs.includes(subLang) && subLang !== state.lang) {
        state.lang = subLang;
        setLastLang(p.id, subLang);
        const ls = $('[data-lang]');
        if (ls) ls.value = subLang;
        syncLangUi(subLang);
      }
      editor.value = source;
      Object.assign(state, { tab: 'submit', detail: null });
      drawTabs();
      drawHistory();
      closeJudgeModal();
      return toast(`Đã nạp code của bài nộp #${id}`);
    }
    const goto = t.closest('[data-goto-line]');
    if (goto) {
      closeJudgeModal();
      document.body.classList.add('editor-open');
      return editor.gotoLine(Number(goto.dataset.gotoLine));
    }
    const zoom = t.closest('[data-zoom]');
    if (zoom) return editor.zoom(Number(zoom.dataset.zoom));
    if (t.closest('[data-download-code]')) {
      const code = editor.value;
      if (!code || !code.trim()) return toast('Chưa có mã nguồn để tải');
      const ext = FILE_EXTS[state.lang] || 'c';
      const filename = `${p.id}_${ctx.user?.username || 'code'}.${ext}`;
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return toast(`Đã tải file ${filename} về máy`);
    }
    if (t.closest('[data-download-sub-code]')) {
      const sub = state.detail || state.lastSubmit;
      if (!sub?.source) return toast('Không tìm thấy mã nguồn bài nộp');
      const ext = FILE_EXTS[sub.lang || state.lang] || 'c';
      const filename = `${p.id}_sub${sub.id || 'last'}_${ctx.user?.username || 'code'}.${ext}`;
      const blob = new Blob([sub.source], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return toast(`Đã tải file ${filename} về máy`);
    }
    if (t.closest('[data-reset]')) {
      const curTpl = TEMPLATES[state.lang] ?? TEMPLATES.c;
      if (editor.value !== curTpl && !confirm('Xóa code hiện tại và quay về khung mẫu?')) return;
      editor.value = curTpl;
      return editor.focus();
    }
    if (t.closest('[data-run-samples]')) return runSamples();
    if (t.closest('[data-submit]')) return submit();
    if (t.closest('[data-run-go]')) return runCustom();
    const fill = t.closest('[data-fill]');
    if (fill) {
      const inp = $('[data-run-input]');
      inp.value = p.samples[Number(fill.dataset.fill)]?.input ?? '';
      $('[data-run-result]').innerHTML = runResultHtml();
      return inp.focus();
    }
    if (t.closest('[data-clear-input]')) {
      const inp = $('[data-run-input]');
      inp.value = '';
      $('[data-run-result]').innerHTML = runResultHtml();
      return inp.focus();
    }
    const tab = t.closest('[data-rtab]');
    if (tab) return (state.tab = tab.dataset.rtab), drawTabs();
    if (t.closest('[data-open-editor]')) return document.body.classList.add('editor-open'), editor.focus();
    if (t.closest('[data-close-editor]')) return document.body.classList.remove('editor-open');
    const hint = t.closest('[data-hint]');
    if (hint) {
      const body = hint.nextElementSibling;
      body.hidden = !body.hidden;
      hint.setAttribute('aria-expanded', String(!body.hidden));
      hint.lastElementChild.textContent = body.hidden ? 'Xem gợi ý' : 'Thu gọn';
      return;
    }
    const copy = t.closest('[data-copy]');
    if (copy) {
      const [i, key] = copy.dataset.copy.split(':');
      try {
        await navigator.clipboard.writeText(p.samples[Number(i)][key]);
      } catch {}
      copy.textContent = 'Đã chép';
      setTimeout(() => (copy.textContent = 'Sao chép'), 1400);
    }
  };
  ctx.view.addEventListener('click', onClick);
  $('[data-file]').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    editor.value = await file.text();
    toast(`Đã tải ${file.name}`);
    e.target.value = '';
  });

  const sep = $('[data-sep]');
  const body = ctx.view.querySelector('[data-split]');
  const initial = parseFloat(localStorage.getItem('mj-split-w') || localStorage.getItem('mj-exam-split')) || 46;
  body.style.setProperty('--left-w', Math.max(25, Math.min(70, initial)) + '%');

  sep.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    sep.setPointerCapture(ev.pointerId);
    sep.classList.add('dragging');
    document.body.classList.add('resizing');
    const rect = body.getBoundingClientRect();
    let rafH = 0;
    const onMove = (e) => {
      cancelAnimationFrame(rafH);
      rafH = requestAnimationFrame(() => {
        const pct = Math.max(25, Math.min(70, ((e.clientX - rect.left) / rect.width) * 100));
        body.style.setProperty('--left-w', pct.toFixed(2) + '%');
      });
    };
    const onUp = (e) => {
      cancelAnimationFrame(rafH);
      sep.removeEventListener('pointermove', onMove);
      sep.removeEventListener('pointerup', onUp);
      sep.classList.remove('dragging');
      document.body.classList.remove('resizing');
      try {
        sep.releasePointerCapture(e.pointerId);
        const val = parseFloat(body.style.getPropertyValue('--left-w')) || 46;
        localStorage.setItem('mj-split-w', val);
        localStorage.setItem('mj-exam-split', val);
      } catch {}
    };
    sep.addEventListener('pointermove', onMove);
    sep.addEventListener('pointerup', onUp);
  });

  sep.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = parseFloat(body.style.getPropertyValue('--left-w')) || 46;
    const next = Math.max(25, Math.min(70, cur + (e.key === 'ArrowLeft' ? -3 : 3)));
    body.style.setProperty('--left-w', next.toFixed(2) + '%');
    localStorage.setItem('mj-split-w', next);
    localStorage.setItem('mj-exam-split', next);
  });

  /* Thanh ngang dưới khung code: kéo xuống để làm editor cao hơn. */
  const eSep = $('[data-editor-sep]');
  const paneRight = ctx.view.querySelector('.pane-right');
  const savedH = parseFloat(localStorage.getItem('mj-editor-h'));
  if (savedH > 160 && savedH < innerHeight * 0.75) paneRight.style.setProperty('--editor-h', savedH + 'px');
  eSep?.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    eSep.setPointerCapture(ev.pointerId);
    eSep.classList.add('dragging');
    document.body.classList.add('resizing-v');
    const ed = paneRight.querySelector('.editor');
    const start = ev.clientY;
    const h0 = ed.getBoundingClientRect().height;
    let rafV = 0;
    const onMove = (e) => {
      cancelAnimationFrame(rafV);
      rafV = requestAnimationFrame(() => {
        const h = Math.max(160, Math.min(innerHeight * 0.75, h0 + (e.clientY - start)));
        paneRight.style.setProperty('--editor-h', h + 'px');
      });
    };
    const onUp = () => {
      cancelAnimationFrame(rafV);
      eSep.classList.remove('dragging');
      document.body.classList.remove('resizing-v');
      eSep.removeEventListener('pointermove', onMove);
      eSep.removeEventListener('pointerup', onUp);
      try { localStorage.setItem('mj-editor-h', parseInt(paneRight.style.getPropertyValue('--editor-h')) || 320); } catch {}
    };
    eSep.addEventListener('pointermove', onMove);
    eSep.addEventListener('pointerup', onUp);
  });

  drawTabs();
  drawResult();
  drawHistory();
  loadHistory();
  if (ctx.extra === 'history') openJudgeModal('history');

  /* Alt + A/B/C/… nhảy sang bài tương ứng trong khối, miễn con trỏ không ở trong trình soạn code hay ô nhập. */
  const onKey = (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!p.set) return;
    const t = e.target;
    if (t && t.closest && t.closest('.cm-editor, textarea, input, [contenteditable]')) return;
    const k = (e.key || '').toUpperCase();
    if (k.length !== 1 || k < 'A' || k > 'Z') return;
    const idx = k.charCodeAt(0) - 65;
    const items = ctx.view.querySelectorAll('.set-rail [data-go]');
    const btn = items[idx];
    if (btn) {
      e.preventDefault();
      btn.click();
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.classList.add('exam-mode'); // trang làm bài: navbar chỉ hiện avatar, ẩn họ tên cho gọn

  return () => {
    state.alive = false;
    document.body.classList.remove('exam-mode');
    clearTimeout(state.timer);
    clearTimeout(state.revealTimer);
    clearTimeout(savedTimer);
    if (examTimerInterval) {
      clearInterval(examTimerInterval);
      examTimerInterval = null;
    }
    editor.destroy?.();
    ctx.view.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
