import { api } from '../api.js?v=548eb69b';
import { esc, toast } from '../ui.js?v=b26a450b';
import { confirmDialog } from './kit.js?v=42739c4e';

export async function render(ctx) {
  ctx.setHead({ crumb: 'Hệ thống', title: 'Cài đặt hệ thống', actions: '<button class="btn-dark" data-save>Lưu thay đổi</button>' });
  const s = await api('/api/admin/settings');
  if (!Array.isArray(s.allowedLangs)) s.allowedLangs = ['c'];
  if (!Array.isArray(s.langCatalog) || !s.langCatalog.length) {
    s.langCatalog = [
      { id: 'c', name: 'C (C11)', runtime: 'gcc', defaultFlags: '-std=c11 -O2', defaultTimeMultiplier: 1.0, hasFlags: true },
      { id: 'cpp14', name: 'C++14', runtime: 'g++', defaultFlags: '-std=c++14 -O2', defaultTimeMultiplier: 1.0, hasFlags: true },
      { id: 'cpp', name: 'C++17', runtime: 'g++', defaultFlags: '-std=c++17 -O2', defaultTimeMultiplier: 1.0, hasFlags: true },
      { id: 'cpp20', name: 'C++20', runtime: 'g++', defaultFlags: '-std=c++20 -O2', defaultTimeMultiplier: 1.0, hasFlags: true },
      { id: 'py', name: 'Python 3', runtime: 'python3', defaultFlags: '', defaultTimeMultiplier: 3.0, hasFlags: false },
      { id: 'pypy3', name: 'PyPy 3', runtime: 'pypy3 JIT', defaultFlags: '', defaultTimeMultiplier: 2.0, hasFlags: false },
      { id: 'js', name: 'JavaScript (Node.js)', runtime: 'node', defaultFlags: '', defaultTimeMultiplier: 2.0, hasFlags: false },
    ];
  }
  if (!s.langConfig || typeof s.langConfig !== 'object') s.langConfig = {};
  for (const item of s.langCatalog) {
    if (!s.langConfig[item.id]) {
      s.langConfig[item.id] = {
        compileFlags: item.defaultFlags || '',
        timeMultiplier: item.defaultTimeMultiplier || 1.0,
      };
    }
  }

  function draw() {
    const rowsHtml = s.langCatalog.map((item) => {
      const enabled = s.allowedLangs.includes(item.id);
      const cfg = s.langConfig[item.id] || { compileFlags: item.defaultFlags || '', timeMultiplier: item.defaultTimeMultiplier || 1.0 };
      const flagsCell = item.hasFlags
        ? `<input class="ctl mono" data-lang-flags="${item.id}" value="${esc(cfg.compileFlags ?? item.defaultFlags ?? '')}" placeholder="${esc(item.defaultFlags || '')}" ${enabled ? '' : 'disabled'} style="width:100%;min-width:170px;height:32px;font-size:12.5px">`
        : `<span class="muted mono" style="font-size:12.5px">${esc(item.runtime)}</span>`;
      return `
        <tr style="${enabled ? '' : 'opacity:0.55'}">
          <td style="width:36px;text-align:center">
            <input type="checkbox" data-lang-opt="${item.id}" ${enabled ? 'checked' : ''} aria-label="Bật ${esc(item.name)}" style="width:17px;height:17px;accent-color:var(--accent);cursor:pointer">
          </td>
          <td style="white-space:nowrap">
            <span style="font-weight:700;font-size:14px">${esc(item.name)}</span>
          </td>
          <td>${flagsCell}</td>
          <td style="width:108px">
            <div style="display:flex;align-items:center;gap:4px">
              <input type="number" class="ctl mono" data-lang-mult="${item.id}" value="${esc(String(cfg.timeMultiplier ?? item.defaultTimeMultiplier ?? 1))}" min="0.5" max="10" step="0.5" ${enabled ? '' : 'disabled'} aria-label="Hệ số thời gian ${esc(item.name)}" style="width:70px;height:32px;font-size:12.5px;text-align:right">
              <span class="muted mono" style="font-size:12.5px">×</span>
            </div>
          </td>
        </tr>`;
    }).join('');

    ctx.page.innerHTML = `
      <div style="max-width:820px;display:flex;flex-direction:column;gap:18px">
        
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
        </div>

        <!-- NGÔN NGỮ LẬP TRÌNH -->
        <div class="panel pad" style="padding:20px;gap:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px">
              <b style="font-weight:800;font-size:16px">Ngôn ngữ lập trình</b>
              <span class="pill mono" style="font-size:12px">${s.allowedLangs.length}/${s.langCatalog.length}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn-sm" data-lang-preset="all">Tất cả</button>
              <button type="button" class="btn-sm" data-lang-preset="ccpp">Chỉ C/C++</button>
              <button type="button" class="btn-sm" data-lang-preset="reset">Mặc định</button>
            </div>
          </div>
          <div style="overflow-x:auto">
            <table class="tbl" style="width:100%">
              <thead>
                <tr>
                  <th style="width:36px"></th>
                  <th>Ngôn ngữ</th>
                  <th>Cờ biên dịch / Runtime</th>
                  <th style="width:108px">Hệ số TL</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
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
      draw();
      return;
    }
    const multEl = e.target.closest('[data-lang-mult]');
    if (multEl) {
      const lang = multEl.getAttribute('data-lang-mult');
      const v = Math.min(10, Math.max(0.5, Math.round((Number(multEl.value) || 1) * 10) / 10));
      multEl.value = String(v);
      s.langConfig[lang] = { ...(s.langConfig[lang] || {}), timeMultiplier: v };
    }
  });

  ctx.page.addEventListener('input', (e) => {
    if (e.target.matches('[data-banner]')) {
      s.banner = e.target.value;
      const cnt = ctx.page.querySelector('[data-bcount]');
      if (cnt) cnt.textContent = `${s.banner.length}/200`;
      drawPreview();
      return;
    }
    const flagsEl = e.target.closest('[data-lang-flags]');
    if (flagsEl) {
      const lang = flagsEl.getAttribute('data-lang-flags');
      s.langConfig[lang] = { ...(s.langConfig[lang] || {}), compileFlags: flagsEl.value };
      return;
    }
    const multEl = e.target.closest('[data-lang-mult]');
    if (multEl) {
      const lang = multEl.getAttribute('data-lang-mult');
      const n = Number(multEl.value);
      if (Number.isFinite(n) && n >= 0.5 && n <= 10) {
        s.langConfig[lang] = { ...(s.langConfig[lang] || {}), timeMultiplier: n };
      }
    }
  });

  ctx.page.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-register]')) {
      s.allowRegister = !s.allowRegister;
      draw();
      return;
    }
    const presetBtn = e.target.closest('[data-lang-preset]');
    if (presetBtn) {
      const p = presetBtn.getAttribute('data-lang-preset');
      if (p === 'all') {
        s.allowedLangs = s.langCatalog.map((i) => i.id);
      } else if (p === 'ccpp') {
        s.allowedLangs = ['c', 'cpp14', 'cpp', 'cpp20'];
      } else if (p === 'reset') {
        for (const item of s.langCatalog) {
          s.langConfig[item.id] = {
            compileFlags: item.defaultFlags || '',
            timeMultiplier: item.defaultTimeMultiplier || 1.0,
          };
        }
        toast('Đã đặt lại cờ biên dịch & hệ số thời gian về mặc định');
      }
      draw();
    }
  });

  ctx.actions().addEventListener('click', async (e) => {
    if (!e.target.closest('[data-save]')) return;
    const saveBtn = e.target.closest('[data-save]');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang lưu…';
    try {
      const payload = {
        allowRegister: s.allowRegister,
        registerCode: '',
        banner: s.banner,
        allowedLangs: s.allowedLangs,
        langConfig: s.langConfig,
      };
      Object.assign(s, await api('/api/admin/settings', { method: 'PUT', body: payload }));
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
