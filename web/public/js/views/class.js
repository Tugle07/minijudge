import { api } from '../api.js';
import { diffMeter, esc, fmtWhen, toast } from '../ui.js';

function fmtRemaining(sec) {
  if (sec <= 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function render(ctx) {
  const classId = ctx.arg ? ctx.arg.trim() : '';
  if (!classId) {
    ctx.view.innerHTML = `
      <main class="page" style="max-width:800px;padding:48px 20px;text-align:center">
        <div style="font-size:48px">🏫</div>
        <h2 style="margin:12px 0 6px">Không tìm thấy mã lớp</h2>
        <p class="faint">Vui lòng quay lại danh sách lớp học từ trang Hồ sơ.</p>
        <button class="btn-primary" data-go="#/profile" style="margin-top:12px">← Về Hồ sơ cá nhân</button>
      </main>
    `;
    return;
  }

  let data;
  try {
    data = await api(`/api/classes/${encodeURIComponent(classId)}/view`);
  } catch (err) {
    const isForbidden = err.status === 403;
    ctx.view.innerHTML = `
      <main class="page" style="max-width:800px;padding:48px 20px;text-align:center">
        <div style="font-size:48px">${isForbidden ? '🔒' : '🔍'}</div>
        <h2 style="margin:12px 0 6px">${isForbidden ? 'Không thể truy cập lớp học' : 'Lỗi tải thông tin lớp'}</h2>
        <p class="faint" style="max-width:500px;margin:0 auto 16px">${esc(err.message || 'Lớp học không tồn tại hoặc bạn chưa được duyệt vào lớp.')}</p>
        <button class="btn-primary" data-go="#/profile">← Về Hồ sơ cá nhân</button>
      </main>
    `;
    return;
  }

  const { classroom: c, isTeacher, assignments = [] } = data;
  const timedExams = assignments.filter((a) => a.is_timed);
  const practiceSets = assignments.filter((a) => !a.is_timed);

  ctx.view.innerHTML = `
    <main class="page" style="max-width:960px;display:flex;flex-direction:column;gap:24px;padding:24px 16px 80px">
      <!-- Breadcrumb & Header -->
      <div style="display:flex;flex-direction:column;gap:8px">
        <div class="faint" style="font-size:13px;display:flex;align-items:center;gap:6px">
          <a href="#/profile" style="color:inherit;text-decoration:none">Hồ sơ</a>
          <span>›</span>
          <span>Lớp học</span>
          <span>›</span>
          <span class="mono" style="color:var(--ac);font-weight:700">${esc(c.class_code)}</span>
        </div>
        
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap">
          <div>
            <h1 style="margin:0;font-size:26px;font-weight:800;color:var(--fg);letter-spacing:-0.5px">${esc(c.name)}</h1>
            <div class="faint" style="font-size:13.5px;margin-top:6px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
              <span>👨‍🏫 Giảng viên: <b>${esc(c.teacher_name || c.teacher_username)}</b></span>
              ${c.semester ? `<span>· Học kỳ: <b>${esc(c.semester)}</b></span>` : ''}
              ${c.subject ? `<span>· Môn: <b>${esc(c.subject)}</b></span>` : ''}
              <span>· Mã lớp: <code style="font-weight:700;color:var(--ac);background:var(--bg3);padding:2px 6px;border-radius:4px">${esc(c.class_code)}</code></span>
            </div>
          </div>
          
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            ${
              isTeacher
                ? `<a class="btn-primary" href="/admin.html#/classes/${c.id}" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none;font-size:13px;height:36px">
                    ⚙️ Quản lý lớp (Admin) →
                  </a>`
                : `<span style="padding:4px 12px;border-radius:99px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:12.5px;font-weight:700">✓ Đang theo học</span>`
            }
          </div>
        </div>
      </div>

      <!-- SECTION 1: BÀI KIỂM TRA TÍNH GIỜ (TIMED EXAMS) -->
      ${
        timedExams.length
          ? `
        <div style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:20px">⏱️</span>
            <h2 style="margin:0;font-size:18px;font-weight:700">Bài kiểm tra tính giờ (${timedExams.length})</h2>
          </div>
          
          <div style="display:flex;flex-direction:column;gap:14px">
            ${timedExams.map((exam) => renderExamCard(exam, c)).join('')}
          </div>
        </div>
      `
          : ''
      }

      <!-- SECTION 2: BÀI TẬP THỰC HÀNH TUẦN (PRACTICE SETS) -->
      <div style="display:flex;flex-direction:column;gap:14px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-size:20px">📘</span>
            <h2 style="margin:0;font-size:18px;font-weight:700">Bài tập thực hành & Rèn luyện tuần (${practiceSets.length})</h2>
          </div>
          <span class="faint" style="font-size:13px">Luyện tập tự do, nộp bài tính tiến độ</span>
        </div>

        ${
          practiceSets.length
            ? `
          <div style="display:flex;flex-direction:column;gap:16px">
            ${practiceSets.map((ps) => renderPracticeCard(ps)).join('')}
          </div>
        `
            : `
          <div style="padding:36px 20px;background:var(--bg2);border:1px dashed var(--line2);border-radius:14px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px">
            <span style="font-size:36px">☕</span>
            <b style="font-size:15px">Chưa có bài tập thực hành nào</b>
            <span class="faint" style="font-size:13px">Giảng viên chưa giao bài tập tuần cho lớp. Hãy quay lại sau!</span>
          </div>
        `
        }
      </div>
    </main>
  `;

  // Start timers countdown interval
  const timerElements = ctx.view.querySelectorAll('[data-timer-assign-id]');
  let intervalId = null;

  if (timerElements.length) {
    intervalId = setInterval(() => {
      timerElements.forEach((el) => {
        const assignId = el.dataset.timerAssignId;
        const exam = timedExams.find((e) => String(e.id) === String(assignId));
        if (!exam || !exam.timer || !exam.timer.hasStarted) return;

        const now = Date.now();
        const durationMs = (exam.duration_minutes || 45) * 60 * 1000;
        const expiresAt = exam.timer.startedAt + durationMs;
        const remainingMs = Math.max(0, expiresAt - now);
        const remainingSec = Math.floor(remainingMs / 1000);

        const countdownSpan = el.querySelector('[data-countdown-text]');
        if (countdownSpan) {
          if (remainingSec <= 0) {
            countdownSpan.textContent = 'ĐÃ HẾT GIỜ';
            el.classList.add('expired');
          } else {
            countdownSpan.textContent = fmtRemaining(remainingSec);
          }
        }
      });
    }, 1000);
  }

  // Event listener: Start exam
  ctx.view.querySelectorAll('[data-start-exam]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const assignId = e.currentTarget.dataset.startExam;
      const exam = timedExams.find((x) => String(x.id) === String(assignId));
      if (!exam) return;

      const confirmed = confirm(
        `BẮT ĐẦU BÀI KIỂM TRA: "${exam.title}"\n\n- Thời gian làm bài: ${exam.duration_minutes} phút.\n- Đồng hồ đếm ngược sẽ chạy liên tục và không thể tạm dừng.\n\nBạn đã sẵn sàng làm bài chưa?`,
      );
      if (!confirmed) return;

      try {
        btn.disabled = true;
        btn.textContent = 'Đang khởi động...';
        const res = await api(`/api/assignments/${assignId}/start-timer`, { method: 'POST' });
        toast('Bài kiểm tra đã bắt đầu! Chúc bạn làm bài tốt.', 'info');
        
        // Chuyển tới bài tập đầu tiên
        if (exam.problems && exam.problems.length) {
          const firstProb = exam.problems[0];
          location.href = `#/problem/${encodeURIComponent(firstProb.id)}?assignment=${assignId}`;
        } else {
          location.reload();
        }
      } catch (err) {
        toast(err.message || 'Không thể bắt đầu bài kiểm tra', 'err');
        btn.disabled = false;
        btn.textContent = '⏱️ Bắt đầu làm bài';
      }
    });
  });

  return () => {
    if (intervalId) clearInterval(intervalId);
  };
}

