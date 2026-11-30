import { explainHtml, parseGccLog } from './gcc-explain.js?v=8f6c1555';

/* Trình soạn code đa ngôn ngữ (C / C++ / Python) dùng CodeMirror 6 (đóng gói sẵn ở /vendor/codemirror.js).
 * Nếu không tải được thư viện thì dùng textarea đơn giản để vẫn làm bài được. */
export function normEditorLang(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'cpp14' || s === 'c++14') return 'cpp14';
  if (s === 'cpp20' || s === 'c++20') return 'cpp20';
  if (s === 'cpp' || s === 'cpp17' || s === 'c++' || s === 'c++17') return 'cpp';
  if (s === 'pypy' || s === 'pypy3') return 'pypy3';
  if (s === 'py' || s === 'py3' || s === 'python' || s === 'python3') return 'py';
  if (s === 'js' || s === 'javascript' || s === 'node' || s === 'nodejs') return 'js';
  return 'c';
}

export const isPythonLang = (lang) => {
  const l = normEditorLang(lang);
  return l === 'py' || l === 'pypy3';
};

export const isCLikeLang = (lang) => {
  const l = normEditorLang(lang);
  return l === 'c' || l === 'cpp14' || l === 'cpp' || l === 'cpp20';
};

export function editorAriaLabel(lang) {
  const l = normEditorLang(lang);
  if (l === 'py') return 'Trình soạn code Python 3';
  if (l === 'pypy3') return 'Trình soạn code PyPy 3';
  if (l === 'js') return 'Trình soạn code JavaScript';
  if (l === 'cpp14') return 'Trình soạn code C++14';
  if (l === 'cpp20') return 'Trình soạn code C++20';
  if (l === 'cpp') return 'Trình soạn code C++';
  return 'Trình soạn code C';
}

export function editorConfigForLang(lang) {
  const normalized = normEditorLang(lang);
  const py = isPythonLang(normalized);
  const cLike = isCLikeLang(normalized);
  return {
    lang: normalized,
    isPython: py,
    useCSnippets: cLike,
    useGccLiveLint: cLike,
    ariaLabel: editorAriaLabel(normalized),
  };
}
const KEYWORDS = 'auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL'.split(' ');
const LIB = {
  'stdio.h': 'printf scanf puts gets fgets fputs putchar getchar fopen fclose fprintf fscanf fread fwrite fseek ftell rewind feof sprintf sscanf',
  'string.h': 'strlen strcpy strncpy strcat strncat strcmp strncmp strchr strrchr strstr strtok strcspn memset memcpy memmove',
  'stdlib.h': 'malloc calloc realloc free qsort abs llabs atoi atoll atof exit rand srand',
  'math.h': 'sqrt pow fabs floor ceil round log log10 sin cos',
  'ctype.h': 'isalpha isdigit isalnum isspace isupper islower toupper tolower',
};
const FONT_KEY = 'mj-editor-font';
const ASSIST_KEY = 'mj-editor-assist';

const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* Log gcc → diagnostics của CodeMirror, kèm giải thích tiếng Việt trong tooltip. */
function gccDiagnostics(log, doc) {
  return parseGccLog(log)
    .filter((e) => e.line > 0)
    .map((e) => {
      const line = doc.line(Math.min(Math.max(1, e.line), doc.lines));
      let from = Math.min(line.from + Math.max(0, e.col - 1), line.to);
      let to = Math.min(doc.length, from + ((line.text.slice(from - line.from).match(/^[\w.]+/) || [''])[0].length || 1));
      /* "expected ';' before X": gcc chỉ vào token sau, còn chỗ thiếu ; là cuối đoạn code phía trước. */
      /* gcc có thể viết "expected ';' before" hoặc "expected ',' or ';' before". */
      if (/expected (?:'[^']*' or )*';' before/.test(e.message.replace(/[‘’]/g, "'"))) {
        const before = doc.sliceString(0, from).replace(/\s+$/, '');
        if (before.length) (to = before.length), (from = before.length - 1);
      }
      return {
        from,
        to: Math.max(to, from),
        severity: e.severity,
        message: e.explain || e.message,
        renderMessage: () => {
          const el = document.createElement('div');
          el.className = 'cm-diag-vi';
          el.innerHTML = e.explain ? `<div>${explainHtml(e.explain, escHtml)}</div><small>gcc: ${escHtml(e.message)}</small>` : `<div>${escHtml(e.message)}</div>`;
          return el;
        },
      };
    });
}

