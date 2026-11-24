import crypto from 'node:crypto';
import { Router } from 'express';
import { normalizeLang } from './submission-routes.js';

const MAX_SOURCE_BYTES = 64 * 1024;
const MAX_INPUT_BYTES = 64 * 1024;
export const WAIT_INPUT_MARKER = '__MJ_WAIT_INPUT_7f9a2b__';

/**
 * Wraps source code for Stateless Replay Interactive Terminal mode.
 * Preserves exact user line numbers via `#line 1` (C/C++) or `compile(..., 'main.py', 'exec')` (Python).
 */
export function wrapInteractiveSource(source, lang) {
  const l = normalizeLang(lang);
  if (l === 'py' || l === 'pypy3') {
    const encoded = JSON.stringify(String(source || ''));
    return [
      'import builtins as __b, sys as __s, os as __o',
      'def __mj_wait():',
      '    try:',
      '        __s.stdout.flush()',
      '        __s.stderr.flush()',
      `        __s.stdout.write("${WAIT_INPUT_MARKER}")`,
      '        __s.stdout.flush()',
      '    except Exception:',
      '        pass',
      '    __o._exit(0)',
      'def __mj_input(prompt=""):',
      '    if prompt:',
      '        __s.stdout.write(str(prompt))',
      '        __s.stdout.flush()',
      '    line = __s.stdin.readline()',
      '    if not line:',
      '        __mj_wait()',
      '    return line.rstrip("\\r\\n")',
      '__b.input = __mj_input',
      'try:',
      `    exec(compile(${encoded}, "main.py", "exec"), {"__name__": "__main__", "__file__": "main.py"})`,
      'except EOFError:',
      '    __mj_wait()',
      '',
    ].join('\n');
  }

  if (l === 'cpp' || l === 'cpp14') {
    return [
      '#include <iostream>',
      '#include <streambuf>',
      '#include <cstdio>',
      '#include <cstdarg>',
      '#include <cstdlib>',
      '#include <cstring>',
      'static void __mj_wait_exit(void) {',
      '    std::cout.flush();',
      '    fflush(NULL);',
      `    fputs("${WAIT_INPUT_MARKER}", stdout);`,
      '    fflush(NULL);',
      '    _exit(0);',
      '}',
      'struct __MjCinBuf : std::streambuf {',
      '    int_type underflow() override {',
      '        int c = fgetc(stdin);',
      '        if (c == EOF) __mj_wait_exit();',
      '        ungetc(c, stdin);',
      '        return traits_type::to_int_type(c);',
      '    }',
      '    int_type uflow() override {',
      '        int c = fgetc(stdin);',
      '        if (c == EOF) __mj_wait_exit();',
      '        return traits_type::to_int_type(c);',
      '    }',
      '};',
      'static __MjCinBuf __mj_cin_buf;',
      '__attribute__((constructor)) static void __mj_init_buf(void) {',
      '    setvbuf(stdout, NULL, _IONBF, 0);',
      '    setvbuf(stderr, NULL, _IONBF, 0);',
      '    std::cin.rdbuf(&__mj_cin_buf);',
      '}',
      'static int __mj_scanf(const char *fmt, ...) {',
      '    std::cout.flush();',
      '    char clean[512];',
      '    size_t n = strlen(fmt);',
      '    if (n >= sizeof(clean)) n = sizeof(clean) - 1;',
      '    memcpy(clean, fmt, n);',
      '    while (n > 0 && (clean[n - 1] == \' \' || clean[n - 1] == \'\\t\' || clean[n - 1] == \'\\n\' || clean[n - 1] == \'\\r\')) n--;',
      '    clean[n] = \'\\0\';',
      '    va_list ap;',
      '    va_start(ap, fmt);',
      '    int r = vfscanf(stdin, clean, ap);',
      '    va_end(ap);',
      '    if (r == EOF || feof(stdin)) __mj_wait_exit();',
      '    return r;',
      '}',
      'static int __mj_getchar(void) {',
      '    std::cout.flush();',
      '    int c = fgetc(stdin);',
      '    if (c == EOF) __mj_wait_exit();',
      '    return c;',
      '}',
      'static char *__mj_fgets(char *s, int size, FILE *stream) {',
      '    std::cout.flush();',
      '    char *r = fgets(s, size, stream);',
      '    if (!r && stream == stdin && feof(stdin)) __mj_wait_exit();',
      '    return r;',
      '}',
      '#undef scanf',
      '#undef getchar',
      '#undef fgets',
      '#define scanf __mj_scanf',
      '#define getchar __mj_getchar',
      '#define fgets __mj_fgets',
      '#line 1 "main.cpp"',
      source,
    ].join('\n');
  }

  // Default: C (C11)
  return [
    '#include <stdio.h>',
    '#include <stdarg.h>',
    '#include <stdlib.h>',
    '#include <string.h>',
    '__attribute__((constructor)) static void __mj_init_buf(void) {',
    '    setvbuf(stdout, NULL, _IONBF, 0);',
    '    setvbuf(stderr, NULL, _IONBF, 0);',
    '}',
    'static void __mj_wait_exit(void) {',
    '    fflush(NULL);',
    `    fputs("${WAIT_INPUT_MARKER}", stdout);`,
    '    fflush(NULL);',
    '    _exit(0);',
    '}',
    'static int __mj_scanf(const char *fmt, ...) {',
    '    char clean[512];',
    '    size_t n = strlen(fmt);',
    '    if (n >= sizeof(clean)) n = sizeof(clean) - 1;',
    '    memcpy(clean, fmt, n);',
    '    while (n > 0 && (clean[n - 1] == \' \' || clean[n - 1] == \'\\t\' || clean[n - 1] == \'\\n\' || clean[n - 1] == \'\\r\')) n--;',
    '    clean[n] = \'\\0\';',
    '    va_list ap;',
    '    va_start(ap, fmt);',
    '    int r = vfscanf(stdin, clean, ap);',
    '    va_end(ap);',
    '    if (r == EOF || feof(stdin)) __mj_wait_exit();',
    '    return r;',
    '}',
    'static int __mj_getchar(void) {',
    '    int c = fgetc(stdin);',
    '    if (c == EOF) __mj_wait_exit();',
    '    return c;',
    '}',
    'static char *__mj_fgets(char *s, int size, FILE *stream) {',
    '    char *r = fgets(s, size, stream);',
    '    if (!r && stream == stdin && feof(stdin)) __mj_wait_exit();',
    '    return r;',
    '}',
    '#undef scanf',
    '#undef getchar',
    '#undef fgets',
    '#define scanf __mj_scanf',
    '#define getchar __mj_getchar',
    '#define fgets __mj_fgets',
    '#line 1 "main.c"',
    source,
  ].join('\n');
}

