import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const JUDGE_TIMEOUT_MS = 120_000;
export const ID_RE = /^[A-Za-z0-9_]{1,15}$/;

const IS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;
/* UID dùng cho kiểm tra cú pháp (gcc -fsyntax-only): không phải root, không nhóm phụ → #include không đọc được đề/đáp án. */
const CHECK_UID = '59999';

/* Khi chạy bằng root (container judge): chạy lệnh dưới UID sandbox, bỏ mọi nhóm phụ. */
function sandboxed(cmd, args) {
  return IS_ROOT ? ['setpriv', ['--reuid', CHECK_UID, '--regid', CHECK_UID, '--clear-groups', '--', cmd, ...args]] : [cmd, args];
}

/* Log gcc chứa đường dẫn thư mục tạm (vd C:\...\work\<uuid>/main.c) → rút gọn thành main.c. */
function stripPaths(log, dir) {
  const variants = new Set([dir, dir.replace(/\\/g, '/'), dir.replace(/\//g, '\\')]);
  let out = log;
  for (const v of variants) out = out.split(`${v}/`).join('').split(`${v}\\`).join('');
  return out;
}

/* Gọi judge-cli trong một thư mục tạm riêng, luôn dọn dẹp và luôn trả về JSON (lỗi → IE). */
function invoke(judgeBin, workRoot, files, buildArgs, env, onProgress) {
  return new Promise((resolve) => {
    const dir = path.join(workRoot, crypto.randomUUID());
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
    /* Trình biên dịch chạy bằng UID sandbox nên cần ghi được file chạy + log vào đây;
     * không cho liệt kê (tên thư mục là UUID ngẫu nhiên, /work cũng không liệt kê được). */
    if (IS_ROOT) fs.chmodSync(dir, 0o733);
    const paths = {};
    for (const [name, content] of Object.entries(files)) {
      paths[name] = path.join(dir, name);
      fs.writeFileSync(paths[name], content, { mode: 0o644 });
    }
    if (typeof onProgress === 'function') {
      const child = spawn(judgeBin, buildArgs(paths, dir), {
        windowsHide: true,
        env: { ...process.env, ...env },
      });
      let stdout = '';
      let stderrBuf = '';
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
      }, JUDGE_TIMEOUT_MS);
      child.stdout.on('data', (d) => {
        if (stdout.length < (1 << 20)) stdout += d.toString('utf8');
      });
      child.stderr.on('data', (d) => {
        stderrBuf += d.toString('utf8');
        let nl;
        while ((nl = stderrBuf.indexOf('\n')) !== -1) {
          const line = stderrBuf.slice(0, nl).trim();
          stderrBuf = stderrBuf.slice(nl + 1);
          if (line.startsWith('@@MJ_TEST@@')) {
            try {
              onProgress(JSON.parse(line.slice(11)));
            } catch {}
          }
        }
      });
      child.on('close', () => {
        clearTimeout(timer);
        fs.rmSync(dir, { recursive: true, force: true });
        try {
          const result = JSON.parse(stdout);
          if (result.compile_log) result.compile_log = stripPaths(result.compile_log, dir);
          resolve(result);
        } catch {
          resolve({ verdict: 'IE', compile_log: 'judge-cli output invalid' });
        }
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        fs.rmSync(dir, { recursive: true, force: true });
        resolve({ verdict: 'IE', compile_log: String(err.message) });
      });
      return;
    }
    const opts = { timeout: JUDGE_TIMEOUT_MS, maxBuffer: 1 << 20, windowsHide: true, env: { ...process.env, ...env } };
    execFile(judgeBin, buildArgs(paths, dir), opts, (err, stdout) => {
      fs.rmSync(dir, { recursive: true, force: true });
      try {
        const result = JSON.parse(stdout);
        if (result.compile_log) result.compile_log = stripPaths(result.compile_log, dir);
        resolve(result);
      } catch {
        resolve({ verdict: 'IE', compile_log: err ? String(err.message) : 'judge-cli output invalid' });
      }
    });
  });
}

export function sourceFilename(lang = 'c') {
  const norm = String(lang || '').trim().toLowerCase();
  if (norm === 'cpp20' || norm === 'c++20') return 'main.cpp20';
  if (norm === 'cpp14' || norm === 'c++14') return 'main.cpp14';
  if (norm === 'cpp' || norm === 'cpp17' || norm === 'c++' || norm === 'c++17') return 'main.cpp';
  if (norm === 'pypy' || norm === 'pypy3') return 'main.pypy';
  if (norm === 'py' || norm === 'py3' || norm === 'python' || norm === 'python3') return 'main.py';
  if (norm === 'js' || norm === 'javascript' || norm === 'node' || norm === 'nodejs') return 'main.js';
  return 'main.c';
}

const SAFE_FLAG_RE = /^-[A-Za-z0-9=+_.:,-]{1,32}$/;
function sanitizeFlags(raw) {
  if (typeof raw !== 'string') return '';
  const tokens = raw.trim().split(/\s+/).filter((t) => SAFE_FLAG_RE.test(t)).slice(0, 8);
  return tokens.join(' ');
}

function langEnv(slot, { compileFlags, timeMultiplier } = {}) {
  const env = slot == null ? {} : { MJ_SANDBOX_UID: String(60000 + slot) };
  const flags = sanitizeFlags(compileFlags);
  if (flags) env.MJ_COMPILE_FLAGS = flags;
  const mult = Number(timeMultiplier);
  if (Number.isFinite(mult) && mult >= 0.5 && mult <= 10) env.MJ_TIME_MULT = String(Number(mult.toFixed(2)));
  return env;
}

/* Chỉ kiểm tra cú pháp (gcc/g++ -fsyntax-only, python -m py_compile hoặc node --check, không tạo file chạy) để báo lỗi ngay khi đang gõ. */
function syntaxCheck(workRoot, source, lang = 'c') {
  return new Promise((resolve) => {
    const dir = path.join(workRoot, crypto.randomUUID());
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
    const filename = sourceFilename(lang);
    fs.writeFileSync(path.join(dir, filename), source, { mode: 0o644 });
    const opts = { cwd: dir, timeout: 8000, maxBuffer: 1 << 18, windowsHide: true };

    if (filename.endsWith('.js')) {
      const nodeBin = process.env.MJ_NODE || 'node';
      execFile(...sandboxed(nodeBin, ['--check', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else if (filename.endsWith('.pypy')) {
      const pypy = process.env.MJ_PYPY || 'pypy3';
      execFile(...sandboxed(pypy, ['-m', 'py_compile', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else if (filename.endsWith('.py')) {
      const py = process.env.MJ_PYTHON || 'python3';
      execFile(...sandboxed(py, ['-m', 'py_compile', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else if (filename.endsWith('.cpp20')) {
      const gpp = process.env.MJ_GXX || 'g++';
      execFile(...sandboxed(gpp, ['-x', 'c++', '-std=c++20', '-Wall', '-fsyntax-only', '-fdiagnostics-color=never', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else if (filename.endsWith('.cpp14')) {
      const gpp = process.env.MJ_GXX || 'g++';
      execFile(...sandboxed(gpp, ['-x', 'c++', '-std=c++14', '-Wall', '-fsyntax-only', '-fdiagnostics-color=never', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else if (filename.endsWith('.cpp')) {
      const gpp = process.env.MJ_GXX || 'g++';
      execFile(...sandboxed(gpp, ['-x', 'c++', '-std=c++17', '-Wall', '-fsyntax-only', '-fdiagnostics-color=never', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    } else {
      const gcc = process.env.MJ_GCC || 'gcc';
      execFile(...sandboxed(gcc, ['-std=c11', '-Wall', '-fsyntax-only', '-fdiagnostics-color=never', filename]), opts, (err, _out, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (err && err.code === 'ENOENT') return resolve({ ok: false, log: '' });
        resolve({ ok: !err, log: stripPaths(String(stderr || ''), dir).slice(0, 16384) });
      });
    }
  });
}

/* origin: 'repo' (problemsDir, đề trong git) hoặc 'custom' (customDir, đề tạo trên trang Admin). */
export function createRunner({ judgeBin, problemsDir, customDir, workRoot }) {
  fs.mkdirSync(workRoot, { recursive: true, mode: 0o755 });
  /* Bài nộp (UID sandbox) không được liệt kê /work để tìm thư mục chấm của người khác. */
  if (IS_ROOT) fs.chmodSync(workRoot, 0o1733);
  return {
    /* all = true: chạy hết mọi test thay vì dừng ở test sai đầu tiên (chấm điểm theo subtask). */
    judge: (problemId, source, { slot, origin, all, lang, compileFlags, timeMultiplier, onProgress } = {}) => {
      const fname = sourceFilename(lang);
      const streamFlag = typeof onProgress === 'function' ? ['--stream'] : [];
      return invoke(
        judgeBin,
        workRoot,
        { [fname]: source },
        (p, dir) => [...(all ? ['--all'] : []), ...streamFlag, origin === 'custom' && customDir ? customDir : problemsDir, problemId, p[fname], dir],
        langEnv(slot, { compileFlags, timeMultiplier }),
        onProgress,
      );
    },
    health: async () => ({ ok: true }),
    check: (source, lang) => syntaxCheck(workRoot, source, lang),
    run: (source, input, timeMs = 2000, memoryMb = 256, slot, lang, opts = {}) => {
      const fname = sourceFilename(lang);
      return invoke(
        judgeBin,
        workRoot,
        { [fname]: source, 'input.txt': input },
        (p, dir) => ['--run', p[fname], p['input.txt'], dir, String(timeMs), String(memoryMb)],
        langEnv(slot, opts),
      );
    },
  };
}
