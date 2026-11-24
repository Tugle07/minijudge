import { api } from '../api.js?v=548eb69b';
import { mountEditor } from '../editor.js?v=0a718685';
import { currentTheme, esc, go, renderAvatar, SHIMMER, SPINNER, toast, verdictLabel, verdictVar } from '../ui.js?v=b772bd8a';
import { compileErrorsHtml } from './problem-result.js?v=cd4e9594';

const STORAGE_TABS_KEY = 'mj_playground_tabs_v2';
const STORAGE_ACTIVE_KEY = 'mj_playground_active_tab_v2';
const STORAGE_SPLIT_W = 'mj_playground_split_w';
const STORAGE_IO_H = 'mj_playground_io_h';
const STORAGE_IO_MODE = 'mj_playground_io_mode';

const TEMPLATES = {
  c: '#include <stdio.h>\n\nint main(void) {\n    int n;\n    printf("Nhap so n: ");\n    if (scanf("%d", &n) == 1) {\n        printf("Xin chao! n * 2 = %d\\n", n * 2);\n    }\n    return 0;\n}\n',
  cpp: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    int n;\n    cout << "Nhap so n: ";\n    if (cin >> n) {\n        cout << "Xin chao! n * 2 = " << n * 2 << "\\n";\n    }\n    return 0;\n}\n',
  cpp14: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    int n;\n    cout << "Nhap so n: ";\n    if (cin >> n) {\n        cout << "Xin chao! n * 2 = " << n * 2 << "\\n";\n    }\n    return 0;\n}\n',
  py: '# Viết code Python tại đây\ndef main():\n    ten = input("Nhap ten cua ban: ")\n    print(f"Xin chao, {ten}!")\n\nif __name__ == "__main__":\n    main()\n',
  pypy3: '# Viết code PyPy 3 tại đây\ndef main():\n    ten = input("Nhap ten cua ban: ")\n    print(f"Xin chao, {ten}!")\n\nif __name__ == "__main__":\n    main()\n',
};

const LANG_NAMES = {
  c: 'C (C11)',
  cpp: 'C++ (C++17)',
  cpp14: 'C++ (C++14)',
  py: 'Python 3',
  pypy3: 'PyPy 3',
};

const LANG_EXTS = {
  c: 'c',
  cpp: 'cpp',
  cpp14: 'cpp',
  py: 'py',
  pypy3: 'py',
};

const FILE_ACCEPTS = {
  c: '.c,text/x-c,text/plain',
  cpp: '.cpp,.cc,.cxx,.h,.hpp,text/x-c++src,text/plain',
  cpp14: '.cpp,.cc,.cxx,.h,.hpp,text/x-c++src,text/plain',
  py: '.py,text/x-python,text/plain',
  pypy3: '.py,text/x-python,text/plain',
};

function defaultTermState() {
  return {
    started: false,
    waitingInput: false,
    rawInput: '',
    lastOutLen: 0,
    segments: [],
    verdict: null,
    time_ms: null,
    memory_kb: null,
    exit_code: null,
    compile_log: '',
    error: '',
  };
}

function defaultTab(id = 'tab_1', lang = 'c') {
  const ext = LANG_EXTS[lang] || 'c';
  return {
    id,
    name: `main.${ext}`,
    lang,
    code: TEMPLATES[lang] || TEMPLATES.c,
    input: '',
    result: null,
    term: defaultTermState(),
    sharedBy: null,
    shareId: null,
  };
}

function loadTabs() {
  try {
    const raw = localStorage.getItem(STORAGE_TABS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((t) => ({
          ...defaultTab(t.id || 'tab_1', t.lang || 'c'),
          ...t,
          term: t.term ? { ...defaultTermState(), ...t.term, waitingInput: false } : defaultTermState(),
        }));
      }
    }
  } catch {}
  return [defaultTab('tab_1', 'c')];
}

function saveTabs(tabs) {
  try {
    localStorage.setItem(STORAGE_TABS_KEY, JSON.stringify(tabs));
  } catch {}
}

