import { api } from '../api.js?v=548eb69b';
import { esc, toast } from '../ui.js?v=b772bd8a';
import { confirmDialog } from './kit.js?v=5474b8e9';

const randomCode = () => `K67-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function render(ctx) {
  ctx.setHead({ crumb: 'Cài đặt', title: 'Cài đặt', actions: '<button class="btn-dark" data-save>Lưu thay đổi</button>' });
  const s = await api('/api/admin/settings');
  if (!Array.isArray(s.allowedLangs)) s.allowedLangs = ['c'];
  if (s.registerCode === undefined) s.registerCode = '';

  function draw() {
    ctx.page.innerHTML = `
      <div style="max-width:760px;display:flex;flex-direction:column;gap:18px">
        
        <!-- CÀI ĐẶT ĐĂNG KÝ TÀI KHOẢN -->
        <div class="panel pad" style="padding:22px;gap:16px;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r-lg)">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
            <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:3px">
              <div style="display:flex;align-items:center;gap:8px">
                <b style="font-weight:700;font-size:16.5px">Cho phép Đăng ký tài khoản mới</b>
                ${s.allowRegister 
                  ? '<span style="padding:2px 8px;border-radius:99px;background:#16a34a18;color:#16a34a;border:1px solid #16a34a33;font-size:12px;font-weight:700">✓ Đang mở đăng ký</span>'
                  : '<span style="padding:2px 8px;border-radius:99px;background:#ef444418;color:#ef4444;border:1px solid #ef444433;font-size:12px;font-weight:700">🔒 Đang khóa đăng ký</span>'
                }
              </div>
              <span class="muted" style="font-size:13.5px">Bật để người dùng có thể tạo tài khoản trên trang đăng nhập. Khi tắt, trang đăng nhập chỉ cho phép đăng nhập tài khoản hiện có.</span>
            </div>
            <button role="switch" aria-checked="${s.allowRegister}" aria-label="Cho phép đăng ký mới" class="switch ${s.allowRegister ? 'on' : ''}" data-toggle-register><span></span></button>
          </div>

          ${s.allowRegister ? `
            <div style="height:1px;background:var(--line);margin:4px 0"></div>

            <div style="display:flex;flex-direction:column;gap:12px">
              <b style="font-weight:600;font-size:15px">Chế độ đăng ký tài khoản</b>

              <!-- Radio Option 1: Đăng ký tự do (cho học sinh vãng lai) -->
              <label style="display:flex;align-items:flex-start;gap:12px;padding:12px 14px;background:var(--bg);border:1px solid ${!s.registerCode ? 'var(--ac)' : 'var(--line2)'};border-radius:var(--r-md);cursor:pointer;transition:border-color .15s">
                <input type="radio" name="reg_mode" value="free" ${!s.registerCode ? 'checked' : ''} style="width:18px;height:18px;margin-top:2px;accent-color:var(--ac);cursor:pointer">
                <div style="flex:1">
                  <div style="font-weight:700;font-size:14px;color:var(--fg);display:flex;align-items:center;gap:6px">
                    <span>🌐 Đăng ký tự do (Không cần mã lớp)</span>
                    <span style="font-size:11px;font-weight:600;padding:1px 6px;border-radius:4px;background:#0284c718;color:#0284c7">Phù hợp học sinh vãng lai</span>
                  </div>
                  <div class="faint" style="font-size:12.5px;margin-top:2px">Học sinh vãng lai và mọi người chỉ cần nhập Tên đăng nhập & Mật khẩu là tạo được tài khoản ngay.</div>
                </div>
              </label>

              <!-- Radio Option 2: Yêu cầu mã lớp -->
              <label style="display:flex;align-items:flex-start;gap:12px;padding:12px 14px;background:var(--bg);border:1px solid ${s.registerCode ? 'var(--ac)' : 'var(--line2)'};border-radius:var(--r-md);cursor:pointer;transition:border-color .15s">
                <input type="radio" name="reg_mode" value="code" ${s.registerCode ? 'checked' : ''} style="width:18px;height:18px;margin-top:2px;accent-color:var(--ac);cursor:pointer">
                <div style="flex:1">
                  <div style="font-weight:700;font-size:14px;color:var(--fg)">🔒 Yêu cầu Mã lớp / Mã mời khi đăng ký</div>
                  <div class="faint" style="font-size:12.5px;margin-top:2px">Chỉ người có mã lớp chính xác do bạn cấp mới được tạo tài khoản.</div>
                  
                  ${s.registerCode !== '' ? `
                    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px" onclick="event.stopPropagation()">
                      <input type="text" class="input font-mono" data-reg-code-input value="${esc(s.registerCode)}" placeholder="vd. K67-KTLT..." style="flex:1 1 180px;height:36px;font-size:14px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase" />
                      <button class="btn-line" type="button" style="height:36px" data-copy-code>Sao chép</button>
                      <button class="btn-line" type="button" style="height:36px" data-regen-code>Tạo mã ngẫu nhiên</button>
                    </div>
                  ` : ''}
                </div>
              </label>
            </div>
          ` : ''}
        </div>

        <!-- NGÔN NGỮ LẬP TRÌNH -->
        <div class="panel pad" style="padding:22px;gap:14px;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r-lg)">
          <div style="display:flex;flex-direction:column;gap:2px">
            <b style="font-weight:700;font-size:16.5px">Ngôn ngữ lập trình được phép sử dụng</b>
            <span class="muted" style="font-size:13.5px">Chọn các ngôn ngữ cho phép sinh viên nộp bài và chạy thử. Nếu chỉ chọn C, trình soạn thảo của sinh viên sẽ tự động khóa về chuẩn C11 và ẩn menu chọn ngôn ngữ (phù hợp tập trung cho môn KTLT).</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:4px">
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="c" ${s.allowedLangs.includes('c') ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer">
              <span style="font-weight:600">C (C11)</span>
              <span class="muted" style="font-size:13px">· gcc -std=c11 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="cpp14" ${s.allowedLangs.includes('cpp14') ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer">
              <span style="font-weight:600">C++ (C++14)</span>
              <span class="muted" style="font-size:13px">· g++ -std=c++14 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="cpp" ${s.allowedLangs.includes('cpp') ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer">
              <span style="font-weight:600">C++ (C++17)</span>
              <span class="muted" style="font-size:13px">· g++ -std=c++17 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="py" ${s.allowedLangs.includes('py') ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer">
              <span style="font-weight:600">Python (Python 3)</span>
              <span class="muted" style="font-size:13px">· python 3.11</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="pypy3" ${s.allowedLangs.includes('pypy3') ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--brand);cursor:pointer">
              <span style="font-weight:600">Python (PyPy 3)</span>
              <span class="muted" style="font-size:13px">· pypy 7.3 JIT</span>
            </label>
          </div>
        </div>

        <!-- THÔNG BÁO TRANG CHỦ -->
        <div class="panel pad" style="padding:22px;background:var(--bg2);border:1px solid var(--line);border-radius:var(--r-lg)">
          <div style="display:flex;flex-direction:column;gap:2px"><b style="font-weight:700;font-size:16.5px">Thông báo trang chủ</b><span class="muted" style="font-size:13.5px">Hiện dạng banner phía trên lưới khối bài tập. Để trống để ẩn.</span></div>
          <textarea class="input" data-banner rows="3" maxlength="200" style="height:auto;padding:10px 12px;resize:vertical;margin-top:10px">${esc(s.banner)}</textarea>
          <span class="faint" style="font-size:12.5px;text-align:right" data-bcount>${s.banner.length}/200</span>
          <span style="font-size:12.5px;font-weight:600;color:var(--fg3);text-transform:uppercase;letter-spacing:.04em;margin-top:6px">Xem trước</span>
          <div data-bpreview style="margin-top:4px"></div>
        </div>

      </div>`;
    drawPreview();
  }

  function drawPreview() {
    const el = ctx.page.querySelector('[data-bpreview]');
    if (!el) return;
    el.innerHTML = s.banner.trim()
      ? `<div class="banner-preview"><b>i</b><span style="text-wrap:pretty">${esc(s.banner)}</span></div>`
      : '<span class="faint" style="font-size:14px">Banner đang ẩn.</span>';
  }

  ctx.page.addEventListener('change', (e) => {
    if (e.target.name === 'reg_mode') {
      if (e.target.value === 'free') {
        s.registerCode = '';
      } else {
        s.registerCode = s.registerCode || randomCode();
      }
      draw();
      return;
    }

    const opt = e.target.closest('[data-lang-opt]');
    if (opt) {
      const lang = opt.getAttribute('data-lang-opt');
      const checked = opt.checked;
      if (checked) {
        if (!s.allowedLangs.includes(lang)) s.allowedLangs.push(lang);
      } else {
        if (s.allowedLangs.length <= 1) {
          opt.checked = true;
          return toast('Cần cho phép ít nhất một ngôn ngữ lập trình');
        }
        s.allowedLangs = s.allowedLangs.filter((l) => l !== lang);
      }
    }
  });

  ctx.page.addEventListener('input', (e) => {
    if (e.target.matches('[data-banner]')) {
      s.banner = e.target.value;
      const cnt = ctx.page.querySelector('[data-bcount]');
      if (cnt) cnt.textContent = `${s.banner.length}/200`;
      drawPreview();
    }
    if (e.target.matches('[data-reg-code-input]')) {
      s.registerCode = e.target.value.trim().toUpperCase();
    }
  });

  ctx.page.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-toggle-register]')) {
      s.allowRegister = !s.allowRegister;
      draw();
      return;
    }
    if (t.closest('[data-copy-code]')) {
      if (s.registerCode) {
        try { await navigator.clipboard.writeText(s.registerCode); } catch {}
        toast(`Đã sao chép mã: ${s.registerCode}`);
      }
      return;
    }
    if (t.closest('[data-regen-code]')) {
      s.registerCode = randomCode();
      draw();
      toast(`Đã tạo mã ngẫu nhiên mới: ${s.registerCode}`);
      return;
    }
  });

  ctx.actions().addEventListener('click', async (e) => {
    if (!e.target.closest('[data-save]')) return;
    const saveBtn = e.target.closest('[data-save]');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang lưu…';
    try {
      Object.assign(s, await api('/api/admin/settings', { method: 'PUT', body: s }));
      toast('Đã lưu thành công cài đặt hệ thống!');
      draw();
    } catch (err) {
      toast(`Lỗi lưu: ${err.message}`);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Lưu thay đổi';
    }
  });

  draw();
}