function renderExamCard(exam, classroom) {
  const t = exam.timer;
  const isStarted = t && t.hasStarted;
  const isExpired = t && t.isExpired;
  const solved = exam.solvedCount || 0;
  const total = exam.totalCount || 0;
  const pct = total ? Math.round((solved / total) * 100) : 0;

  let statusBadge = '';
  let actionHtml = '';

  if (!isStarted) {
    statusBadge = `<span style="padding:3px 10px;border-radius:6px;background:#3b82f618;color:#2563eb;font-size:12px;font-weight:700;border:1px solid #3b82f633">⏱️ Chưa làm</span>`;
    actionHtml = `
      <button class="btn-primary" data-start-exam="${exam.id}" style="background:#ea580c;border-color:#ea580c;color:#fff;font-size:13.5px;padding:8px 18px;display:inline-flex;align-items:center;gap:6px">
        ⏱️ Bắt đầu làm bài (${exam.duration_minutes} phút)
      </button>
    `;
  } else if (!isExpired) {
    statusBadge = `<span style="padding:3px 10px;border-radius:6px;background:#f59e0b18;color:#d97706;font-size:12px;font-weight:700;border:1px solid #f59e0b44">⏳ Đang làm bài</span>`;
    const firstUnsolved = exam.problems?.find((p) => !p.isSolved) || exam.problems?.[0];
    actionHtml = `
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <div style="padding:6px 14px;border-radius:8px;background:var(--bg3);border:1px solid var(--line);font-size:13px;display:flex;align-items:center;gap:6px">
          <span>Còn lại:</span>
          <b class="mono" data-countdown-text style="color:#d97706;font-size:16px">${fmtRemaining(t.remainingSeconds)}</b>
        </div>
        ${
          firstUnsolved
            ? `<a class="btn-primary" href="#/problem/${encodeURIComponent(firstUnsolved.id)}?assignment=${exam.id}" style="text-decoration:none;font-size:13.5px;padding:8px 18px;display:inline-flex;align-items:center;gap:6px">
                Tiếp tục làm bài →
              </a>`
            : ''
        }
      </div>
    `;
  } else {
    statusBadge = `<span style="padding:3px 10px;border-radius:6px;background:#64748b18;color:#64748b;font-size:12px;font-weight:700;border:1px solid #64748b33">🔒 Đã kết thúc</span>`;
    actionHtml = `
      <span class="faint" style="font-size:13px">Hết giờ làm bài · Đã nộp tự động</span>
    `;
  }

  return `
    <div data-timer-assign-id="${exam.id}" style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:14px;box-shadow:var(--shadow)">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div style="display:flex;flex-direction:column;gap:4px">
          <div style="display:flex;align-items:center;gap:8px">
            <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--fg)">${esc(exam.title)}</h3>
            ${statusBadge}
          </div>
          <div class="faint" style="font-size:12.5px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span>Thời lượng: <b>${exam.duration_minutes} phút</b></span>
            ${exam.deadline ? `<span>· Hạn nộp: <b>${fmtWhen(exam.deadline)}</b></span>` : ''}
            <span>· Đã làm: <b>${solved}/${total}</b> bài (${pct}%)</span>
          </div>
        </div>
        
        <div>
          ${actionHtml}
        </div>
      </div>

      <!-- Problem list for exam -->
      ${
        isStarted || classroom.isTeacher
          ? `
        <div style="border-top:1px solid var(--line);padding-top:12px;display:grid;grid-template-columns:repeat(auto-fill, minmax(280px, 1fr));gap:8px">
          ${(exam.problems || [])
            .map(
              (p, idx) => `
            <a href="#/problem/${encodeURIComponent(p.id)}?assignment=${exam.id}" style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--bg3);border-radius:8px;border:1px solid var(--line);text-decoration:none;gap:8px">
              <div style="display:flex;align-items:center;gap:8px;min-width:0">
                <span class="mono faint" style="font-size:12px;font-weight:700">#${idx + 1}</span>
                <span style="font-size:13.5px;font-weight:600;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px">
                ${
                  p.isSolved
                    ? '<span style="color:#16a34a;font-weight:700;font-size:12px">✓ AC</span>'
                    : '<span class="faint" style="font-size:12px">—</span>'
                }
              </div>
            </a>
          `,
            )
            .join('')}
        </div>
      `
          : ''
      }
    </div>
  `;
}