export async function render(ctx) {
  let allowedLangs = ['c', 'cpp', 'py'];
  try {
    const cfg = await api('/api/config');
    if (Array.isArray(cfg?.allowedLangs) && cfg.allowedLangs.length > 0) {
      allowedLangs = cfg.allowedLangs;
    }
  } catch {}

  const tabs = loadTabs();
  let activeTabId = localStorage.getItem(STORAGE_ACTIVE_KEY) || tabs[0].id;
  if (!tabs.some((t) => t.id === activeTabId)) activeTabId = tabs[0].id;

  const savedMode = localStorage.getItem(STORAGE_IO_MODE);
  const initialIoMode = savedMode === 'batch' ? 'batch' : 'terminal';

  const state = {
    alive: true,
    tabs,
    activeTabId,
    allowedLangs,
    ioMode: initialIoMode, // 'terminal' | 'batch'
    running: false,
    editor: null,
  };

  // If URL is #/playground/<shareId>, load shared snapshot
  const shareArg = typeof ctx?.arg === 'string' ? ctx.arg.trim() : '';
  if (shareArg) {
    try {
      const shared = await api(`/api/playground/shares/${encodeURIComponent(shareArg)}`);
      if (shared && shared.source) {
        const existing = state.tabs.find((t) => t.shareId === shared.id);
        if (existing) {
          state.activeTabId = existing.id;
        } else {
          const sLang = allowedLangs.includes(shared.lang) ? shared.lang : allowedLangs[0];
          const sharedTab = {
            id: `share_${shared.id}`,
            name: shared.title || `shared.${LANG_EXTS[sLang] || 'c'}`,
            lang: sLang,
            code: shared.source,
            input: shared.input || '',
            result: shared.result || null,
            term: defaultTermState(),
            shareId: shared.id,
            sharedBy: shared.author ? (shared.author.fullName || shared.author.username) : 'Link chia sẻ',
          };
          if (shared.result?.output) {
            sharedTab.term.started = true;
            sharedTab.term.segments = [{ type: 'out', text: shared.result.output }];
            sharedTab.term.verdict = shared.result.verdict || 'OK';
            sharedTab.term.time_ms = shared.result.time_ms;
            sharedTab.term.memory_kb = shared.result.memory_kb;
          }
          state.tabs.push(sharedTab);
          state.activeTabId = sharedTab.id;
          saveTabs(state.tabs);
          localStorage.setItem(STORAGE_ACTIVE_KEY, sharedTab.id);
        }
      }
    } catch (err) {
      toast(err?.message || 'Không tìm thấy bản chia sẻ này');
    }
  }

  const getActiveTab = () => state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0];

  const curTab = getActiveTab();
  if (!allowedLangs.includes(curTab.lang)) {
    curTab.lang = allowedLangs[0];
  }

  const savedSplitW = localStorage.getItem(STORAGE_SPLIT_W);
  const savedIoH = localStorage.getItem(STORAGE_IO_H);
  const initialSplitStyle = savedSplitW ? `--pg-left-w:${savedSplitW};` : '';
  const initialIoStyle = savedIoH ? `--pg-input-h:${savedIoH};` : '';

  const user = ctx?.user;
  const userDisplay = user ? ((user.fullName || '').trim() || user.username) : '';

  ctx.view.innerHTML = `
    <div class="pg-page" style="${initialSplitStyle}${initialIoStyle}">
      <!-- Dedicated Full-Screen IDE Topbar -->
      <header class="pg-ide-topbar">
        <div class="pg-ide-left">
          <a href="${user ? '#/home' : '#/login'}" class="pg-brand" title="${user ? 'Quay về trang học tập MiniJudge' : 'Về trang chủ MiniJudge'}">
            <span class="logo-mark" aria-hidden="true"></span>
            <span class="pg-brand-name">MiniJudge</span>
            <span class="pg-brand-badge">IDE</span>
          </a>
          <div class="pg-top-divider"></div>
          <div class="pg-tabs-bar">
            <div class="pg-tabs-list" data-tabs-list role="tablist">
              ${renderTabsHtml(state.tabs, state.activeTabId)}
            </div>
            <button type="button" class="pg-tab-add" data-add-tab title="Mở thêm file mới">+</button>
          </div>
        </div>
        <div class="pg-ide-right">
          <button type="button" class="pg-share-btn" data-pg-share title="Tạo link chia sẻ hoặc gửi code cho bạn bè">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            <span>Chia sẻ</span>
          </button>
          <button type="button" class="pg-top-btn" data-pg-theme title="Đổi giao diện Sáng / Tối">
            ${currentTheme() === 'dark' ? '☀️ Sáng' : '🌙 Tối'}
          </button>
          ${
            user
              ? `<a href="#/home" class="pg-top-btn" title="Về trang Khóa học & Bài tập">← Trang học tập</a>
                 <a href="#/profile" class="pg-user-pill" title="${esc(userDisplay)} (@${esc(user.username)})">
                   ${renderAvatar(user.username, user.avatar, 24, userDisplay)}
                   <span class="wide-only">${esc(userDisplay)}</span>
                 </a>`
              : `<button type="button" class="pg-login-btn" data-pg-login>Đăng nhập</button>`
          }
        </div>
      </header>

      <div class="pg-split" data-pg-split>
        <!-- Cột trái: Code Editor & Controls -->
        <section class="pg-editor-pane" aria-label="Trình soạn thảo mã nguồn">
          <div data-shared-banner>${renderSharedBannerHtml(curTab)}</div>

          <!-- Toolbar -->
          <header class="pg-toolbar">
            <select class="lang-select" data-pg-lang aria-label="Ngôn ngữ lập trình" style="background:var(--bg3);color:var(--fg);border:1px solid var(--line);border-radius:var(--r-sm);font-weight:600;font-size:13px;padding:4px 8px;cursor:pointer;">
              ${allowedLangs.map((l) => `<option value="${l}" ${curTab.lang === l ? 'selected' : ''}>${LANG_NAMES[l] || l.toUpperCase()}</option>`).join('')}
            </select>

            <div class="zoom" role="group" aria-label="Cỡ chữ">
              <button type="button" data-zoom="-1" title="Chữ nhỏ hơn"><span class="tb-label">A</span>−</button>
              <button type="button" data-zoom="1" title="Chữ lớn hơn"><span class="tb-label">A</span>+</button>
            </div>

            <button type="button" class="file-btn icon-always" data-reset title="Khôi phục code mẫu mặc định">
              <svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
              <span class="tb-label">Khung mẫu</span>
            </button>

            <label class="file-btn icon-always" title="Tải file code từ máy tính lên">
              <svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
              <span class="tb-label">Tải file</span>
              <input type="file" accept="${FILE_ACCEPTS[curTab.lang] || '.c,.cpp,.py,text/plain'}" data-pg-file style="display:none" />
            </label>

            <button type="button" class="file-btn icon-always" data-download title="Tải file code về máy">
              <svg class="tb-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              <span class="tb-label">Tải về</span>
            </button>

            <div class="spacer" style="flex:1"></div>

            <button type="button" class="pg-run-btn" data-pg-run-btn title="Chạy code (Ctrl + Enter hoặc F9)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              <span>Chạy code</span>
              <kbd class="pg-kbd">Ctrl+↵</kbd>
            </button>
          </header>

          <!-- Editor mounting area -->
          <div class="pg-editor-wrap">
            <div class="editor" data-pg-editor><div class="editor-loading">Đang tải trình soạn code…</div></div>
          </div>

          <!-- Status bar -->
          <footer class="pg-status-bar">
            <div class="pg-status-left">
              <span data-pg-cursor>Dòng 1, cột 1</span>
              <span data-pg-length>0 ký tự</span>
            </div>
            <div class="pg-status-right">
              <span data-pg-lint-status class="faint">Sẵn sàng</span>
              <label class="assist-toggle" title="Gợi ý từ khóa và hàm khi gõ" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer">
                <input type="checkbox" data-pg-assist style="accent-color:var(--accent);cursor:pointer" />
                <span>Gợi ý code</span>
              </label>
            </div>
          </footer>
        </section>

        <!-- Divider giữa Cột trái và Cột phải -->
        <div class="pg-col-sep" data-col-sep role="separator" aria-orientation="vertical" aria-label="Kéo để chỉnh độ rộng 2 cột" tabindex="0"></div>

        <!-- Cột phải: Chuyển đổi linh hoạt giữa Terminal tương tác & Dán sẵn Input -->
        <section class="pg-io-pane" aria-label="Terminal và Kết quả chạy">
          <div class="pg-io-mode-bar">
            <div class="pg-mode-seg" role="tablist" aria-label="Chế độ chạy">
              <button type="button" role="tab" class="pg-mode-btn ${state.ioMode === 'terminal' ? 'on' : ''}" data-io-mode="terminal" aria-selected="${state.ioMode === 'terminal'}" title="Gõ dữ liệu trực tiếp từng bước như màn hình đen Dev-C++ / OnlineGDB">
                <span>&gt;_ Terminal tương tác</span>
              </button>
              <button type="button" role="tab" class="pg-mode-btn ${state.ioMode === 'batch' ? 'on' : ''}" data-io-mode="batch" aria-selected="${state.ioMode === 'batch'}" title="Dán sẵn toàn bộ bộ test input trước khi bấm chạy">
                <span>📋 Dán sẵn Input</span>
              </button>
            </div>
            <div class="pg-panel-actions">
              <span data-pg-verdict></span>
              <span class="pg-meta-badge" data-pg-meta></span>
            </div>
          </div>

          <!-- CHẾ ĐỘ 1: TERMINAL TƯƠNG TÁC (STATELESS REPLAY) -->
          <div class="pg-terminal-view" data-view-terminal ${state.ioMode === 'terminal' ? '' : 'hidden'}>
            <div class="pg-term-subbar">
              <span class="faint" data-term-hint style="font-size:12px">Gõ trực tiếp khi chương trình hỏi dữ liệu (scanf, cin, input)</span>
              <div class="pg-panel-actions">
                <button type="button" class="btn-ghost-sm" data-term-eof hidden title="Kết thúc luồng nhập (Ctrl + D)">⏹ Gửi EOF</button>
                <button type="button" class="btn-ghost-sm" data-copy-output title="Sao chép nội dung màn hình">Sao chép</button>
                <button type="button" class="btn-ghost-sm" data-clear-term title="Xóa màn hình Terminal">Xóa</button>
              </div>
            </div>
            <div class="pg-term-body" data-term-body tabindex="0"></div>
          </div>

          <!-- CHẾ ĐỘ 2: DÁN SẴN INPUT (2 Ô TRÊN - DƯỚI) -->
          <div class="pg-batch-view" data-view-batch ${state.ioMode === 'batch' ? '' : 'hidden'}>
            <div class="pg-input-box">
              <div class="pg-panel-head">
                <div class="pg-panel-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
                  <span>Đầu vào dựng sẵn (stdin)</span>
                </div>
                <div class="pg-panel-actions">
                  <button type="button" class="btn-ghost-sm" data-clear-input title="Xóa toàn bộ nội dung input">Xóa</button>
                </div>
              </div>
              <textarea class="pg-stdin" data-pg-stdin placeholder="Dán sẵn toàn bộ dữ liệu test (stdin) tại đây trước khi bấm Chạy code…" spellcheck="false" wrap="off">${esc(curTab.input || '')}</textarea>
            </div>

            <div class="pg-row-sep" data-row-sep role="separator" aria-orientation="horizontal" aria-label="Kéo để chỉnh độ cao Input và Output" tabindex="0"></div>

            <div class="pg-output-box">
              <div class="pg-panel-head">
                <div class="pg-panel-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  <span>Kết quả xuất (stdout)</span>
                </div>
                <div class="pg-panel-actions">
                  <button type="button" class="btn-ghost-sm" data-copy-output title="Sao chép kết quả xuất">Sao chép</button>
                  <button type="button" class="btn-ghost-sm" data-clear-output title="Xóa kết quả màn hình">Xóa</button>
                </div>
              </div>
              <div class="pg-output-content" data-pg-output>
                ${renderBatchOutputHtml(curTab.result)}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  const $ = (sel) => ctx.view.querySelector(sel);
  const stdinEl = $('[data-pg-stdin]');
  const outputEl = $('[data-pg-output]');
  const termBodyEl = $('[data-term-body]');
  const termEofBtn = $('[data-term-eof]');
  const termHintEl = $('[data-term-hint]');
  const verdictEl = $('[data-pg-verdict]');
  const metaEl = $('[data-pg-meta]');
  const cursorEl = $('[data-pg-cursor]');
  const lengthEl = $('[data-pg-length]');
  const lintStatusEl = $('[data-pg-lint-status]');
  const runBtn = $('[data-pg-run-btn]');
  const langSelect = $('[data-pg-lang]');
  const tabsListEl = $('[data-tabs-list]');
  const fileInput = $('[data-pg-file]');
  const splitContainer = $('[data-pg-split]');
  const sharedBannerEl = $('[data-shared-banner]');

  function updateStatus(text) {
    if (lengthEl) {
      const len = (text || '').length;
      const lines = (text || '').split('\n').length;
      lengthEl.textContent = `${lines} dòng · ${len} ký tự`;
    }
  }

  // Mount CodeMirror
  state.editor = await mountEditor($('[data-pg-editor]'), {
    value: curTab.code || '',
    lang: curTab.lang || 'c',
    onChange: (val) => {
      const tab = getActiveTab();
      tab.code = val;
      saveTabs(state.tabs);
      updateStatus(val);
    },
    onSubmit: () => runCode(),
    onRun: () => runCode(),
    onCursor: ({ line, col }) => {
      if (cursorEl) cursorEl.textContent = `Dòng ${line}, cột ${col}`;
    },
    onCheck: async (src) => {
      try {
        const tab = getActiveTab();
        const r = await api('/api/playground/check', { method: 'POST', body: { source: src, lang: tab.lang } });
        return r?.log ?? '';
      } catch {
        return null;
      }
    },
    onLint: ({ errors, warnings, checking, offline }) => {
      if (!lintStatusEl) return;
      if (checking) {
        lintStatusEl.textContent = 'Đang kiểm tra…';
        lintStatusEl.style.color = 'var(--fg3)';
      } else if (offline) {
        lintStatusEl.textContent = '';
      } else if (errors > 0) {
        lintStatusEl.textContent = `⚠ ${errors} lỗi${warnings > 0 ? `, ${warnings} cảnh báo` : ''}`;
        lintStatusEl.style.color = 'var(--wa)';
      } else if (warnings > 0) {
        lintStatusEl.textContent = `⚡ ${warnings} cảnh báo`;
        lintStatusEl.style.color = 'var(--tle)';
      } else {
        lintStatusEl.textContent = '✓ Cú pháp chuẩn';
        lintStatusEl.style.color = 'var(--ac)';
      }
    },
  });

  updateStatus(curTab.code || '');

  const assistCheck = $('[data-pg-assist]');
  if (assistCheck && state.editor.setAssist) {
    assistCheck.checked = Boolean(state.editor.assist);
    assistCheck.addEventListener('change', (e) => {
      state.editor.setAssist(e.target.checked);
    });
  }

  // Theme & Login buttons in IDE header
  $('[data-pg-theme]')?.addEventListener('click', (e) => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('mj-theme-v2', next);
    } catch {}
    e.currentTarget.textContent = next === 'dark' ? '☀️ Sáng' : '🌙 Tối';
  });

  $('[data-pg-login]')?.addEventListener('click', () => {
    try {
      sessionStorage.setItem('mj_login_next', location.hash || '#/playground');
    } catch {}
    go('#/login?form=1');
  });

  // IO Mode switcher ('terminal' vs 'batch')
  ctx.view.querySelectorAll('[data-io-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.ioMode === 'batch' ? 'batch' : 'terminal';
      if (state.ioMode === nextMode) return;
      state.ioMode = nextMode;
      try {
        localStorage.setItem(STORAGE_IO_MODE, nextMode);
      } catch {}
      ctx.view.querySelectorAll('[data-io-mode]').forEach((b) => {
        const on = b.dataset.ioMode === nextMode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
      });
      $('[data-view-terminal]').hidden = nextMode !== 'terminal';
      $('[data-view-batch]').hidden = nextMode !== 'batch';
      const tab = getActiveTab();
      if (nextMode === 'terminal') renderTerminal(tab);
      else renderBatchResult(tab.result);
    });
  });

  // Synchronize Batch Input change & Ctrl+Enter shortcut
  stdinEl.addEventListener('input', () => {
    const tab = getActiveTab();
    tab.input = stdinEl.value;
    saveTabs(state.tabs);
  });
  stdinEl.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runCode();
    }
  });

  function setRunBtnBusy(busy, label = 'Đang chạy…') {
    state.running = busy;
    runBtn.disabled = busy;
    if (busy) {
      runBtn.innerHTML = `${SPINNER}<span>${esc(label)}</span>`;
    } else {
      runBtn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        <span>Chạy code</span>
        <kbd class="pg-kbd">Ctrl+↵</kbd>
      `;
    }
  }

  function updateHeaderBadges({ verdict, waitingInput, time_ms, memory_kb, exit_code, error } = {}) {
    if (waitingInput) {
      verdictEl.innerHTML = `<span class="pg-wait-pill">⌨ Đang chờ nhập…</span>`;
      metaEl.textContent = '';
      return;
    }
    if (!verdict && !error) {
      verdictEl.innerHTML = '';
      metaEl.textContent = '';
      return;
    }
    if (error) {
      verdictEl.innerHTML = `<b class="vbadge" style="--v:var(--wa)">ERR</b>`;
      metaEl.textContent = '';
      return;
    }
    const ok = verdict === 'OK';
    const color = verdictVar(verdict);
    verdictEl.innerHTML = `
      <b class="vbadge" style="--v:${color}">${esc(verdict)}</b>
      <span style="color:${color};font-size:12.5px;font-weight:600">${esc(verdictLabel(verdict))}</span>
    `;
    const metaParts = [];
    if (time_ms != null) metaParts.push(`${time_ms} ms`);
    if (memory_kb != null) metaParts.push(`${memory_kb} KB`);
    if (!ok && exit_code != null) metaParts.push(`exit ${exit_code}`);
    metaEl.textContent = metaParts.join(' · ');
  }

  // Stateless Replay Terminal Execution
  async function stepTerminal({ initial = false, sendEof = false } = {}) {
    if (state.running) return;
    const tab = getActiveTab();
    const source = state.editor.value;
    if (!source.trim()) return toast('Mã nguồn đang trống');

    if (!tab.term || initial) {
      tab.term = defaultTermState();
      tab.term.started = true;
    }
    const term = tab.term;

    setRunBtnBusy(true, initial ? 'Đang biên dịch…' : 'Đang xử lý…');
    if (initial) {
      termBodyEl.innerHTML = `<div class="judging"><div class="judging-line">${SPINNER}<span>Đang khởi chạy chương trình…</span></div>${SHIMMER}</div>`;
      updateHeaderBadges({});
    }

    try {
      const res = await api('/api/playground/run', {
        method: 'POST',
        body: {
          source,
          input: term.rawInput,
          lang: tab.lang,
          interactive: !sendEof,
        },
      });

      if (!state.alive) return;

      if (res.verdict === 'CE') {
        term.verdict = 'CE';
        term.compile_log = res.compile_log || '';
        term.waitingInput = false;
        state.editor.showDiagnostics?.(res.compile_log);
        saveTabs(state.tabs);
        renderTerminal(tab);
        return;
      }

      const fullOut = String(res.output ?? '');
      const deltaOut = fullOut.length >= term.lastOutLen ? fullOut.slice(term.lastOutLen) : fullOut;
      if (deltaOut) {
        term.segments.push({ type: 'out', text: deltaOut });
      }
      term.lastOutLen = fullOut.length;
      term.verdict = res.verdict || 'OK';
      term.time_ms = res.time_ms;
      term.memory_kb = res.memory_kb;
      term.exit_code = res.exit_code;
      term.compile_log = res.compile_log || '';
      term.waitingInput = Boolean(res.waitingInput && !sendEof);
      term.error = '';

      // Also sync tab.result so sharing always has the latest output
      const transcriptText = term.segments.map((s) => s.text).join('');
      tab.result = {
        ...res,
        output: transcriptText,
        waitingInput: false,
      };
      tab.input = term.rawInput;
      stdinEl.value = term.rawInput;

      saveTabs(state.tabs);
      renderTerminal(tab);
    } catch (err) {
      if (!state.alive) return;
      term.error = err.message || 'Lỗi kết nối máy chủ';
      term.waitingInput = false;
      saveTabs(state.tabs);
      renderTerminal(tab);
    } finally {
      if (state.alive) setRunBtnBusy(false);
    }
  }

  function renderTerminal(tab) {
    if (!termBodyEl) return;
    const term = tab?.term || defaultTermState();

    if (termEofBtn) termEofBtn.hidden = !term.waitingInput;
    if (termHintEl) {
      termHintEl.textContent = term.waitingInput
        ? '⌨ Chương trình đang đợi bạn nhập dữ liệu — Gõ vào dòng nhấp nháy bên dưới rồi nhấn Enter'
        : 'Gõ trực tiếp khi chương trình hỏi dữ liệu (scanf, cin, input)';
    }

    if (!term.started) {
      updateHeaderBadges({});
      termBodyEl.innerHTML = `
        <div class="pg-empty-state">
          <svg class="pg-empty-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
          <div>
            <div style="font-weight:600;color:var(--fg2);margin-bottom:4px">Terminal tương tác sẵn sàng</div>
            <div style="font-size:12.5px">Nhấn <b>Chạy code</b> hoặc bấm <kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">Ctrl + Enter</kbd> / <kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">F9</kbd>. Nếu code có lệnh đọc dữ liệu (<code>scanf</code>, <code>cin</code>, <code>input</code>), màn hình sẽ dừng lại cho bạn gõ trực tiếp từng dòng như Dev-C++.</div>
          </div>
        </div>
      `;
      return;
    }

    if (term.error) {
      updateHeaderBadges({ error: term.error });
      termBodyEl.innerHTML = `<div class="pg-console-pre has-error">${esc(term.error)}</div>`;
      return;
    }

    if (term.verdict === 'CE') {
      updateHeaderBadges({ verdict: 'CE' });
      termBodyEl.innerHTML = compileErrorsHtml(term.compile_log);
      return;
    }

    updateHeaderBadges({
      verdict: term.verdict,
      waitingInput: term.waitingInput,
      time_ms: term.time_ms,
      memory_kb: term.memory_kb,
      exit_code: term.exit_code,
    });

    const segHtml = term.segments
      .map((s) =>
        s.type === 'in'
          ? `<span class="pg-term-in">${esc(s.text)}</span>`
          : `<span class="pg-term-out">${esc(s.text)}</span>`,
      )
      .join('');

    const promptHtml = term.waitingInput
      ? `<span class="pg-term-input-wrap"><input type="text" class="pg-term-input" data-term-live-input placeholder="Nhập tại đây rồi nhấn Enter…" autocomplete="off" spellcheck="false" /></span>`
      : '';

    const emptyNotice =
      !term.waitingInput && !segHtml && term.verdict === 'OK'
        ? '<span class="faint">(Chương trình đã chạy xong nhưng không in gì ra màn hình)</span>'
        : '';

    const footerHtml = !term.waitingInput
      ? `<div class="pg-term-exit">--- Chương trình đã kết thúc (${term.time_ms ?? 0} ms · ${term.memory_kb ?? 0} KB · exit ${term.exit_code ?? 0}) ---</div>`
      : '';

    termBodyEl.innerHTML = `
      <div class="pg-term-screen ${term.verdict && term.verdict !== 'OK' && !term.waitingInput ? 'has-error' : ''}">
        <pre class="pg-term-pre">${segHtml}${emptyNotice}${promptHtml}</pre>
        ${footerHtml}
      </div>
    `;

    const liveInput = termBodyEl.querySelector('[data-term-live-input]');
    if (liveInput) {
      liveInput.focus();
      liveInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const line = liveInput.value;
          liveInput.disabled = true;
          term.segments.push({ type: 'in', text: `${line}\n` });
          term.rawInput += `${line}\n`;
          stepTerminal({ initial: false, sendEof: false });
        } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          liveInput.disabled = true;
          stepTerminal({ initial: false, sendEof: true });
        }
      });
    }
    termBodyEl.scrollTop = termBodyEl.scrollHeight;
  }

  // Click anywhere in terminal screen focuses the live input if waiting
  termBodyEl?.addEventListener('click', (e) => {
    const gotoBtn = e.target.closest('[data-goto-line]');
    if (gotoBtn) {
      const line = Number(gotoBtn.dataset.gotoLine);
      if (line > 0) state.editor.gotoLine?.(line);
      return;
    }
    const liveInput = termBodyEl.querySelector('[data-term-live-input]');
    if (liveInput && e.target !== liveInput) {
      liveInput.focus();
    }
  });

  termEofBtn?.addEventListener('click', () => {
    stepTerminal({ initial: false, sendEof: true });
  });

  // Batch Mode Execution
  async function runBatchCode() {
    if (state.running) return;
    const tab = getActiveTab();
    const source = state.editor.value;
    if (!source.trim()) return toast('Mã nguồn đang trống');

    setRunBtnBusy(true, 'Đang chạy…');
    outputEl.innerHTML = `<div class="judging"><div class="judging-line">${SPINNER}<span>Đang biên dịch và thực thi trong sandbox…</span></div>${SHIMMER}</div>`;
    updateHeaderBadges({});

    try {
      const input = stdinEl.value || '';
      const res = await api('/api/playground/run', {
        method: 'POST',
        body: {
          source,
          input,
          lang: tab.lang,
          interactive: false,
        },
      });

      if (!state.alive) return;
      tab.result = res;
      saveTabs(state.tabs);

      if (res.verdict === 'CE' && res.compile_log) {
        state.editor.showDiagnostics?.(res.compile_log);
      }

      renderBatchResult(res);
    } catch (err) {
      if (!state.alive) return;
      tab.result = { error: err.message };
      saveTabs(state.tabs);
      renderBatchResult(tab.result);
    } finally {
      if (state.alive) setRunBtnBusy(false);
    }
  }

  function renderBatchResult(res) {
    if (!outputEl) return;
    outputEl.innerHTML = renderBatchOutputHtml(res);
    if (!res) {
      updateHeaderBadges({});
      return;
    }
    updateHeaderBadges({
      verdict: res.verdict,
      time_ms: res.time_ms,
      memory_kb: res.memory_kb,
      exit_code: res.exit_code,
      error: res.error,
    });
  }

  function runCode() {
    if (state.ioMode === 'terminal') {
      return stepTerminal({ initial: true, sendEof: false });
    }
    return runBatchCode();
  }

  // Switch Tab
  function switchTab(nextId) {
    if (state.activeTabId === nextId) return;
    const oldTab = getActiveTab();
    if (oldTab) {
      oldTab.code = state.editor.value;
      oldTab.input = stdinEl.value;
    }

    state.activeTabId = nextId;
    localStorage.setItem(STORAGE_ACTIVE_KEY, nextId);
    saveTabs(state.tabs);

    const nextTab = getActiveTab();
    state.editor.value = nextTab.code || '';
    state.editor.setLang?.(nextTab.lang || 'c');
    langSelect.value = nextTab.lang || 'c';
    stdinEl.value = nextTab.input || '';
    fileInput.accept = FILE_ACCEPTS[nextTab.lang] || '.c,.cpp,.py,text/plain';
    if (sharedBannerEl) sharedBannerEl.innerHTML = renderSharedBannerHtml(nextTab);

    updateStatus(nextTab.code || '');
    tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
    if (state.ioMode === 'terminal') renderTerminal(nextTab);
    else renderBatchResult(nextTab.result);
    state.editor.focus();
  }

  function addTab() {
    const nextNum = state.tabs.length + 1;
    const lang = langSelect.value || 'c';
    const ext = LANG_EXTS[lang] || 'c';
    const newTab = {
      id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `file${nextNum}.${ext}`,
      lang,
      code: TEMPLATES[lang] || TEMPLATES.c,
      input: '',
      result: null,
      term: defaultTermState(),
    };
    state.tabs.push(newTab);
    saveTabs(state.tabs);
    switchTab(newTab.id);
  }

  function closeTab(tabId) {
    if (state.tabs.length <= 1) {
      if (confirm('Khôi phục file này về code mẫu ban đầu?')) {
        const tab = state.tabs[0];
        tab.code = TEMPLATES[tab.lang] || TEMPLATES.c;
        tab.input = '';
        tab.result = null;
        tab.term = defaultTermState();
        tab.sharedBy = null;
        tab.shareId = null;
        state.editor.value = tab.code;
        stdinEl.value = '';
        if (sharedBannerEl) sharedBannerEl.innerHTML = '';
        if (state.ioMode === 'terminal') renderTerminal(tab);
        else renderBatchResult(null);
        saveTabs(state.tabs);
      }
      return;
    }
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    state.tabs.splice(idx, 1);
    saveTabs(state.tabs);

    if (state.activeTabId === tabId) {
      const nextActive = state.tabs[Math.max(0, idx - 1)];
      switchTab(nextActive.id);
    } else {
      tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
    }
  }

  function startRenameTab(tabId, el) {
    const tab = state.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const currentName = tab.name;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pg-tab-rename-input';
    input.value = currentName;
    el.replaceWith(input);
    input.focus();
    input.select();

    const finishRename = () => {
      const val = input.value.trim();
      if (val && val !== currentName) {
        tab.name = val;
        saveTabs(state.tabs);
      }
      tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
    };

    input.addEventListener('blur', finishRename, { once: true });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      } else if (e.key === 'Escape') {
        input.value = currentName;
        input.blur();
      }
    });
  }

  // Share Modal (Public Link + Send to Friends on MiniJudge)
  async function openShareModal() {
    const tab = getActiveTab();
    const source = state.editor.value;
    if (!source.trim()) return toast('Mã nguồn đang trống, hãy viết code trước khi chia sẻ');

    const dlg = document.createElement('dialog');
    dlg.className = 'pf-dialog pg-share-dialog';
    dlg.innerHTML = `
      <div class="pg-share-head">
        <div>
          <h3>🔗 Chia sẻ Code Online</h3>
          <p class="faint">Gửi link qua Zalo/Messenger (ai mở cũng xem được ngay) hoặc gửi thẳng vào chuông thông báo của bạn bè.</p>
        </div>
        <button type="button" class="pg-share-close" data-close-share aria-label="Đóng">✕</button>
      </div>
      <div class="pg-share-body">
        <div class="pg-share-section">
          <label class="pg-share-label">1. Link chia sẻ công khai (${esc(tab.name)} · ${esc(LANG_NAMES[tab.lang] || tab.lang.toUpperCase())})</label>
          <div class="pg-share-link-row">
            <input type="text" class="pg-share-link-input mono" data-share-url readonly value="Đang tạo link chia sẻ…" />
            <button type="button" class="pg-run-btn" data-copy-share-url disabled>Sao chép Link</button>
          </div>
        </div>
        ${
          user
            ? `<div class="pg-share-section">
                 <label class="pg-share-label">2. Hoặc gửi thẳng vào Chuông thông báo của Bạn bè trên MiniJudge</label>
                 <input type="text" class="pg-share-note-input" data-share-note placeholder="Lời nhắn kèm theo (vd: Xem giúp mình sao hàm này bị lỗi với…)" maxlength="200" />
                 <div class="pg-share-friends" data-share-friends>
                   <div class="faint" style="font-size:13px;padding:8px 0">${SPINNER} Đang tải danh sách bạn bè…</div>
                 </div>
                 <div style="display:flex;justify-content:flex-end;margin-top:8px">
                   <button type="button" class="pg-run-btn" data-send-friends disabled>🔔 Gửi thông báo cho bạn bè đã chọn</button>
                 </div>
               </div>`
            : `<div class="pg-share-guest-note">
                 <span>💡 Bạn có thể copy link ở trên gửi qua Zalo/Messenger ngay. Nếu muốn gửi trực tiếp vào chuông thông báo của bạn bè trên MiniJudge, hãy <button type="button" class="link-btn" data-share-go-login style="color:var(--accent);font-weight:600">Đăng nhập</button>.</span>
               </div>`
        }
      </div>
    `;
    document.body.appendChild(dlg);
    dlg.showModal();

    const close = () => {
      dlg.close();
      dlg.remove();
    };
    dlg.querySelector('[data-close-share]')?.addEventListener('click', close);
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) close();
    });
    dlg.querySelector('[data-share-go-login]')?.addEventListener('click', () => {
      close();
      try {
        sessionStorage.setItem('mj_login_next', location.hash || '#/playground');
      } catch {}
      go('#/login?form=1');
    });

    const urlInput = dlg.querySelector('[data-share-url]');
    const copyBtn = dlg.querySelector('[data-copy-share-url]');
    const friendsBox = dlg.querySelector('[data-share-friends]');
    const sendFriendsBtn = dlg.querySelector('[data-send-friends]');
    const noteInput = dlg.querySelector('[data-share-note]');

    let createdShareId = null;

    // Create initial public share link immediately
    try {
      const res = await api('/api/playground/shares', {
        method: 'POST',
        body: {
          title: tab.name,
          lang: tab.lang,
          source,
          input: state.ioMode === 'terminal' ? (tab.term?.rawInput || '') : (stdinEl.value || ''),
          result: tab.result,
        },
      });
      createdShareId = res.id;
      const fullUrl = `${location.origin}/#/playground/${res.id}`;
      urlInput.value = fullUrl;
      copyBtn.disabled = false;
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(fullUrl);
          copyBtn.textContent = '✓ Đã sao chép!';
          toast('Đã sao chép link chia sẻ vào clipboard');
        } catch {
          urlInput.select();
          toast('Hãy nhấn Ctrl + C để sao chép link');
        }
      });
    } catch (err) {
      urlInput.value = `Lỗi tạo link: ${err.message}`;
    }

    // Load friends list if logged in
    if (user && friendsBox) {
      try {
        const fData = await api('/api/friends');
        const friends = Array.isArray(fData?.friends) ? fData.friends : [];
        if (!friends.length) {
          friendsBox.innerHTML = `<div class="faint" style="font-size:13px;padding:8px 0">Bạn chưa kết bạn với ai trên MiniJudge. Hãy dùng link ở mục 1 để gửi qua Zalo/Messenger nhé!</div>`;
        } else {
          friendsBox.innerHTML = friends
            .map((f) => {
              const fName = (f.fullName || '').trim() || f.username;
              return `
                <label class="pg-friend-row">
                  <input type="checkbox" value="${f.id}" data-friend-chk style="width:16px;height:16px;accent-color:var(--accent);cursor:pointer" />
                  ${renderAvatar(f.username, f.avatar, 26, fName)}
                  <div style="display:flex;flex-direction:column;min-width:0;flex:1">
                    <b style="font-size:13px;color:var(--fg)" class="ellipsis">${esc(fName)}</b>
                    <span class="mono faint" style="font-size:11.5px">@${esc(f.username)} · ${Number(f.solved || 0)} bài AC</span>
                  </div>
                </label>
              `;
            })
            .join('');

          const updateSendBtn = () => {
            const checked = [...friendsBox.querySelectorAll('[data-friend-chk]:checked')];
            sendFriendsBtn.disabled = checked.length === 0;
            sendFriendsBtn.textContent = checked.length
              ? `🔔 Gửi thông báo cho ${checked.length} bạn`
              : '🔔 Gửi thông báo cho bạn bè đã chọn';
          };
          friendsBox.addEventListener('change', updateSendBtn);

          sendFriendsBtn?.addEventListener('click', async () => {
            const friendIds = [...friendsBox.querySelectorAll('[data-friend-chk]:checked')].map((el) => Number(el.value));
            if (!friendIds.length) return;
            sendFriendsBtn.disabled = true;
            sendFriendsBtn.textContent = 'Đang gửi…';
            try {
              const res = await api('/api/playground/shares', {
                method: 'POST',
                body: {
                  title: tab.name,
                  lang: tab.lang,
                  source,
                  input: state.ioMode === 'terminal' ? (tab.term?.rawInput || '') : (stdinEl.value || ''),
                  result: tab.result,
                  friendIds,
                  note: noteInput?.value || '',
                },
              });
              toast(`Đã gửi code vào chuông thông báo của ${res.notifiedCount || friendIds.length} người bạn!`);
              close();
            } catch (err) {
              toast(err.message || 'Không thể gửi cho bạn bè');
              sendFriendsBtn.disabled = false;
            }
          });
        }
      } catch (err) {
        friendsBox.innerHTML = `<div class="faint" style="color:var(--wa);font-size:13px">${esc(err.message)}</div>`;
      }
    }
  }

  // Event Delegations
  runBtn.addEventListener('click', runCode);
  $('[data-pg-share]')?.addEventListener('click', openShareModal);

  langSelect.addEventListener('change', () => {
    const newLang = langSelect.value;
    const tab = getActiveTab();
    const oldLang = tab.lang;
    tab.lang = newLang;

    const oldExt = LANG_EXTS[oldLang];
    const newExt = LANG_EXTS[newLang];
    if (oldExt && newExt && tab.name.endsWith(`.${oldExt}`)) {
      tab.name = tab.name.slice(0, -oldExt.length) + newExt;
    }

    const currentCode = state.editor.value.trim();
    if (!currentCode || currentCode === (TEMPLATES[oldLang] || '').trim()) {
      tab.code = TEMPLATES[newLang] || TEMPLATES.c;
      state.editor.value = tab.code;
    }

    state.editor.setLang?.(newLang);
    fileInput.accept = FILE_ACCEPTS[newLang] || '.c,.cpp,.py,text/plain';
    saveTabs(state.tabs);
    tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
  });

  // Reset Template
  $('[data-reset]')?.addEventListener('click', () => {
    const tab = getActiveTab();
    const curTpl = TEMPLATES[tab.lang] || TEMPLATES.c;
    if (state.editor.value !== curTpl && !confirm('Xóa mã nguồn hiện tại và quay về khung mẫu mặc định?')) return;
    state.editor.value = curTpl;
    tab.code = curTpl;
    tab.term = defaultTermState();
    tab.result = null;
    saveTabs(state.tabs);
    if (state.ioMode === 'terminal') renderTerminal(tab);
    else renderBatchResult(null);
    state.editor.focus();
  });

  // File Upload
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const tab = getActiveTab();
      tab.code = text;
      tab.name = file.name;

      const lowerName = file.name.toLowerCase();
      let detected = tab.lang;
      if (lowerName.endsWith('.py')) detected = 'py';
      else if (lowerName.endsWith('.cpp') || lowerName.endsWith('.cc')) detected = allowedLangs.includes('cpp') ? 'cpp' : (allowedLangs.includes('cpp14') ? 'cpp14' : 'c');
      else if (lowerName.endsWith('.c')) detected = 'c';

      if (allowedLangs.includes(detected)) {
        tab.lang = detected;
        langSelect.value = detected;
        state.editor.setLang?.(detected);
      }

      state.editor.value = text;
      saveTabs(state.tabs);
      tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
      toast(`Đã tải lên: ${file.name}`);
    } catch (err) {
      toast(`Lỗi đọc file: ${err.message}`);
    } finally {
      fileInput.value = '';
    }
  });

  // Download code
  $('[data-download]')?.addEventListener('click', () => {
    const tab = getActiveTab();
    const code = state.editor.value;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = tab.name || `code.${LANG_EXTS[tab.lang] || 'c'}`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Đã tải xuống ${a.download}`);
  });

  // Font Zoom
  ctx.view.querySelectorAll('[data-zoom]').forEach((b) => {
    b.addEventListener('click', () => {
      state.editor.zoom?.(Number(b.dataset.zoom));
    });
  });

  // Tab Bar click / dblclick / close / add
  $('[data-add-tab]')?.addEventListener('click', addTab);

  tabsListEl.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close-tab]');
    if (closeBtn) {
      e.stopPropagation();
      return closeTab(closeBtn.dataset.closeTab);
    }
    const tabBtn = e.target.closest('[data-tab-id]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.tabId);
    }
  });

  tabsListEl.addEventListener('dblclick', (e) => {
    const nameEl = e.target.closest('.pg-tab-name');
    const tabBtn = e.target.closest('[data-tab-id]');
    if (nameEl && tabBtn) {
      startRenameTab(tabBtn.dataset.tabId, nameEl);
    }
  });

  // IO Panel Actions
  $('[data-clear-input]')?.addEventListener('click', () => {
    stdinEl.value = '';
    const tab = getActiveTab();
    tab.input = '';
    saveTabs(state.tabs);
    toast('Đã xóa dữ liệu đầu vào');
  });

  $('[data-clear-output]')?.addEventListener('click', () => {
    const tab = getActiveTab();
    tab.result = null;
    saveTabs(state.tabs);
    renderBatchResult(null);
  });

  $('[data-clear-term]')?.addEventListener('click', () => {
    const tab = getActiveTab();
    tab.term = defaultTermState();
    saveTabs(state.tabs);
    renderTerminal(tab);
  });

  ctx.view.querySelectorAll('[data-copy-output]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tab = getActiveTab();
      const text =
        state.ioMode === 'terminal'
          ? (tab.term?.segments || []).map((s) => s.text).join('') || tab.term?.compile_log || ''
          : tab.result?.output ?? (tab.result?.compile_log || '');
      if (!text) return toast('Không có kết quả để sao chép');
      try {
        await navigator.clipboard.writeText(text);
        toast('Đã sao chép kết quả vào clipboard');
      } catch {
        toast('Không thể sao chép kết quả');
      }
    });
  });

  // Handle Goto Line in Batch Compile Errors
  outputEl?.addEventListener('click', (e) => {
    const gotoBtn = e.target.closest('[data-goto-line]');
    if (gotoBtn) {
      const line = Number(gotoBtn.dataset.gotoLine);
      if (line > 0) state.editor.gotoLine?.(line);
    }
  });

  // Vertical Separator Dragging (Width Resize)
  const colSep = $('[data-col-sep]');
  if (colSep) {
    let isDraggingCol = false;
    colSep.addEventListener('pointerdown', (e) => {
      isDraggingCol = true;
      colSep.classList.add('dragging');
      colSep.setPointerCapture(e.pointerId);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
    });

    const onColPointerMove = (e) => {
      if (!isDraggingCol) return;
      const rect = splitContainer.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const pct = Math.max(25, Math.min(80, (offsetX / rect.width) * 100));
      ctx.view.querySelector('.pg-page').style.setProperty('--pg-left-w', `${pct.toFixed(2)}%`);
    };

    const onColPointerUp = (e) => {
      if (!isDraggingCol) return;
      isDraggingCol = false;
      colSep.classList.remove('dragging');
      try {
        colSep.releasePointerCapture(e.pointerId);
      } catch {}
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const currentW = ctx.view.querySelector('.pg-page').style.getPropertyValue('--pg-left-w');
      if (currentW) localStorage.setItem(STORAGE_SPLIT_W, currentW);
    };

    colSep.addEventListener('pointermove', onColPointerMove);
    colSep.addEventListener('pointerup', onColPointerUp);
    colSep.addEventListener('pointercancel', onColPointerUp);
  }

  // Horizontal Separator Dragging (Height Resize in Batch Mode)
  const rowSep = $('[data-row-sep]');
  const batchView = $('[data-view-batch]');
  if (rowSep && batchView) {
    let isDraggingRow = false;
    rowSep.addEventListener('pointerdown', (e) => {
      isDraggingRow = true;
      rowSep.classList.add('dragging');
      rowSep.setPointerCapture(e.pointerId);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'row-resize';
    });

    const onRowPointerMove = (e) => {
      if (!isDraggingRow) return;
      const rect = batchView.getBoundingClientRect();
      const offsetY = e.clientY - rect.top;
      const pct = Math.max(15, Math.min(85, (offsetY / rect.height) * 100));
      ctx.view.querySelector('.pg-page').style.setProperty('--pg-input-h', `${pct.toFixed(2)}%`);
    };

    const onRowPointerUp = (e) => {
      if (!isDraggingRow) return;
      isDraggingRow = false;
      rowSep.classList.remove('dragging');
      try {
        rowSep.releasePointerCapture(e.pointerId);
      } catch {}
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      const currentH = ctx.view.querySelector('.pg-page').style.getPropertyValue('--pg-input-h');
      if (currentH) localStorage.setItem(STORAGE_IO_H, currentH);
    };

    rowSep.addEventListener('pointermove', onRowPointerMove);
    rowSep.addEventListener('pointerup', onRowPointerUp);
    rowSep.addEventListener('pointercancel', onRowPointerUp);
  }

  // Global keyboard listener (F9 to run, Ctrl+S to save)
  const onKeyDown = (e) => {
    if (e.key === 'F9') {
      e.preventDefault();
      runCode();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      const tab = getActiveTab();
      tab.code = state.editor.value;
      tab.input = stdinEl.value;
      saveTabs(state.tabs);
      toast('Đã lưu bản nháp');
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // Initial render of current mode
  if (state.ioMode === 'terminal') renderTerminal(curTab);
  else renderBatchResult(curTab.result);

  return () => {
    state.alive = false;
    window.removeEventListener('keydown', onKeyDown);
    state.editor?.destroy?.();
  };
}

export const playgroundView = { render };

function renderSharedBannerHtml(tab) {
  if (!tab?.sharedBy) return '';
  return `
    <div class="pg-shared-banner">
      <span>🔗 Bản code chia sẻ bởi <b>${esc(tab.sharedBy)}</b> — Bạn có thể chạy thử và chỉnh sửa tự do trên máy của mình.</span>
    </div>
  `;
}

function renderTabsHtml(tabs, activeId) {
  return tabs
    .map((tab) => {
      const isActive = tab.id === activeId;
      return `
        <button type="button" class="pg-tab ${isActive ? 'on' : ''}" data-tab-id="${esc(tab.id)}" data-lang="${esc(tab.lang)}" role="tab" aria-selected="${isActive}">
          <span class="pg-tab-dot"></span>
          <span class="pg-tab-name" title="${esc(tab.name)}">${esc(tab.name)}</span>
          ${tab.sharedBy ? '<span class="pg-tab-shared-ico" title="Tab từ link chia sẻ">🔗</span>' : ''}
          <span class="pg-tab-close" data-close-tab="${esc(tab.id)}" title="Đóng file">×</span>
        </button>
      `;
    })
    .join('');
}

function renderBatchOutputHtml(result) {
  if (!result) {
    return `
      <div class="pg-empty-state">
        <svg class="pg-empty-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        <div>
          <div style="font-weight:600;color:var(--fg2);margin-bottom:4px">Chưa có kết quả chạy</div>
          <div style="font-size:12.5px">Dán dữ liệu test vào ô Đầu vào ở trên rồi nhấn <b>Chạy code</b> (<kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">Ctrl + Enter</kbd> / <kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">F9</kbd>)</div>
        </div>
      </div>
    `;
  }

  if (result.error) {
    return `<div class="pg-console-pre has-error">${esc(result.error)}</div>`;
  }

  if (result.verdict === 'CE') {
    return compileErrorsHtml(result.compile_log);
  }

  const ok = result.verdict === 'OK';
  const outText = result.output || '';
  const truncatedNote = result.truncated ? '\n<span class="faint">… (đã cắt bớt vì vượt quá giới hạn 4KB)</span>' : '';

  if (!outText.trim() && ok) {
    return `
      <div class="celog-wrap">
        <pre class="pg-console-pre" tabindex="0"><span class="faint">(Chương trình đã thực thi thành công nhưng không in gì ra màn hình)</span></pre>
      </div>
    `;
  }

  return `
    <div class="celog-wrap">
      <pre class="pg-console-pre ${ok ? '' : 'has-error'}" tabindex="0">${esc(outText)}${truncatedNote}</pre>
    </div>
  `;
}
