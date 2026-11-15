import { api } from '../api.js?v=31';
import { esc, SPINNER, themeButton } from '../ui.js?v=31';

function waveSpans(text) {
  return text
    .split('')
    .map((ch, i) => `<span style="transition-delay:${i * 15}ms">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`)
    .join('');
}

export async function render(ctx) {
  const { allowRegister } = await api('/api/config');
  const initialTab = (ctx.page === 'register' || location.hash.includes('register')) && allowRegister ? 'register' : 'login';
  const state = { tab: initialTab, showPw: false, loading: false, errors: {}, general: '', form: { user: '', pw: '', pw2: '', code: '' } };

  const queryErr = ctx.query?.get('error');
  if (queryErr) state.general = queryErr;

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
              <div class="form-control">
                <input class="input ${state.errors.user ? 'err' : ''}" name="user" value="${esc(state.form.user)}" required placeholder=" " autocomplete="username" autofocus />
                <label class="floating-label">${waveSpans('Tên đăng nhập')}</label>
                <fieldset class="notch-box" aria-hidden="true"><legend><span>Tên đăng nhập</span></legend></fieldset>
                ${state.errors.user ? `<span class="err-text">${esc(state.errors.user)}</span>` : ''}
              </div>

              <div class="form-control">
                <input class="input ${state.errors.pw ? 'err' : ''}" type="${pwType}" name="pw" value="${esc(state.form.pw)}" required placeholder=" " autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
                <label class="floating-label">${waveSpans('Mật khẩu')}</label>
                <fieldset class="notch-box" aria-hidden="true"><legend><span>Mật khẩu</span></legend></fieldset>
                <button type="button" class="pw-toggle" data-pw aria-label="Ẩn/hiện mật khẩu">${state.showPw ? 'Ẩn' : 'Hiện'}</button>
                ${state.errors.pw ? `<span class="err-text">${esc(state.errors.pw)}</span>` : ''}
              </div>

              <div class="register-only">
                <div class="form-control">
                  <input class="input ${state.errors.pw2 ? 'err' : ''}" type="${pwType}" name="pw2" value="${esc(state.form.pw2)}" placeholder=" " autocomplete="new-password" />
                  <label class="floating-label">${waveSpans('Nhập lại mật khẩu')}</label>
                  <fieldset class="notch-box" aria-hidden="true"><legend><span>Nhập lại mật khẩu</span></legend></fieldset>
                  ${state.errors.pw2 ? `<span class="err-text">${esc(state.errors.pw2)}</span>` : ''}
                </div>

                <div class="form-control">
                  <input class="input code ${state.errors.code ? 'err' : ''}" name="code" value="${esc(state.form.code)}" placeholder=" " autocomplete="off" />
                  <label class="floating-label">${waveSpans('Mã giới thiệu')}</label>
                  <fieldset class="notch-box" aria-hidden="true"><legend><span>Mã giới thiệu</span></legend></fieldset>
                  ${state.errors.code ? `<span class="err-text">${esc(state.errors.code)}</span>` : '<span class="help-text">Không bắt buộc (để trống nếu học tự do)</span>'}
                </div>
              </div>

              <button class="btn-primary" type="submit" ${state.loading ? 'disabled' : ''} style="margin-top:6px">
                ${state.loading ? SPINNER : ''}<span class="btn-text">${state.loading ? (isLogin ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…') : isLogin ? 'Đăng nhập' : 'Đăng ký ngay'}</span>
                <span aria-hidden="true" style="margin-left:4px">→</span>
              </button>

              <div class="auth-divider"><span>HOẶC</span></div>

              <a href="/api/auth/google/login" class="btn-google">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>Tiếp tục với Google</span>
              </a>
            </form>

            <div class="auth-card-footer">
              Hệ thống chấm code & luyện thuật toán tự động · <b>Lớp Cộng Đồng</b>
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

    const submitSpan = ctx.view.querySelector('.btn-primary .btn-text');
    if (submitSpan) submitSpan.textContent = isLogin ? 'Đăng nhập' : 'Đăng ký ngay';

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
      const errSpan = e.target.closest('.form-control')?.querySelector('.err-text');
      if (errSpan) errSpan.remove();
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
