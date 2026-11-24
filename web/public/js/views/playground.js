import { api } from '../api.js?v=548eb69b';
import { mountEditor } from '../editor.js?v=0a718685';
import { esc, SHIMMER, SPINNER, toast, verdictLabel, verdictVar } from '../ui.js?v=b772bd8a';
import { compileErrorsHtml } from './problem-result.js?v=cd4e9594';

const STORAGE_TABS_KEY = 'mj_playground_tabs_v2';
const STORAGE_ACTIVE_KEY = 'mj_playground_active_tab_v2';
const STORAGE_SPLIT_W = 'mj_playground_split_w';
const STORAGE_IO_H = 'mj_playground_io_h';

const TEMPLATES = {
  c: '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, World!\\n");\n    return 0;\n}\n',
  cpp: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(NULL);\n    cout << "Hello, World!" << "\\n";\n    return 0;\n}\n',
  cpp14: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    ios_base::sync_with_stdio(false);\n    cin.tie(NULL);\n    cout << "Hello, World!" << "\\n";\n    return 0;\n}\n',
  py: '# Viết code Python tại đây\ndef main():\n    print("Hello, World!")\n\nif __name__ == "__main__":\n    main()\n',
  pypy3: '# Viết code PyPy 3 tại đây\ndef main():\n    print("Hello, World!")\n\nif __name__ == "__main__":\n    main()\n',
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

function defaultTab(id = 'tab_1', lang = 'c') {
  const ext = LANG_EXTS[lang] || 'c';
  return {
    id,
    name: `main.${ext}`,
    lang,
    code: TEMPLATES[lang] || TEMPLATES.c,
    input: '',
    result: null,
  };
}

