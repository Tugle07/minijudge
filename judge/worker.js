import http from 'node:http';

import { createRunner, ID_RE } from './judge-runner.js';

/* Dịch vụ chấm bài chạy trong container riêng (không có database, không ra Internet).
 * POST /judge {problemId, source, all} → kết quả chấm của judge-cli (all: chạy hết test)
 * POST /run   {source, input, timeMs}  → chạy thử với input tự nhập
 * POST /check {source}                 → chỉ kiểm tra cú pháp (gcc -fsyntax-only), không chạy code */
const PORT = Number(process.env.PORT || 4000);

/* Đề tạo trên trang Admin do container web (user node, gid 1000) ghi, thư mục gốc để 0750.
 * Judge (root nhưng không có CAP_DAC_OVERRIDE) đọc qua nhóm này; bài nộp đã bỏ mọi nhóm nên không đọc được. */
if (typeof process.getuid === 'function' && process.getuid() === 0) {
  const gid = Number(process.env.PROBLEMS_GID || 1000);
  try {
    process.setgroups([gid]);
  } catch (e) {
    console.error('Khong dat duoc nhom doc de:', e.message);
  }
}
const MAX_BODY_BYTES = 256 * 1024;

const runner = createRunner({
  judgeBin: process.env.JUDGE_BIN || '/app/build/judge-cli',
  problemsDir: process.env.PROBLEMS_DIR || '/problems',
  customDir: process.env.CUSTOM_PROBLEMS_DIR || '/custom-problems',
  workRoot: process.env.WORK_ROOT || '/work',
});

/* Giới hạn số bài chạy cùng lúc (WORKER_CONCURRENCY, mặc định 1). */
const CONCURRENCY = Math.max(1, Number(process.env.WORKER_CONCURRENCY) || 1);
const waiting = [];
/* Kiểm tra cú pháp nhẹ nên không xếp hàng sau bài chấm, nhưng giới hạn số lượt chạy cùng lúc. */
const MAX_CHECKS = 4;
let checking = 0;
const freeSlots = Array.from({ length: CONCURRENCY }, (_, i) => i);
function enqueue(task) {
  return new Promise((resolve, reject) => {
    waiting.push({ task, resolve, reject });
    pump();
  });
}
function pump() {
  while (freeSlots.length && waiting.length) {
    const slot = freeSlots.shift();
    const { task, resolve, reject } = waiting.shift();
    task(slot)
      .then(resolve, reject)
      .finally(() => {
        freeSlots.push(slot);
        pump();
      });
  }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const ROUTES = {
  '/judge': ({ problemId, source, origin, all, lang, compileFlags, timeMultiplier }) =>
    typeof problemId === 'string' && ID_RE.test(problemId) && typeof source === 'string'
      ? (slot) => runner.judge(problemId, source, { slot, origin: origin === 'custom' ? 'custom' : 'repo', all: all === true, lang, compileFlags, timeMultiplier })
      : null,
  '/run': ({ source, input, timeMs, memoryMb, lang, compileFlags, timeMultiplier }) =>
    typeof source === 'string' && typeof input === 'string'
      ? (slot) => runner.run(source, input, Number(timeMs) || 2000, Number(memoryMb) || 256, slot, lang, { compileFlags, timeMultiplier })
      : null,
  '/check': ({ source, lang }) => (typeof source === 'string' ? () => runner.check(source, lang) : null),
};

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, { ok: true, active: CONCURRENCY - freeSlots.length, waiting: waiting.length });
  }
  const route = ROUTES[req.url];
  if (req.method !== 'POST' || !route) return send(res, 404, { error: 'not found' });

  const chunks = [];
  let size = 0;
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY_BYTES) req.destroy();
    else chunks.push(c);
  });
  req.on('end', async () => {
    let payload;
    let task;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
      task = route(payload);
    } catch {
      return send(res, 400, { error: 'invalid json' });
    }
    if (!task) return send(res, 400, { error: 'invalid input' });
    if (req.url === '/check') {
      if (checking >= MAX_CHECKS) return send(res, 429, { ok: false, busy: true, log: '' });
      checking += 1;
      try {
        return send(res, 200, await task());
      } finally {
        checking -= 1;
      }
    }
    if (req.url === '/judge' && payload.stream === true) {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' });
      try {
        const finalResult = await enqueue((slot) =>
          runner.judge(payload.problemId, payload.source, {
            slot,
            origin: payload.origin === 'custom' ? 'custom' : 'repo',
            all: payload.all === true,
            lang: payload.lang,
            compileFlags: payload.compileFlags,
            timeMultiplier: payload.timeMultiplier,
            onProgress: (ev) => {
              try {
                res.write(JSON.stringify({ type: 'test', ...ev }) + '\n');
              } catch {}
            },
          }),
        );
        res.write(JSON.stringify({ type: 'done', result: finalResult }) + '\n');
        res.end();
      } catch (e) {
        res.write(JSON.stringify({ type: 'done', result: { verdict: 'IE', compile_log: String(e) } }) + '\n');
        res.end();
      }
      return;
    }
    try {
      send(res, 200, await enqueue(task));
    } catch (e) {
      send(res, 500, { verdict: 'IE', compile_log: String(e) });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Judge worker listening on :${PORT}`));
