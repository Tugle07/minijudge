const JUDGE_TIMEOUT_MS = 120_000;

/* Kết nối tới judge: có judgeUrl (khi deploy) thì gọi container judge qua HTTP,
 * không có (khi dev trên máy) thì gọi judge-cli tại chỗ qua judge/judge-runner.js. */
export async function createJudgeClient({ judgeUrl, judgeBin, problemsDir, customDir, workRoot, getLangConfig = () => null }) {
  const resolveLangOpts = (lang) => {
    const cfg = getLangConfig?.(lang || 'c');
    if (!cfg) return {};
    return {
      compileFlags: cfg.flags || '',
      timeMultiplier: cfg.timeMultiplier,
    };
  };
  if (judgeUrl) {
    const base = judgeUrl.replace(/\/judge\/?$/, '');
    const post = async (route, body) => {
      const res = await fetch(base + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`judge worker HTTP ${res.status}`);
      return res.json();
    };
    return {
      judge: async (problemId, source, { origin, all, lang, onProgress } = {}) => {
        const langOpts = resolveLangOpts(lang);
        if (typeof onProgress !== 'function') {
          return post('/judge', { problemId, source, origin, all: Boolean(all), lang, ...langOpts });
        }
        const res = await fetch(base + '/judge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ problemId, source, origin, all: Boolean(all), lang, ...langOpts, stream: true }),
          signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`judge worker HTTP ${res.status}`);
        if (!res.body) return res.json();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        let finalResult = null;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) !== -1) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              const msg = JSON.parse(line);
              if (msg.type === 'test') onProgress(msg);
              else if (msg.type === 'done') finalResult = msg.result;
              else if (msg.verdict) finalResult = msg;
            } catch {}
          }
        }
        if (buf.trim()) {
          try {
            const msg = JSON.parse(buf.trim());
            if (msg.type === 'done') finalResult = msg.result;
            else if (msg.verdict) finalResult = msg;
          } catch {}
        }
        return finalResult || { verdict: 'IE', compile_log: 'Empty response from judge worker' };
      },
      run: (source, input, timeMs, memoryMb, lang) => post('/run', { source, input, timeMs, memoryMb, lang, ...resolveLangOpts(lang) }),
      check: (source, lang) => post('/check', { source, lang }),
      health: async () => {
        const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(3000) });
        return res.ok ? res.json() : { ok: false };
      },
    };
  }
  const { createRunner } = await import('../../judge/judge-runner.js');
  const local = createRunner({ judgeBin, problemsDir, customDir, workRoot });
  return {
    ...local,
    judge: (problemId, source, opts = {}) => local.judge(problemId, source, { ...resolveLangOpts(opts.lang), ...opts }),
    run: (source, input, timeMs, memoryMb, slot, lang) => local.run(source, input, timeMs, memoryMb, slot, lang, resolveLangOpts(lang)),
  };
}

/* Hàng đợi chấm: chạy tối đa `concurrency` bài cùng lúc (mặc định 1). Thời gian đo là CPU time
 * nên chấm song song không làm sai kết quả, chỉ cần máy đủ nhân. */
/* onJudged(id): gọi sau khi lưu kết quả (dùng để tính điểm subtask cho bài nộp trong cuộc thi). */
export function createJudgeQueue({ db, client, concurrency = 1, originOf = () => 'repo', onJudged = () => {} }) {
  const queue = [];
  let running = 0;
  const currentRunning = new Set();

  const getSubmission = db.prepare('SELECT id, problem_id, source, contest_id, COALESCE(lang, \'c\') AS lang FROM submissions WHERE id = ?');
  const saveProgress = db.prepare(`
    UPDATE submissions
    SET tests_passed = ?, test_count = ?, tests_json = ?, time_ms = ?, memory_kb = ?
    WHERE id = ? AND verdict = 'PENDING'`);
  const saveResult = db.prepare(`
    UPDATE submissions
    SET verdict = ?, time_ms = ?, memory_kb = ?, tests_passed = ?, test_count = ?, tests_json = ?, compile_log = ?, fail_output = ?
    WHERE id = ?`);

  async function processNext() {
    if (running >= concurrency || queue.length === 0) return;
    running += 1;
    const id = queue.shift();
    currentRunning.add(id);
    try {
      const sub = getSubmission.get(id);
      if (sub) {
        const liveTests = [];
        let passedCount = 0;
        let maxTime = 0;
        let maxMem = 0;
        const r = await client.judge(sub.problem_id, sub.source, {
          origin: originOf(sub.problem_id),
          all: true,
          lang: sub.lang,
          onProgress: (ev) => {
            try {
              const tVerdict = ev.verdict || 'IE';
              const tTime = Number(ev.time_ms) || 0;
              const tMem = Number(ev.memory_kb) || 0;
              liveTests.push({ verdict: tVerdict, time_ms: tTime, memory_kb: tMem });
              if (tVerdict === 'AC') passedCount += 1;
              if (tTime > maxTime) maxTime = tTime;
              if (tMem > maxMem) maxMem = tMem;
              saveProgress.run(passedCount, liveTests.length, JSON.stringify(liveTests), maxTime, maxMem, id);
            } catch {}
          },
        });
        saveResult.run(
          r.verdict ?? 'IE',
          r.time_ms ?? 0,
          r.memory_kb ?? 0,
          r.tests_passed ?? 0,
          r.test_count ?? 0,
          JSON.stringify(r.tests ?? []),
          r.compile_log ?? '',
          r.fail_output ?? null,
          id,
        );
      }
    } catch (e) {
      console.error(`Judge #${id} failed:`, e);
      saveResult.run('IE', 0, 0, 0, 0, '[]', String(e), null, id);
    } finally {
      currentRunning.delete(id);
      try {
        onJudged(id);
      } catch (e) {
        console.error(`Scoring #${id} failed:`, e);
      }
      running -= 1;
      processNext();
    }
  }

  return {
    push(id) {
      queue.push(id);
      processNext();
    },
    get pending() {
      return queue.length + running;
    },
    getQueueStatus(id) {
      const sid = Number(id);
      if (currentRunning.has(sid)) {
        return { position: 0, total: queue.length + currentRunning.size, running: true };
      }
      const idx = queue.indexOf(sid);
      if (idx !== -1) {
        return { position: idx + 1, total: queue.length + currentRunning.size, running: false };
      }
      const older = db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE verdict = 'PENDING' AND id < ?").get(sid)?.n || 0;
      return { position: older + 1, total: Math.max(queue.length + currentRunning.size, older + 1), running: false };
    },
  };
}
