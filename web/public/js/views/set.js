import { api } from '../api.js?v=548eb69b';
import { diffMeter, esc, pillStyle, setStatus } from '../ui.js?v=b26a450b';

const MY = {
  ac: ['✓', 'ac', 'Đã Accepted'],
  tried: ['✗', 'tried', 'Đã thử, chưa đúng'],
  '': ['', '', 'Chưa thử'],
};

export async function render(ctx) {
  const parts = (ctx.arg || '').split('/');
  const setId = parts[0];

  let setData;
  try {
    setData = await api(`/api/sets/${encodeURIComponent(setId)}`);
  } catch (err) {
    const isRestricted = err.status === 403 || err.data?.code === 'restricted';
    const msg = isRestricted
      ? 'Khối bài tập này được đặt ở chế độ riêng tư, chỉ tài khoản được chỉ định mới có thể truy cập.'
      : (err.message || 'Không tìm thấy khối bài');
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
  const { set, problems } = setData;
  const [label, color] = setStatus(set);
  const pct = set.count ? Math.round((set.ac / set.count) * 100) : 0;

  const problemRow = (p) => {
    const [icon, cls, title] = MY[p.my] || MY[''];
    return `
      <button class="trow set-cols" data-go="#/problem/${encodeURIComponent(p.id)}?set=${encodeURIComponent(set.id)}">
        <span class="my-icon ${cls}" title="${title}">${icon}</span>
        <span class="mono muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(p.id)}">${esc(p.id)}</span>
        <span class="ellipsis" style="font-weight:500">${esc(p.title)}</span>
        <span>${diffMeter(p.difficulty)}</span>
        <span class="ac-rate wide-only"><span class="bar"><span style="width:${p.acRate}%"></span></span>${p.acRate}%</span>
        <span class="right mono muted wide-only">${p.solved}</span>
      </button>`;
  };

  ctx.view.innerHTML = `
    <main class="page" style="max-width:1100px;padding-top:28px;gap:24px">
      <nav class="crumbs" aria-label="breadcrumb">
        ${
          set.group
            ? `<button class="link-btn" data-go="#/home">Lớp học</button><span>›</span><button class="link-btn" data-go="#/course/${encodeURIComponent(set.group)}">${esc(set.group)}</button>`
            : `<button class="link-btn" data-go="#/home">Bài tập</button>`
        }
        <span>›</span><span class="current">${esc(set.title)}</span>
      </nav>

      <div class="set-head" style="align-items:flex-start;">
        <div style="display:flex;flex-direction:column;gap:10px;max-width:640px;flex:1 1 360px;">
          <div style="display:flex;gap:14px;align-items:center">
            <span class="pill" style="${pillStyle(color)}">${esc(label)}</span>
            ${diffMeter(set.difficulty)}
          </div>
          <h1 class="page-title" style="margin:0;">${esc(set.title)}</h1>
          <p class="muted" style="margin:0">${esc(set.desc)}</p>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;flex:0 0 260px;width:100%;max-width:300px;">
          <div class="set-progress" style="flex:none;width:100%;">
            <div style="display:flex;justify-content:space-between;font-size:14px"><span class="muted">Tiến độ của tôi</span><b class="num" style="font-weight:650">${set.ac}/${set.count} bài</b></div>
            <div class="progress ${set.count && set.ac === set.count ? 'done' : ''}"><div style="width:${pct}%"></div></div>
          </div>
        </div>
      </div>

      <!-- Danh sách bài tập -->
      <div class="table" role="table">
        <div class="trow thead set-cols" role="row">
          <span></span><span>Mã</span><span>Tên bài</span><span>Độ khó</span>
          <span class="right wide-only">Tỉ lệ AC</span><span class="right wide-only">Đã giải</span>
        </div>
        ${problems.map(problemRow).join('') || '<div class="empty">Khối này chưa có bài nào.</div>'}
      </div>
    </main>`;
}