async function loadCodeMirror() {
  try {
    return await import('../vendor/codemirror.js');
  } catch {
    return null;
  }
}

function plainEditor(container, { value = '', lang = 'c', onChange, onSubmit, onRun }) {
  let curLang = normEditorLang(lang);
  container.innerHTML = `<textarea class="code-plain" spellcheck="false" wrap="off" aria-label="${escHtml(editorAriaLabel(curLang))}"></textarea>`;
  const ta = container.firstElementChild || container.querySelector?.('textarea');
  ta.value = value ?? '';
  ta.addEventListener('input', () => onChange?.(ta.value));
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') return e.preventDefault(), onSubmit?.();
    if ((e.ctrlKey || e.metaKey) && e.key === "'") return e.preventDefault(), onRun?.();
  });
  return {
    get value() {
      return ta.value;
    },
    set value(v) {
      ta.value = v;
      onChange?.(v);
    },
    get lang() {
      return curLang;
    },
    setLang(nextLang) {
      curLang = normEditorLang(nextLang);
      ta.setAttribute('aria-label', editorAriaLabel(curLang));
    },
    recheck() {},
    focus: () => ta.focus(),
    showDiagnostics() {},
    zoom() {},
    assist: false,
    setAssist() {},
    gotoLine() {
      ta.focus();
    },
    destroy() {},
  };
}

