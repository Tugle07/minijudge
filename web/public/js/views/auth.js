import { api } from '../api.js?v=31';
import { esc, SPINNER, themeButton } from '../ui.js?v=31';

export async function render(ctx) {
  const { registerCodeRequired, allowRegister } = await api('/api/config');
  const initialTab = (ctx.page === 'register' || location.hash.includes('register')) && allowRegister ? 'register' : 'login';
  const state = { tab: initialTab, showPw: false, loading: false, errors: {}, general: '', form: { user: '', pw: '', pw2: '', code: '' } };

  const field = (key, label, input, help, helpCls = '') => `
    <label class="field ${key}-field"><span>${label}</span>${input}
      ${state.errors[key] ? `<span class="err-text">${esc(state.errors[key])}</span>` : help ? `<span class="help ${helpCls}">${help}</span>` : ''}
    </label>`;
  const input = (key, attrs) =>
    `<input class="input ${state.errors[key] ? 'err' : ''} ${attrs.cls || ''}" name="${key}" value="${esc(state.form[key])}" ${attrs.html || ''} />`;

  function draw() {
    const isLogin = state.tab === 'login';
    const pwType = state.showPw ? 'text' : 'password';
    ctx.view.innerHTML = `
      <div class="auth">
        <header class="auth-topbar">
          <div class="brand">
            <span class="logo-mark" aria-hidden="true">⚡</span>
            <span class="logo-text">MiniJudge</span>
          </div>
          ${themeButton()}
        </header>

        <main class="auth-center">
          <div class="auth-box" data-tab="${state.tab}">
            <div class="auth-box-head">
              <div class="squircle-icon"><span class="logo-mark" aria-hidden="true"></span></div>
              <h2>${isLogin ? 'Đăng nhập' : 'Đăng ký tài khoản'}</h2>
              <p class="muted">${isLogin ? 'Nhập tài khoản để tiếp tục luyện tập và chấm code trực tuyến.' : 'Đăng ký nhanh để tham gia học và luyện code tại Lớp Cộng Đồng.'}</p>
            </div>

            ${
              allowRegister
                ? `<div class="segmented" role="tablist" data-active="${state.tab}">
              <div class="glider" aria-hidden="true"></div>
              <button role="tab" type="button" data-tab="login" class="${isLogin ? 'on' : ''}" aria-selected="${isLogin}">Đăng nhập</button>
              <button role="tab" type="button" data-tab="register" class="${!isLogin ? 'on' : ''}" aria-selected="${!isLogin}">Đăng ký</button>
            </div>`
                : ''
            }

            ${state.general ? `<div class="alert" role="alert"><b>!</b><span>${esc(state.general)}</span></div>` : ''}

            <form class="form" novalidate>
              ${field('user', 'Tên đăng nhập / MSSV', input('user', { html: 'autocomplete="username" placeholder="vd. 6751071001" inputmode="text" autofocus' }), isLogin ? '' : '3–24 ký tự: chữ, số hoặc dấu _', 'user-help')}
              ${field('pw', 'Mật khẩu', `<div class="pw-wrap">${input('pw', { html: `type="${pwType}" autocomplete="${isLogin ? 'current-password' : 'new-password'}" placeholder="${isLogin ? '' : 'Ít nhất 6 ký tự'}"` })}<button type="button" class="pw-toggle" data-pw aria-label="Ẩn/hiện mật khẩu">${state.showPw ? 'Ẩn' : 'Hiện'}</button></div>`)}

              <div class="register-only">
                ${field('pw2', 'Nhập lại mật khẩu', input('pw2', { html: `type="${pwType}" autocomplete="new-password" placeholder="Nhập lại mật khẩu vừa đặt"` }))}
                ${!registerCodeRequired ? '' : field('code', 'Mã lớp', input('code', { cls: 'code', html: 'placeholder="vd. K67-XXXX" autocomplete="off"' }), 'Lấy mã từ lớp trưởng (để trống nếu học tự do)')}
              </div>

              <button class="btn-primary" type="submit" ${state.loading ? 'disabled' : ''} style="margin-top:4px">
                ${state.loading ? SPINNER : ''}<span class="btn-text">${state.loading ? (isLogin ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…') : isLogin ? 'Đăng nhập' : 'Đăng ký ngay'}</span>
                <span aria-hidden="true" style="margin-left:4px">→</span>
              </button>
            </form>

            ${
              allowRegister
                ? `<p class="switch-line">${isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'} <button type="button" data-tab="${isLogin ? 'register' : 'login'}">${isLogin ? 'Đăng ký ngay' : 'Đăng nhập ngay'}</button></p>`
                : '<p class="switch-line">Lớp đang tạm khóa đăng ký mới. Liên hệ lớp trưởng nếu bạn chưa có tài khoản.</p>'
            }

            <div class="auth-card-footer">
              Dành cho sinh viên UTC2 và người học tự do tại <b>Lớp Cộng Đồng</b>.
            </div>
          </div>
        </main>

        <footer class="auth-footer">
          MiniJudge — Luyện C mỗi ngày · Kỹ thuật Lập trình & Thuật toán
        </footer>
      </div>`;
  }

  function setTab(nextTab) {
    if (state.tab === nextTab) return;
    state.tab = nextTab;
    state.errors = {};
    state.general = '';
    try {
      history.replaceState(null, '', `#/${state.tab}`);
    } catch {}

    const isLogin = state.tab === 'login';
    const authBox = ctx.view.querySelector('.auth-box');
    if (authBox) authBox.dataset.tab = state.tab;

    const segmented = ctx.view.querySelector('.segmented');
    if (segmented) {
      segmented.dataset.active = state.tab;
      segmented.querySelectorAll('button[data-tab]').forEach((btn) => {
        const active = btn.dataset.tab === state.tab;
        btn.classList.toggle('on', active);
        btn.setAttribute('aria-selected', active);
      });
    }

    const h2 = ctx.view.querySelector('.auth-box-head h2');
    if (h2) h2.textContent = isLogin ? 'Đăng nhập' : 'Đăng ký tài khoản';

    const pMuted = ctx.view.querySelector('.auth-box-head p.muted');
    if (pMuted) {
      pMuted.textContent = isLogin
        ? 'Nhập tài khoản để tiếp tục luyện tập và chấm code trực tuyến.'
        : 'Đăng ký nhanh để tham gia học và luyện code tại Lớp Cộng Đồng.';
    }

    const userHelp = ctx.view.querySelector('.user-help');
    if (userHelp) userHelp.textContent = isLogin ? '' : '3–24 ký tự: chữ, số hoặc dấu _';

    const submitSpan = ctx.view.querySelector('.btn-primary .btn-text');
    if (submitSpan) submitSpan.textContent = isLogin ? 'Đăng nhập' : 'Đăng ký ngay';

    const switchLine = ctx.view.querySelector('.switch-line');
    if (switchLine && allowRegister) {
      switchLine.innerHTML = `${isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'} <button type="button" data-tab="${isLogin ? 'register' : 'login'}">${isLogin ? 'Đăng ký ngay' : 'Đăng nhập ngay'}</button>`;
    }

    // Clear alert and errors
    const alert = ctx.view.querySelector('.auth-box .alert');
    if (alert) alert.remove();
    ctx.view.querySelectorAll('.err-text').forEach((el) => el.remove());
    ctx.view.querySelectorAll('.input.err').forEach((el) => el.classList.remove('err'));
  }

  function togglePw() {
    state.showPw = !state.showPw;
    const type = state.showPw ? 'text' : 'password';
    ctx.view.querySelectorAll('input[name="pw"], input[name="pw2"]').forEach((inp) => (inp.type = type));
    const pwBtn = ctx.view.querySelector('[data-pw]');
    if (pwBtn) pwBtn.textContent = state.showPw ? 'Ẩn' : 'Hiện';
  }

  async function submit() {
    const isLogin = state.tab === 'login';
    const { user, pw, pw2, code } = state.form;
    const errors = {};
    if (!user.trim()) errors.user = 'Nhập tên đăng nhập';
    if (!pw) errors.pw = 'Nhập mật khẩu';
    if (!isLogin && pw2 !== pw) errors.pw2 = 'Mật khẩu nhập lại không khớp';
    if (Object.keys(errors).length) return Object.assign(state, { errors }), draw();

    Object.assign(state, { loading: true, errors: {}, general: '' });
    draw();
    try {
      const body = { username: user.trim(), password: pw, code };
      const res = await api(isLogin ? '/api/login' : '/api/register', { method: 'POST', body });
      ctx.onLoggedIn(res);
    } catch (err) {
      Object.assign(state, { loading: false, errors: err.fields || {}, general: err.status === 429 ? err.message : '' });
      if (!Object.keys(state.errors).length && !state.general) state.general = err.message;
      draw();
    }
  }

  const onInput = (e) => {
    if (!e.target.name) return;
    state.form[e.target.name] = e.target.value;
    if (state.errors[e.target.name]) {
      delete state.errors[e.target.name];
      e.target.classList.remove('err');
    }
  };

  const onClick = (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      setTab(tab.dataset.tab);
    }
    if (e.target.closest('[data-pw]')) {
      togglePw();
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    if (!state.loading) submit();
  };

  ctx.view.addEventListener('input', onInput);
  ctx.view.addEventListener('click', onClick);
  ctx.view.addEventListener('submit', onSubmit);
  draw();
  return () => {
    ctx.view.removeEventListener('input', onInput);
    ctx.view.removeEventListener('click', onClick);
    ctx.view.removeEventListener('submit', onSubmit);
  };
}
