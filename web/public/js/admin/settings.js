import { api } from '../api.js?v=548eb69b';
import { esc, toast } from '../ui.js?v=2934f81a';
import { confirmDialog } from './kit.js?v=dafb460a';

const randomCode = () => `MJ-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export async function render(ctx) {
  ctx.setHead({ crumb: 'Hệ thống', title: 'Cài đặt hệ thống', actions: '<button class="btn-dark" data-save>Lưu thay đổi</button>' });
  const s = await api('/api/admin/settings');
  if (!Array.isArray(s.allowedLangs)) s.allowedLangs = ['c'];
  if (s.registerCode === undefined) s.registerCode = '';

  function draw() {
    ctx.page.innerHTML = `
      <div style="max-width:760px;display:flex;flex-direction:column;gap:18px">
        
        <!-- CÀI ĐẶT ĐĂNG KÝ TÀI KHOẢN -->
        <div class="panel pad" style="padding:20px;gap:14px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <b style="font-weight:800;font-size:16px">Đăng ký tài khoản mới</b>
              ${s.allowRegister 
                ? '<span class="vis-chip vis-chip--public">✓ Đang mở</span>'
                : '<span class="vis-chip vis-chip--danger">🔒 Đang khóa</span>'
              }
            </div>
            <button role="switch" aria-checked="${s.allowRegister}" aria-label="Cho phép đăng ký mới" class="switch ${s.allowRegister ? 'on' : ''}" data-toggle-register><span></span></button>
          </div>

          ${s.allowRegister ? `
            <div style="height:1px;background:var(--line)"></div>

            <div style="display:flex;flex-direction:column;gap:10px">
              <label style="display:flex;align-items:center;gap:10px;padding:11px 14px;background:var(--bg);border:1.5px solid ${!s.registerCode ? 'var(--ac)' : 'var(--line2)'};border-radius:var(--r-md);cursor:pointer">
                <input type="radio" name="reg_mode" value="free" ${!s.registerCode ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--ac);cursor:pointer">
                <span style="font-weight:700;font-size:14px;color:var(--fg)">🌐 Đăng ký tự do</span>
              </label>

              <label style="display:flex;flex-direction:column;gap:10px;padding:11px 14px;background:var(--bg);border:1.5px solid ${s.registerCode ? 'var(--ac)' : 'var(--line2)'};border-radius:var(--r-md);cursor:pointer">
                <div style="display:flex;align-items:center;gap:10px">
                  <input type="radio" name="reg_mode" value="code" ${s.registerCode ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--ac);cursor:pointer">
                  <span style="font-weight:700;font-size:14px;color:var(--fg)">🔒 Yêu cầu mã mời hệ thống</span>
                </div>
                ${s.registerCode !== '' ? `
                  <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-left:27px" onclick="event.stopPropagation()">
                    <input type="text" class="input font-mono" data-reg-code-input value="${esc(s.registerCode)}" placeholder="vd. MJ-2026" style="flex:1 1 180px;height:36px;font-size:14px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase" />
                    <button class="btn-line" type="button" style="height:36px" data-copy-code>Sao chép</button>
                    <button class="btn-line" type="button" style="height:36px" data-regen-code>Tạo mã ngẫu nhiên</button>
                  </div>
                ` : ''}
              </label>
            </div>
          ` : ''}
        </div>

        <!-- NGÔN NGỮ LẬP TRÌNH -->
        <div class="panel pad" style="padding:20px;gap:12px">
          <b style="font-weight:800;font-size:16px">Ngôn ngữ lập trình</b>
          <div style="display:flex;flex-direction:column;gap:10px">
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="c" ${s.allowedLangs.includes('c') ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
              <span style="font-weight:600">C (C11)</span>
              <span class="muted mono" style="font-size:12.5px">gcc -std=c11 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="cpp14" ${s.allowedLangs.includes('cpp14') ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
              <span style="font-weight:600">C++ (C++14)</span>
              <span class="muted mono" style="font-size:12.5px">g++ -std=c++14 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="cpp" ${s.allowedLangs.includes('cpp') ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
              <span style="font-weight:600">C++ (C++17)</span>
              <span class="muted mono" style="font-size:12.5px">g++ -std=c++17 -O2</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="py" ${s.allowedLangs.includes('py') ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
              <span style="font-weight:600">Python 3</span>
              <span class="muted mono" style="font-size:12.5px">python 3.11</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:14px">
              <input type="checkbox" data-lang-opt="pypy3" ${s.allowedLangs.includes('pypy3') ? 'checked' : ''} style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
              <span style="font-weight:600">PyPy 3</span>
              <span class="muted mono" style="font-size:12.5px">pypy 7.3 JIT</span>
            </label>
          </div>
        </div>

        <!-- THÔNG BÁO TRANG CHỦ -->
        <div class="panel pad" style="padding:20px;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <b style="font-weight:800;font-size:16px">Thông báo trang chủ</b>
            <span class="faint mono" style="font-size:12px" data-bcount>${s.banner.length}/200</span>
          </div>
          <textarea class="input" data-banner rows="3" maxlength="200" placeholder="Để trống để ẩn banner…" style="height:auto;padding:10px 12px;resize:vertical">${esc(s.banner)}</textarea>
          <div data-bpreview></div>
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