export async function mountEditor(container, { value = '', lang = 'c', onChange, onSubmit, onRun, onCursor, onCheck, onLint } = {}) {
  let curLang = normEditorLang(lang);
  const CM = typeof document !== 'undefined' && typeof document.createRange === 'function' ? await loadCodeMirror() : null;
  if (!CM) return plainEditor(container, { value, lang: curLang, onChange, onSubmit, onRun });
  const { EditorView, EditorState, Compartment, cpp, keymap, indentWithTab, indentUnit, HighlightStyle, syntaxHighlighting, StreamLanguage, tags: t, setDiagnostics, lintGutter, linter, autocompletion, completeAnyWord, snippetCompletion } = CM;
  /* Như basicSetup của CodeMirror nhưng tách riêng gợi ý code để bật/tắt được. */
  const coreSetup = [
    CM.lineNumbers(), CM.highlightActiveLineGutter(), CM.highlightSpecialChars(), CM.history(), CM.foldGutter(),
    CM.drawSelection(), CM.dropCursor(), EditorState.allowMultipleSelections.of(true), CM.indentOnInput(),
    CM.bracketMatching(), CM.closeBrackets(), CM.rectangularSelection(), CM.crosshairCursor(),
    CM.highlightActiveLine(), CM.highlightSelectionMatches(),
    keymap.of([...CM.closeBracketsKeymap, ...CM.defaultKeymap, ...CM.searchKeymap, ...CM.historyKeymap, ...CM.foldKeymap, ...CM.completionKeymap, ...CM.lintKeymap]),
  ];
  const report = (diags) => {
    onLint?.({ errors: diags.filter((d) => d.severity === 'error').length, warnings: diags.filter((d) => d.severity === 'warning').length });
    return diags;
  };
  /* Kiểm tra cú pháp trên server sau khi ngừng gõ 2,5 giây (chỉ áp dụng cho C/C++; Python/PyPy3 không chạy GCC live lint).
   * Lỗi ở dòng đang có con trỏ (đang gõ dở) tạm ẩn, rời dòng đó mới hiện. */
  let lastCheck = { src: null, log: null };
  const liveCheck = onCheck
    ? linter(
        async (view) => {
          if (isPythonLang(curLang)) return report([]);
          const src = view.state.doc.toString();
          if (!src.trim()) return report([]);
          let log = lastCheck.src === src ? lastCheck.log : null;
          if (log == null) {
            onLint?.({ checking: true });
            log = await onCheck(src);
            if (isPythonLang(curLang)) return report([]);
            if (log == null) return (onLint?.({ offline: true }), []);
            lastCheck = { src, log };
          }
          if (view.state.doc.toString() !== src) return [];
          const typingLine = view.state.doc.lineAt(view.state.selection.main.head).number;
          const diags = gccDiagnostics(log, view.state.doc).filter(
            (d) => !(d.severity === 'error' && view.state.doc.lineAt(d.from).number === typingLine),
          );
          return report(diags);
        },
        { delay: 2500, needsRefresh: (update) => update.selectionSet && !update.docChanged },
      )
    : [];

  const snippets = [
    snippetCompletion('#include <${stdio.h}>', { label: '#include', detail: 'thư viện', type: 'keyword' }),
    snippetCompletion('int main(void) {\n\t${}\n\treturn 0;\n}', { label: 'main', detail: 'hàm main', type: 'function' }),
    snippetCompletion('for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}', { label: 'for', detail: 'vòng lặp', type: 'keyword' }),
    snippetCompletion('while (${điều_kiện}) {\n\t${}\n}', { label: 'while', detail: 'vòng lặp', type: 'keyword' }),
    snippetCompletion('if (${điều_kiện}) {\n\t${}\n}', { label: 'if', detail: 'rẽ nhánh', type: 'keyword' }),
    snippetCompletion('printf("${%d}\\n", ${x});', { label: 'printf', detail: 'stdio.h', type: 'function' }),
    snippetCompletion('scanf("${%d}", &${x});', { label: 'scanf', detail: 'stdio.h', type: 'function' }),
    snippetCompletion('typedef struct {\n\t${}\n} ${Ten};', { label: 'typedef struct', detail: 'cấu trúc', type: 'keyword' }),
  ];
  const words = [
    ...KEYWORDS.map((label) => ({ label, type: 'keyword' })),
    ...Object.entries(LIB).flatMap(([h, list]) => list.split(' ').map((label) => ({ label, type: 'function', detail: h }))),
  ].filter((w) => !snippets.some((s) => s.label === w.label));
  const cSource = (ctx) => {
    const word = ctx.matchBefore(/#?\w*/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    return { from: word.from, options: [...snippets, ...words], validFor: /^#?\w*$/ };
  };

  const highlight = HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.modifier, t.operatorKeyword], color: 'var(--skw)' },
    { tag: [t.typeName, t.standard(t.typeName)], color: 'var(--sty)' },
    { tag: [t.string, t.character], color: 'var(--sst)' },
    { tag: [t.number, t.bool, t.null], color: 'var(--snu)' },
    { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--scm)', fontStyle: 'italic' },
    { tag: [t.processingInstruction, t.meta], color: 'var(--sp)' },
    { tag: [t.function(t.variableName), t.function(t.definition(t.variableName))], color: 'var(--sfn)' },
  ]);
  const theme = EditorView.theme({
    '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)' },
    '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.6' },
    '.cm-content': { caretColor: 'var(--fg)', padding: '10px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--fg)', borderLeftWidth: '2px' },
    '.cm-gutters': { backgroundColor: 'var(--bg)', color: 'var(--fg3)', border: 'none', borderRight: '1px solid var(--line)' },
    '.cm-activeLineGutter': { backgroundColor: 'var(--bg3)', color: 'var(--fg)' },
    '.cm-activeLine': { backgroundColor: 'color-mix(in oklch, var(--bg3) 55%, transparent)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in oklch, var(--ring) 32%, transparent) !important' },
    '.cm-selectionMatch': { backgroundColor: 'color-mix(in oklch, var(--ring) 16%, transparent)' },
    '&.cm-focused .cm-matchingBracket': { backgroundColor: 'color-mix(in oklch, var(--ac) 25%, transparent)', outline: 'none' },
    '.cm-tooltip': { backgroundColor: 'var(--bg2)', border: '1px solid var(--line2)', borderRadius: '8px', boxShadow: 'var(--shadow)', overflow: 'hidden' },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--bg3)', color: 'var(--fg)' },
    '.cm-completionDetail': { color: 'var(--fg3)', fontStyle: 'normal', marginLeft: '10px' },
    '.cm-panels': { backgroundColor: 'var(--bg2)', color: 'var(--fg)', borderTop: '1px solid var(--line)' },
    '.cm-panel input, .cm-panel button': { font: 'inherit', fontSize: '13px' },
    '.cm-textfield': { backgroundColor: 'var(--bg)', border: '1px solid var(--line2)', borderRadius: '6px', color: 'var(--fg)' },
    '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--bg3)', border: '1px solid var(--line2)', borderRadius: '6px', color: 'var(--fg)' },
    '.cm-foldPlaceholder': { backgroundColor: 'var(--bg3)', border: 'none', color: 'var(--fg2)' },
    '.cm-diagnostic-error': { borderLeftColor: 'var(--wa)' },
    '.cm-diagnostic-warning': { borderLeftColor: 'var(--tle)' },
    /* Dành sẵn chỗ cho cột đánh dấu lỗi, để con trỏ không bị nhảy khi lỗi vừa xuất hiện. */
    '.cm-gutter.cm-lint-marker-gutter': { minWidth: '18px', width: '18px' },
    '.cm-lint-marker': { width: '14px', height: '14px', margin: '2px' },
    /* Dấu lỗi: hình tròn đỏ. Cảnh báo: tam giác vàng. */
    '.cm-lint-marker-error': { backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><circle cx='8' cy='8' r='7' fill='%23e5484d'/><path d='M5 5l6 6M11 5l-6 6' stroke='white' stroke-width='2' fill='none'/></svg>")`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', content: '""', display: 'block' },
    '.cm-lint-marker-warning': { backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path d='M8 1 L15 14 L1 14 Z' fill='%23f5a623' stroke='%23b67b00' stroke-width='0.5'/><path d='M8 6 L8 10' stroke='white' stroke-width='2' stroke-linecap='round'/><circle cx='8' cy='12' r='1' fill='white'/></svg>")`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', content: '""', display: 'block' },
    /* Gạch chân răng cưa cho đoạn code bị lỗi/cảnh báo. */
    '.cm-lintRange-error': { backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 6 3' width='6' height='3'><path d='M0 3 L1.5 1 L3 3 L4.5 1 L6 3' fill='none' stroke='%23e5484d' stroke-width='1'/></svg>")`, backgroundRepeat: 'repeat-x', backgroundPosition: 'bottom', paddingBottom: '2px' },
    '.cm-lintRange-warning': { backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 6 3' width='6' height='3'><path d='M0 3 L1.5 1 L3 3 L4.5 1 L6 3' fill='none' stroke='%23f5a623' stroke-width='1'/></svg>")`, backgroundRepeat: 'repeat-x', backgroundPosition: 'bottom', paddingBottom: '2px' },
  });

  let size = 14;
  let assist = false;
  try {
    size = Number(localStorage.getItem(FONT_KEY)) || 14;
    assist = localStorage.getItem(ASSIST_KEY) === '1';
  } catch {}
  const PY_KW = new Set('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
  const PY_BOOL = new Set(['True', 'False', 'None']);
  const PY_BUILTIN = new Set('abs all any bin bool chr dict dir divmod enumerate eval exec filter float format frozenset getattr globals hasattr hash help hex id input int isinstance issubclass iter len list locals map max min next object oct open ord pow print property range repr reversed round set setattr slice sorted str sum super tuple type vars zip __name__ __main__'.split(' '));
  const pyStream = StreamLanguage
    ? StreamLanguage.define({
        startState: () => ({ triple: null }),
        token(stream, state) {
          if (state.triple) {
            while (!stream.eol()) {
              if (stream.match(state.triple)) {
                state.triple = null;
                return 'string';
              }
              stream.next();
            }
            return 'string';
          }
          if (stream.eatSpace()) return null;
          if (stream.peek() === '#') {
            stream.skipToEnd();
            return 'comment';
          }
          if (stream.match(/^[fFrRbBuU]{0,2}("""|''')/)) {
            state.triple = stream.current().slice(-3);
            return 'string';
          }
          if (stream.match(/^[fFrRbBuU]{0,2}("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/)) {
            return 'string';
          }
          if (stream.match(/^@\w+/)) return 'meta';
          if (stream.match(/^0[xXoObB][\da-fA-F_]+/) || stream.match(/^\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?[\d_]+)?j?/)) {
            return 'number';
          }
          if (stream.match(/^[A-Za-z_]\w*/)) {
            const w = stream.current();
            if (PY_KW.has(w)) return 'keyword';
            if (PY_BOOL.has(w)) return 'bool';
            if (PY_BUILTIN.has(w)) return 'typeName';
            return 'variableName';
          }
          stream.next();
          return null;
        },
      })
    : [];

  const JS_KW = new Set('async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield'.split(' '));
  const JS_BOOL = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
  const JS_BUILTIN = new Set('Array BigInt Boolean console Date Error JSON Map Math Number Object parseFloat parseInt Promise RegExp Set String Symbol process require'.split(' '));
  const jsStream = StreamLanguage
    ? StreamLanguage.define({
        startState: () => ({ blockComment: false }),
        token(stream, state) {
          if (state.blockComment) {
            while (!stream.eol()) {
              if (stream.match('*/')) {
                state.blockComment = false;
                return 'comment';
              }
              stream.next();
            }
            return 'comment';
          }
          if (stream.eatSpace()) return null;
          if (stream.match('//')) {
            stream.skipToEnd();
            return 'comment';
          }
          if (stream.match('/*')) {
            state.blockComment = true;
            return 'comment';
          }
          if (stream.match(/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/)) {
            return 'string';
          }
          if (stream.match(/^0[xXoObB][\da-fA-F_]+n?/) || stream.match(/^\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?[\d_]+)?n?/)) {
            return 'number';
          }
          if (stream.match(/^[A-Za-z_$][\w$]*/)) {
            const w = stream.current();
            if (JS_KW.has(w)) return 'keyword';
            if (JS_BOOL.has(w)) return 'bool';
            if (JS_BUILTIN.has(w)) return 'typeName';
            return 'variableName';
          }
          stream.next();
          return null;
        },
      })
    : [];

  const langConf = new Compartment();
  const langExt = (l) => (isPythonLang(l) ? pyStream : normEditorLang(l) === 'js' ? jsStream : cpp());
  const lintConf = new Compartment();
  const liveCheckExt = (l) => (!onCheck || !isCLikeLang(l) ? [] : liveCheck);
  const attrConf = new Compartment();
  const attrExt = (l) => EditorView.contentAttributes.of({ 'aria-label': editorAriaLabel(l) });
  const assistConf = new Compartment();
  const assistExt = (on, l = curLang) => {
    if (!on) return [];
    return autocompletion({ override: !isCLikeLang(l) ? [completeAnyWord] : [cSource, completeAnyWord], icons: false });
  };
  const fontConf = new Compartment();
  const fontTheme = (px) => EditorView.theme({ '.cm-scroller': { fontSize: `${px}px` } });

  container.innerHTML = '';
  const view = new EditorView({
    parent: container,
    state: EditorState.create({
      doc: value,
      extensions: [
        /* Đặt trước coreSetup để được ưu tiên: defaultKeymap gán sẵn Ctrl+Enter = chèn dòng trống. */
        keymap.of([
          { key: 'Mod-Enter', run: () => (onSubmit?.(), true) },
          { key: "Mod-'", run: () => (onRun?.(), true) },
          { key: 'Mod-s', run: () => true, preventDefault: true },
          indentWithTab,
        ]),
        coreSetup,
        langConf.of(langExt(curLang)),
        indentUnit.of('    '),
        EditorState.tabSize.of(4),
        assistConf.of(assistExt(assist, curLang)),
        lintGutter(),
        lintConf.of(liveCheckExt(curLang)),
        syntaxHighlighting(highlight),
        theme,
        fontConf.of(fontTheme(size)),
        attrConf.of(attrExt(curLang)),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange?.(u.state.doc.toString());
          if (onCursor && (u.docChanged || u.selectionSet)) {
            const head = u.state.selection.main.head;
            const line = u.state.doc.lineAt(head);
            onCursor({ line: line.number, col: head - line.from + 1, lines: u.state.doc.lines });
          }
        }),
      ],
    }),
  });
  onCursor?.({ line: 1, col: 1, lines: view.state.doc.lines });

  return {
    get value() {
      return view.state.doc.toString();
    },
    set value(v) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } });
      view.dispatch(setDiagnostics(view.state, []));
    },
    get lang() {
      return curLang;
    },
    setLang(nextLang) {
      curLang = normEditorLang(nextLang);
      lastCheck = { src: null, log: null };
      if (isPythonLang(curLang)) report([]);
      view.dispatch(setDiagnostics(view.state, []));
      view.dispatch({
        effects: [
          langConf.reconfigure(langExt(curLang)),
          lintConf.reconfigure(liveCheckExt(curLang)),
          assistConf.reconfigure(assistExt(assist, curLang)),
          attrConf.reconfigure(attrExt(curLang)),
        ],
      });
    },
    recheck() {
      lastCheck = { src: null, log: null };
      if (isPythonLang(curLang)) {
        report([]);
        view.dispatch(setDiagnostics(view.state, []));
        return;
      }
      view.dispatch({ effects: lintConf.reconfigure(liveCheckExt(curLang)) });
    },
    focus: () => view.focus(),
    /* Đánh dấu lỗi/cảnh báo gcc ngay trên dòng code; trả về số lỗi tìm được. */
    showDiagnostics(log) {
      if (isPythonLang(curLang)) {
        report([]);
        view.dispatch(setDiagnostics(view.state, []));
        return 0;
      }
      const diags = report(gccDiagnostics(log, view.state.doc));
      view.dispatch(setDiagnostics(view.state, diags));
      const first = diags.find((d) => d.severity === 'error') || diags[0];
      if (first) view.dispatch({ selection: { anchor: first.from }, scrollIntoView: true });
      return diags.length;
    },
    /* Bật/tắt gợi ý code (từ khóa, hàm thư viện, khung mẫu). Mặc định tắt để người mới tự gõ. */
    get assist() {
      return assist;
    },
    setAssist(on) {
      assist = Boolean(on);
      view.dispatch({ effects: assistConf.reconfigure(assistExt(assist, curLang)) });
      try {
        localStorage.setItem(ASSIST_KEY, assist ? '1' : '0');
      } catch {}
    },
    gotoLine(n) {
      const line = view.state.doc.line(Math.min(Math.max(1, n), view.state.doc.lines));
      view.dispatch({ selection: { anchor: line.from + (line.text.length - line.text.trimStart().length) }, scrollIntoView: true });
      view.focus();
    },
    zoom(delta) {
      size = Math.min(22, Math.max(11, size + delta));
      view.dispatch({ effects: fontConf.reconfigure(fontTheme(size)) });
      try {
        localStorage.setItem(FONT_KEY, String(size));
      } catch {}
    },
    destroy: () => view.destroy(),
  };
}
