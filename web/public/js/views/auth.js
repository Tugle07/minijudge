import { api } from '../api.js?v=31';
import { esc, SPINNER, themeButton } from '../ui.js?v=31';

export async function render(ctx) {
  const { registerCodeRequired, allowRegister } = await api('/api/config');
  const state = { tab: 'login', showPw: false, loading: false, errors: {}, general: '', form: { user: '', pw: '', pw2: '', code: '' } };

  const field = (key, label, input, help) => `
    <label class="field"><span>${label}</span>${input}
      ${state.errors[key] ? `<span class="err-text">${esc(state.errors[key])}</span>` : help ? `<span class="help">${help}</span>` : ''}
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
          <div class="auth-box">
            <div class="auth-box-head">
              <div class="squircle-icon"><span class="logo-mark" aria-hidden="true"></span></div>
              <h2>${isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}</h2>
              <p class="muted">${isLogin ? 'Nhập tài khoản để tiếp tục luyện tập và chấm code trực tuyến.' : 'Tạo tài khoản mới để tham gia Lớp Cộng Đồng.'}</p>
            </div>

            ${
              allowRegister
                ? `<div class="segmented" role="tablist">
              <button role="tab" type="button" data-tab="login" class="${isLogin ? 'on' : ''}" aria-selected="${isLogin}">Đăng nhập</button>
              <button role="tab" type="button" data-tab="register" class="${isLogin ? '' : 'on'}" aria-selected="${!isLogin}">Tạo tài khoản</button>
            </div>`
                : ''
            }

            ${state.general ? `<div class="alert" role="alert"><b>!</b><span>${esc(state.general)}</span></div>` : ''}

            <form class="form" novalidate>
              ${field('user', 'Tên đăng nhập / MSSV', input('user', { html: 'autocomplete="username" placeholder="vd. 6751071001" inputmode="text" autofocus' }), isLogin ? '' : '3–24 ký tự: chữ, số hoặc dấu _')}
              ${field('pw', 'Mật khẩu', `<div class="pw-wrap">${input('pw', { html: `type="${pwType}" autocomplete="${isLogin ? 'current-password' : 'new-password'}" placeholder="${isLogin ? '' : 'Ít nhất 6 ký tự'}"` })}<button type="button" class="pw-toggle" data-pw aria-label="Ẩn/hiện mật khẩu">${state.showPw ? 'Ẩn' : 'Hiện'}</button></div>`)}
              ${isLogin ? '' : field('pw2', 'Nhập lại mật khẩu', input('pw2', { html: `type="${pwType}" autocomplete="new-password"` }))}
              ${isLogin || !registerCodeRequired ? '' : field('code', 'Mã lớp', input('code', { cls: 'code', html: 'placeholder="vd. K67-XXXX" autocomplete="off"' }), 'Lấy mã từ lớp trưởng (để trống nếu học tự do)')}
              <button class="btn-primary" type="submit" ${state.loading ? 'disabled' : ''} style="margin-top:4px">
                ${state.loading ? SPINNER : ''}<span>${state.loading ? (isLogin ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…') : isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}</span>
                <span aria-hidden="true" style="margin-left:4px">→</span>
              </button>
            </form>

            ${
              allowRegister
                ? `<p class="switch-line">${isLogin ? 'Chưa có tài khoản?' : 'Đã có tài khoản?'} <button type="button" data-tab="${isLogin ? 'register' : 'login'}">${isLogin ? 'Tạo tài khoản' : 'Đăng nhập'}</button></p>`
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
    if (tab) Object.assign(state, { tab: tab.dataset.tab, errors: {}, general: '' }), draw();
    if (e.target.closest('[data-pw]')) (state.showPw = !state.showPw), draw();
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