function loadTabs() {
  try {
    const raw = localStorage.getItem(STORAGE_TABS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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

    const state = {
      alive: true,
      tabs,
      activeTabId,
      allowedLangs,
      running: false,
      editor: null,
    };

    const getActiveTab = () => state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0];

    const curTab = getActiveTab();
    if (!allowedLangs.includes(curTab.lang)) {
      curTab.lang = allowedLangs[0];
    }

    // Set saved layout dimensions
    const savedSplitW = localStorage.getItem(STORAGE_SPLIT_W);
    const savedIoH = localStorage.getItem(STORAGE_IO_H);
    const initialSplitStyle = savedSplitW ? `--pg-left-w:${savedSplitW};` : '';
    const initialIoStyle = savedIoH ? `--pg-input-h:${savedIoH};` : '';

    ctx.view.innerHTML = `
      <div class="pg-page" style="${initialSplitStyle}${initialIoStyle}">
        <div class="pg-split" data-pg-split>
          <!-- Cột trái: Code Editor & Controls -->
          <section class="pg-editor-pane" aria-label="Trình soạn thảo mã nguồn">
            <!-- Tab bar -->
            <div class="pg-tabs-bar">
              <div class="pg-tabs-list" data-tabs-list role="tablist">
                ${renderTabsHtml(state.tabs, state.activeTabId)}
              </div>
              <button type="button" class="pg-tab-add" data-add-tab title="Mở thêm file mới">+</button>
            </div>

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

          <!-- Cột phải: Input & Output -->
          <section class="pg-io-pane" aria-label="Dữ liệu vào và Kết quả chạy">
            <!-- Khung Input (stdin) -->
            <div class="pg-input-box">
              <div class="pg-panel-head">
                <div class="pg-panel-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
                  <span>Đầu vào (Standard Input / stdin)</span>
                </div>
                <div class="pg-panel-actions">
                  <button type="button" class="btn-ghost-sm" data-clear-input title="Xóa toàn bộ nội dung input">Xóa</button>
                </div>
              </div>
              <textarea class="pg-stdin" data-pg-stdin placeholder="Nhập dữ liệu đầu vào (stdin) tại đây nếu chương trình có lệnh đọc dữ liệu (scanf, cin, input…)" spellcheck="false" wrap="off">${esc(curTab.input || '')}</textarea>
            </div>

            <!-- Divider ngang giữa Input và Output -->
            <div class="pg-row-sep" data-row-sep role="separator" aria-orientation="horizontal" aria-label="Kéo để chỉnh độ cao Input và Output" tabindex="0"></div>

            <!-- Khung Output (stdout / logs) -->
            <div class="pg-output-box">
              <div class="pg-panel-head">
                <div class="pg-panel-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  <span>Kết quả xuất (Console / stdout)</span>
                  <span data-pg-verdict></span>
                </div>
                <div class="pg-panel-actions">
                  <span class="pg-meta-badge" data-pg-meta></span>
                  <button type="button" class="btn-ghost-sm" data-copy-output title="Sao chép kết quả xuất">Sao chép</button>
                  <button type="button" class="btn-ghost-sm" data-clear-output title="Xóa kết quả màn hình">Xóa</button>
                </div>
              </div>
              <div class="pg-output-content" data-pg-output>
                ${renderOutputHtml(curTab.result)}
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    const $ = (sel) => ctx.view.querySelector(sel);
    const stdinEl = $('[data-pg-stdin]');
    const outputEl = $('[data-pg-output]');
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
          const r = await api('/api/check', { method: 'POST', body: { source: src, lang: tab.lang } });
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

    // Synchronize Input change & Ctrl+Enter shortcut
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

    // Run Code Handler
    async function runCode() {
      if (state.running) return;
      const tab = getActiveTab();
      const source = state.editor.value;
      if (!source.trim()) return toast('Mã nguồn đang trống');

      state.running = true;
      runBtn.disabled = true;
      runBtn.innerHTML = `${SPINNER}<span>Đang chạy…</span>`;

      outputEl.innerHTML = `<div class="judging"><div class="judging-line">${SPINNER}<span>Đang biên dịch và thực thi trong sandbox…</span></div>${SHIMMER}</div>`;
      verdictEl.innerHTML = '';
      metaEl.textContent = '';

      try {
        const input = stdinEl.value || '';
        const res = await api('/api/run', {
          method: 'POST',
          body: {
            source,
            input,
            lang: tab.lang,
          },
        });

        if (!state.alive) return;
        tab.result = res;
        saveTabs(state.tabs);

        if (res.verdict === 'CE' && res.compile_log) {
          state.editor.showDiagnostics?.(res.compile_log);
        }

        renderResult(res);
      } catch (err) {
        if (!state.alive) return;
        tab.result = { error: err.message };
        saveTabs(state.tabs);
        renderResult(tab.result);
      } finally {
        if (state.alive) {
          state.running = false;
          runBtn.disabled = false;
          runBtn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            <span>Chạy code</span>
            <kbd class="pg-kbd">Ctrl+↵</kbd>
          `;
        }
      }
    }

    function renderResult(res) {
      if (!outputEl) return;
      outputEl.innerHTML = renderOutputHtml(res);

      if (!res) {
        verdictEl.innerHTML = '';
        metaEl.textContent = '';
        return;
      }

      if (res.error) {
        verdictEl.innerHTML = `<b class="vbadge" style="--v:var(--wa)">ERR</b>`;
        metaEl.textContent = '';
        return;
      }

      const ok = res.verdict === 'OK';
      const color = verdictVar(res.verdict);
      verdictEl.innerHTML = `
        <b class="vbadge" style="--v:${color}">${esc(res.verdict)}</b>
        <span style="color:${color};font-size:12.5px;font-weight:600">${esc(verdictLabel(res.verdict))}</span>
      `;

      const metaParts = [];
      if (res.time_ms != null) metaParts.push(`${res.time_ms} ms`);
      if (res.memory_kb != null) metaParts.push(`${res.memory_kb} KB`);
      if (!ok && res.exit_code != null) metaParts.push(`exit ${res.exit_code}`);
      metaEl.textContent = metaParts.join(' · ');
    }

    // Switch Tab
    function switchTab(nextId) {
      if (state.activeTabId === nextId) return;
      // Save current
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

      updateStatus(nextTab.code || '');
      tabsListEl.innerHTML = renderTabsHtml(state.tabs, state.activeTabId);
      renderResult(nextTab.result);
      state.editor.focus();
    }

    // Add Tab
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
      };
      state.tabs.push(newTab);
      saveTabs(state.tabs);
      switchTab(newTab.id);
    }

    // Close Tab
    function closeTab(tabId) {
      if (state.tabs.length <= 1) {
        if (confirm('Khôi phục file này về code mẫu ban đầu?')) {
          const tab = state.tabs[0];
          tab.code = TEMPLATES[tab.lang] || TEMPLATES.c;
          tab.input = '';
          tab.result = null;
          state.editor.value = tab.code;
          stdinEl.value = '';
          renderResult(null);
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

    // Inline Rename Tab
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

    // Event Delegations
    runBtn.addEventListener('click', runCode);

    langSelect.addEventListener('change', () => {
      const newLang = langSelect.value;
      const tab = getActiveTab();
      const oldLang = tab.lang;
      tab.lang = newLang;

      // Auto update extension if matched
      const oldExt = LANG_EXTS[oldLang];
      const newExt = LANG_EXTS[newLang];
      if (oldExt && newExt && tab.name.endsWith(`.${oldExt}`)) {
        tab.name = tab.name.slice(0, -oldExt.length) + newExt;
      }

      // If code was untouched template, upgrade to new language template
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
      saveTabs(state.tabs);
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

        // Auto detect language from file extension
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
      renderResult(null);
    });

    $('[data-copy-output]')?.addEventListener('click', async () => {
      const tab = getActiveTab();
      const text = tab.result?.output ?? (tab.result?.compile_log || '');
      if (!text) return toast('Không có kết quả để sao chép');
      try {
        await navigator.clipboard.writeText(text);
        toast('Đã sao chép kết quả vào clipboard');
      } catch {
        toast('Không thể sao chép kết quả');
      }
    });

    // Handle Goto Line in Compile Errors
    outputEl.addEventListener('click', (e) => {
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

    // Horizontal Separator Dragging (Height Resize between IO)
    const rowSep = $('[data-row-sep]');
    const ioPane = $('.pg-io-pane');
    if (rowSep && ioPane) {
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
        const rect = ioPane.getBoundingClientRect();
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

    // Initial render of existing result
    renderResult(curTab.result);

    // Cleanup when navigating away
    return () => {
      state.alive = false;
      window.removeEventListener('keydown', onKeyDown);
      state.editor?.destroy?.();
    };
}

export const playgroundView = { render };

function renderTabsHtml(tabs, activeId) {
  return tabs
    .map((tab) => {
      const isActive = tab.id === activeId;
      return `
        <button type="button" class="pg-tab ${isActive ? 'on' : ''}" data-tab-id="${esc(tab.id)}" data-lang="${esc(tab.lang)}" role="tab" aria-selected="${isActive}">
          <span class="pg-tab-dot"></span>
          <span class="pg-tab-name" title="${esc(tab.name)}">${esc(tab.name)}</span>
          <span class="pg-tab-close" data-close-tab="${esc(tab.id)}" title="Đóng file">×</span>
        </button>
      `;
    })
    .join('');
}

function renderOutputHtml(result) {
  if (!result) {
    return `
      <div class="pg-empty-state">
        <svg class="pg-empty-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        <div>
          <div style="font-weight:600;color:var(--fg2);margin-bottom:4px">Chưa có kết quả chạy</div>
          <div style="font-size:12.5px">Nhấn <b>Chạy code</b> hoặc bấm phím tắt <kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">Ctrl + Enter</kbd> (hoặc <kbd class="pg-kbd" style="color:var(--fg);background:var(--bg3)">F9</kbd>)</div>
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