export function stripWaitMarker(rawOutput = '') {
  const str = String(rawOutput ?? '').replace(/\r\n/g, '\n');
  const idx = str.indexOf(WAIT_INPUT_MARKER);
  if (idx === -1) {
    return { output: str, waitingInput: false };
  }
  return {
    output: str.slice(0, idx),
    waitingInput: true,
  };
}

export function playgroundRoutes({ db, judge, settings, runLimit, checkLimit }) {
  const r = Router();

  const insertShare = db.prepare(`
    INSERT INTO playground_shares (id, user_id, title, lang, source, input, output_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const findShare = db.prepare(`
    SELECT s.id, s.user_id, s.title, s.lang, s.source, s.input, s.output_json, s.created_at,
           u.username AS author_username, u.full_name AS author_full_name, u.avatar AS author_avatar
    FROM playground_shares s
    LEFT JOIN users u ON u.id = s.user_id
    WHERE s.id = ?
  `);
  const checkAcceptedFriend = db.prepare(`
    SELECT 1 FROM friendships
    WHERE status = 'accepted'
      AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
  `);
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, actor_id, ref_id, title, body, link_hash, read_at, created_at)
    VALUES (?, 'playground_share', ?, ?, ?, ?, ?, NULL, ?)
  `);

  /* Kiểm tra cú pháp trực tiếp trên trang Code Online (mở cho cả khách lẫn người đã đăng nhập) */
  r.post('/playground/check', checkLimit, async (req, res) => {
    const { source, lang: rawLang } = req.body ?? {};
    if (typeof source !== 'string' || Buffer.byteLength(source) > MAX_SOURCE_BYTES) {
      return res.status(400).json({ error: 'Mã nguồn không hợp lệ' });
    }
    if (!judge.check) return res.json({ ok: true, log: '' });
    const allowed = settings?.allowedLangs?.length ? settings.allowedLangs : ['c', 'cpp', 'py'];
    const requested = normalizeLang(rawLang);
    const lang = allowed.includes(requested) ? requested : (allowed[0] || 'c');
    try {
      const { ok, log } = await judge.check(source, lang);
      res.json({ ok: Boolean(ok), log: log || '' });
    } catch {
      res.json({ ok: false, log: '', busy: true });
    }
  });

  /* Thực thi code trên trang Code Online (hỗ trợ cả chế độ Terminal tương tác Stateless Replay và Batch Input) */
  r.post('/playground/run', runLimit, async (req, res) => {
    const { source, input = '', lang: rawLang, interactive = false } = req.body ?? {};
    if (typeof source !== 'string' || !source.trim()) {
      return res.status(400).json({ error: 'Mã nguồn trống' });
    }
    if (Buffer.byteLength(source) > MAX_SOURCE_BYTES) {
      return res.status(400).json({ error: 'Mã nguồn tối đa 64KB' });
    }
    if (typeof input !== 'string' || Buffer.byteLength(input) > MAX_INPUT_BYTES) {
      return res.status(400).json({ error: 'Input tối đa 64KB' });
    }

    const allowed = settings?.allowedLangs?.length ? settings.allowedLangs : ['c', 'cpp', 'py'];
    const requested = normalizeLang(rawLang);
    const lang = allowed.includes(requested) ? requested : 'c';

    const effectiveSource = interactive ? wrapInteractiveSource(source, lang) : source;
    const normalizedInput = input === '' ? '' : (input.endsWith('\n') ? input : `${input}\n`);

    try {
      const result = await judge.run(effectiveSource, normalizedInput, 2000, 256, lang);
      if (interactive && result && typeof result.output === 'string') {
        const { output, waitingInput } = stripWaitMarker(result.output);
        return res.json({
          ...result,
          output,
          waitingInput,
        });
      }
      res.json({ ...result, waitingInput: false });
    } catch (e) {
      console.error('Playground run failed:', e);
      res.status(503).json({ error: 'Hệ thống chấm đang bận, thử lại sau ít giây' });
    }
  });

  /* Tạo link chia sẻ Code Online (và tùy chọn bắn thông báo cho bạn bè trên MiniJudge) */
  r.post('/playground/shares', runLimit, (req, res) => {
    const { title, lang: rawLang, source, input = '', result = null, friendIds = [], note = '' } = req.body ?? {};
    if (typeof source !== 'string' || !source.trim()) {
      return res.status(400).json({ error: 'Mã nguồn trống, không thể chia sẻ' });
    }
    if (Buffer.byteLength(source) > MAX_SOURCE_BYTES) {
      return res.status(400).json({ error: 'Mã nguồn tối đa 64KB' });
    }
    const cleanInput = typeof input === 'string' ? input.slice(0, MAX_INPUT_BYTES) : '';
    const lang = normalizeLang(rawLang);
    const cleanTitle = String(title || `main.${lang === 'py' || lang === 'pypy3' ? 'py' : lang === 'cpp' || lang === 'cpp14' ? 'cpp' : 'c'}`)
      .trim()
      .slice(0, 60) || 'main.c';

    let shareId = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8);
      if (!findShare.get(candidate)) {
        shareId = candidate;
        break;
      }
    }
    if (!shareId) shareId = `${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;

    const now = Date.now();
    const outputJson = result && typeof result === 'object' ? JSON.stringify(result).slice(0, 32 * 1024) : null;
    insertShare.run(shareId, req.user?.id ?? null, cleanTitle, lang, source, cleanInput, outputJson, now);

    let notifiedCount = 0;
    if (req.user?.id && Array.isArray(friendIds) && friendIds.length > 0) {
      const senderName = (req.user.full_name || '').trim() || req.user.username;
      const cleanNote = String(note || '').trim().slice(0, 200);
      const notifTitle = `${senderName} đã gửi cho bạn đoạn code ${cleanTitle}`;
      const notifBody = cleanNote || `Bấm để mở ${cleanTitle} (${lang.toUpperCase()}) trong Code Online`;
      const linkHash = `#/playground/${shareId}`;

      const uniqueFriendIds = [...new Set(friendIds.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n !== req.user.id))].slice(0, 20);
      for (const fid of uniqueFriendIds) {
        if (checkAcceptedFriend.get(req.user.id, fid, fid, req.user.id)) {
          insertNotif.run(fid, req.user.id, shareId, notifTitle, notifBody, linkHash, now);
          notifiedCount++;
        }
      }
    }

    res.status(201).json({
      id: shareId,
      linkHash: `#/playground/${shareId}`,
      notifiedCount,
    });
  });

  /* Xem bản chụp Code Online được chia sẻ (Công khai — người ngoài mở link từ Zalo/Messenger không cần login vẫn xem được) */
  r.get('/playground/shares/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(404).json({ error: 'Không tìm thấy bản chia sẻ' });
    const row = findShare.get(id);
    if (!row) return res.status(404).json({ error: 'Link chia sẻ không tồn tại hoặc đã hết hạn' });

    let result = null;
    if (row.output_json) {
      try {
        result = JSON.parse(row.output_json);
      } catch {}
    }

    res.json({
      id: row.id,
      title: row.title,
      lang: row.lang,
      source: row.source,
      input: row.input || '',
      result,
      createdAt: row.created_at,
      author: row.author_username
        ? {
            username: row.author_username,
            fullName: row.author_full_name || '',
            avatar: row.author_avatar || '',
          }
        : null,
    });
  });

  return r;
}