function renderPracticeCard(ps) {
  const solved = ps.solvedCount || 0;
  const total = ps.totalCount || 0;
  const pct = total ? Math.round((solved / total) * 100) : 0;
  const isAllDone = total > 0 && solved === total;

  return `
    <div style="background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:14px;box-shadow:var(--shadow)">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div style="display:flex;flex-direction:column;gap:4px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h3 style="margin:0;font-size:17px;font-weight:700;color:var(--fg)">${esc(ps.title)}</h3>
            ${
              isAllDone
                ? '<span style="padding:2px 8px;border-radius:6px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:11.5px;font-weight:700">✓ Hoàn thành 100%</span>'
                : `<span style="padding:2px 8px;border-radius:6px;background:var(--bg3);color:var(--fg2);border:1px solid var(--line);font-size:11.5px;font-weight:600">${solved}/${total} bài</span>`
            }
          </div>
          <div class="faint" style="font-size:12.5px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <span>Khối bài: <b>${esc(ps.setTitle)}</b></span>
            ${ps.deadline ? `<span>· Hạn nộp: <b>${fmtWhen(ps.deadline)}</b></span>` : ''}
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;min-width:140px;flex-direction:column;align-items:flex-end">
          <span style="font-size:12.5px;font-weight:700;color:${isAllDone ? '#16a34a' : 'var(--ac)'}">${pct}% hoàn thành</span>
          <div style="width:140px;height:7px;background:var(--bg3);border-radius:99px;overflow:hidden;border:1px solid var(--line)">
            <div style="width:${pct}%;height:100%;background:${isAllDone ? '#16a34a' : 'var(--ac)'};transition:width 0.3s"></div>
          </div>
        </div>
      </div>

      <!-- Problem List -->
      <div style="border-top:1px solid var(--line);padding-top:12px;display:flex;flex-direction:column;gap:6px">
        ${(ps.problems || [])
          .map(
            (p, idx) => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:var(--bg3);border-radius:8px;border:1px solid var(--line);gap:10px">
            <div style="display:flex;align-items:center;gap:10px;min-width:0">
              <span class="mono faint" style="font-size:12px;font-weight:700;width:22px">#${idx + 1}</span>
              <span class="mono" style="font-size:12px;font-weight:700;color:var(--ac);min-width:100px">${esc(p.id)}</span>
              <b style="font-size:13.5px;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</b>
            </div>

            <div style="display:flex;align-items:center;gap:12px">
              ${diffMeter(p.difficulty)}
              ${
                p.isSolved
                  ? `<span style="padding:2px 8px;border-radius:5px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:12px;font-weight:700">✓ AC</span>`
                  : `<span style="padding:2px 8px;border-radius:5px;background:var(--bg2);color:var(--fg3);border:1px solid var(--line);font-size:12px">Chưa làm</span>`
              }
              <a class="btn-ghost" href="#/problem/${encodeURIComponent(p.id)}" style="font-size:12.5px;padding:4px 10px;height:auto;text-decoration:none;font-weight:600">
                Làm bài →
              </a>
            </div>
          </div>
        `,
          )
          .join('')}
      </div>
    </div>
  `;
}
