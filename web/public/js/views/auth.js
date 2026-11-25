import { api } from '../api.js?v=548eb69b';
import { esc, SPINNER } from '../ui.js?v=b772bd8a';

export async function render(ctx) {
  const { allowRegister } = await api('/api/config');
  const initialTab = (ctx.page === 'register' || location.hash.includes('register')) && allowRegister ? 'register' : 'login';
  const hasAuthTrigger = ctx.query?.get('error') || ctx.query?.get('form') === '1' || location.hash.includes('register');
  const initialViewMode = hasAuthTrigger ? 'auth' : 'hero';

  const state = {
    viewMode: initialViewMode, // 'hero' | 'auth'
    tab: initialTab,
    showPw: false,
    loading: false,
    errors: {},
    general: '',
    form: { user: '', pw: '', pw2: '', code: '', role: 'student' }
  };

  const queryErr = ctx.query?.get('error');
  if (queryErr) state.general = queryErr;

  function draw() {
    const isLogin = state.tab === 'login';
    const pwType = state.showPw ? 'text' : 'password';
    const isHero = state.viewMode === 'hero';

    ctx.view.innerHTML = `
      <div class="auth" data-mode="${state.viewMode}">
        <main class="auth-center" id="authCenter">
          <!-- MÀN HÌNH 1: BỨC TRANH GIỚI THIỆU TOÀN MÀN HÌNH (HERO POSTER SHOWCASE) -->
          <div class="hero-container" id="hero">
            <div class="hero-canvas">
              <div class="hero-content">
                <!-- Brand Display Title: Mini in white, Judge in electric cyan -->
                <div class="hero-brand-wrap">
                  <h1 class="hero-brand">
                    <span class="brand-mini">Mini</span><span class="brand-judge">Judge</span>
                  </h1>
                </div>

                <!-- Headings -->
                <div class="hero-headings">
                  <h2 class="hero-slogan">Ngồi vào bàn và code đi</h2>
                  <p class="hero-subtag">Chỉ có không ngừng luyện tập mới khiến bạn tiến bộ hằng ngày.</p>
                </div>

                <!-- CTA Button -->
                <div class="hero-cta-group" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
                  <button class="btn-start" id="btnStart" type="button">
                    Bắt đầu ngay
                  </button>
                  <a class="btn-start" href="#/playground" style="background:rgba(15,23,42,0.72);backdrop-filter:blur(8px);border:1.5px solid rgba(255,255,255,0.28);color:#fff;text-decoration:none;display:inline-flex;align-items:center;gap:8px">
                    <span>⚡ Code Online</span>
                  </a>
                </div>
              </div>

              <!-- Tương tác trực tiếp: Click vào Mặt trời (ban ngày) hoặc Mặt trăng (buổi tối) ngoài cửa sổ để đổi thời khắc -->
              <div class="hero-stage" aria-hidden="true">
                <button class="celestial-toggle" id="btnCelestial" type="button" aria-label="Chuyển đổi Ngày / Đêm"></button>
              </div>
            </div>
          </div>

          <!-- MÀN HÌNH 2: AUTH CARD MỞ RỘNG (CLICK NGOÀI SẼ QUAY LẠI) -->
          <div class="auth-box ${isHero ? 'hidden-state' : ''}" id="authBox" data-tab="${state.tab}">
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
              <div class="input-group form-control" data-field="user">
                <input class="input ${state.errors.user && isLogin ? 'err' : ''}" name="user" value="${esc(state.form.user)}" required placeholder=" " autocomplete="username" />
                <label class="user-label">Tên đăng nhập</label>
                <div class="field-rules user-rules">
                  <span class="rule-chip" data-rule="len"><span class="rule-icon">•</span> 3–24 ký tự</span>
                  <span class="rule-chip" data-rule="chars"><span class="rule-icon">•</span> Chữ không dấu, số, _</span>
                </div>
                ${isLogin && state.errors.user ? `<span class="err-text">${esc(state.errors.user)}</span>` : ''}
                ${!isLogin && state.errors.user && !['Nhập tên đăng nhập', 'invalid'].includes(state.errors.user) ? `<span class="err-text">${esc(state.errors.user)}</span>` : ''}
              </div>

              <div class="input-group form-control" data-field="pw">
                <input class="input ${state.errors.pw && isLogin ? 'err' : ''}" type="${pwType}" name="pw" value="${esc(state.form.pw)}" required placeholder=" " autocomplete="${isLogin ? 'current-password' : 'new-password'}" />
                <label class="user-label">Mật khẩu</label>
                <button type="button" class="pw-toggle" data-pw aria-label="Ẩn/hiện mật khẩu">${state.showPw ? 'Ẩn' : 'Hiện'}</button>
                <div class="field-rules pw-rules">
                  <div class="pw-meter"><div class="pw-meter-bar"></div></div>
                  <div class="pw-rules-grid">
                    <span class="rule-chip" data-rule="len"><span class="rule-icon">•</span> Tối thiểu 8 ký tự</span>
                    <span class="rule-chip" data-rule="upper"><span class="rule-icon">•</span> Tối thiểu 1 chữ in hoa</span>
                    <span class="rule-chip" data-rule="num"><span class="rule-icon">•</span> Tối thiểu 1 chữ số</span>
                    <span class="rule-chip" data-rule="special"><span class="rule-icon">•</span> Tối thiểu 1 ký tự đặc biệt</span>
                  </div>
                </div>
                ${isLogin && state.errors.pw ? `<span class="err-text">${esc(state.errors.pw)}</span>` : ''}
                ${!isLogin && state.errors.pw && !['Nhập mật khẩu', 'invalid'].includes(state.errors.pw) ? `<span class="err-text">${esc(state.errors.pw)}</span>` : ''}
              </div>

              <div class="register-only"><div class="register-inner">
                <div class="input-group form-control" data-field="pw2">
                  <input class="input ${state.errors.pw2 && isLogin ? 'err' : ''}" type="${pwType}" name="pw2" value="${esc(state.form.pw2)}" ${!isLogin ? 'required' : ''} placeholder=" " autocomplete="new-password" />
                  <label class="user-label">Nhập lại mật khẩu</label>
                  <div class="field-rules pw2-rules">
                    <span class="rule-chip" data-rule="match"><span class="rule-icon">•</span> <span class="rule-text">Trùng khớp với mật khẩu trên</span></span>
                  </div>
                  ${!isLogin && state.errors.pw2 && !['Nhập lại mật khẩu', 'invalid'].includes(state.errors.pw2) ? `<span class="err-text">${esc(state.errors.pw2)}</span>` : ''}
                </div>

                <div class="input-group form-control" data-field="role">
                  <div style="font-size:12.5px;font-weight:600;color:var(--fg2);margin-bottom:6px">Loại tài khoản đăng ký</div>
                  <div role="radiogroup" aria-label="Loại tài khoản" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                    <button type="button" role="radio" data-reg-role="student" aria-checked="${state.form.role !== 'teacher'}" class="auth-role-opt ${state.form.role !== 'teacher' ? 'on' : ''}" style="display:flex;align-items:center;justify-content:center;gap:7px;height:40px;border-radius:var(--r-sm);border:1.5px solid ${state.form.role !== 'teacher' ? 'var(--accent)' : 'var(--line2)'};background:${state.form.role !== 'teacher' ? 'color-mix(in oklch, var(--accent) 14%, var(--bg))' : 'var(--bg)'};color:var(--fg);font-size:13.5px;font-weight:600;cursor:pointer;transition:all .15s">
                      <span>🎓 Sinh viên</span>
                    </button>
                    <button type="button" role="radio" data-reg-role="teacher" aria-checked="${state.form.role === 'teacher'}" class="auth-role-opt ${state.form.role === 'teacher' ? 'on' : ''}" style="display:flex;align-items:center;justify-content:center;gap:7px;height:40px;border-radius:var(--r-sm);border:1.5px solid ${state.form.role === 'teacher' ? 'var(--accent)' : 'var(--line2)'};background:${state.form.role === 'teacher' ? 'color-mix(in oklch, var(--accent) 14%, var(--bg))' : 'var(--bg)'};color:var(--fg);font-size:13.5px;font-weight:600;cursor:pointer;transition:all .15s">
                      <span>👨‍🏫 Giảng viên</span>
                    </button>
                  </div>
                  <span class="help-text" data-role-help>${state.form.role === 'teacher' ? 'Tạo lớp học riêng, biên soạn học liệu, giao bài và tổ chức thi.' : 'Tham gia lớp học, luyện bài tập và thi trực tuyến.'}</span>
                </div>

                <div class="input-group form-control" data-field="code">
                  <input class="input code ${state.errors.code ? 'err' : ''}" name="code" value="${esc(state.form.code)}" placeholder=" " autocomplete="off" />
                  <label class="user-label">Mã giới thiệu</label>
                  ${state.errors.code ? `<span class="err-text">${esc(state.errors.code)}</span>` : '<span class="help-text">Không bắt buộc (để trống nếu học tự do)</span>'}
                </div>
              </div></div>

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
      </div>`;
    updateLiveRules();
  }

  function updateLiveRules() {
    if (state.tab !== 'register') return;
    const { user, pw, pw2 } = state.form;

    // 1. Tên đăng nhập
    const userRules = ctx.view.querySelector('.user-rules');
    if (userRules) {
      const u = (user || '').trim();
      const lenOk = u.length >= 3 && u.length <= 24;
      const charsOk = u.length > 0 && /^[A-Za-z0-9_]+$/.test(u);

      const lenChip = userRules.querySelector('[data-rule="len"]');
      const charsChip = userRules.querySelector('[data-rule="chars"]');

      if (lenChip) {
        lenChip.classList.toggle('pass', lenOk);
        lenChip.querySelector('.rule-icon').textContent = lenOk ? '✓' : '•';
      }
      if (charsChip) {
        charsChip.classList.toggle('pass', charsOk);
        charsChip.querySelector('.rule-icon').textContent = charsOk ? '✓' : '•';
      }
    }

    // 2. Mật khẩu
    const pwRules = ctx.view.querySelector('.pw-rules');
    if (pwRules) {
      const p = pw || '';
      const lenOk = p.length >= 8;
      const upperOk = /[A-Z]/.test(p);
      const numOk = /[0-9]/.test(p);
      const specialOk = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(p);

      const lenChip = pwRules.querySelector('[data-rule="len"]');
      const upperChip = pwRules.querySelector('[data-rule="upper"]');
      const numChip = pwRules.querySelector('[data-rule="num"]');
      const specialChip = pwRules.querySelector('[data-rule="special"]');

      if (lenChip) {
        lenChip.classList.toggle('pass', lenOk);
        lenChip.querySelector('.rule-icon').textContent = lenOk ? '✓' : '•';
      }
      if (upperChip) {
        upperChip.classList.toggle('pass', upperOk);
        upperChip.querySelector('.rule-icon').textContent = upperOk ? '✓' : '•';
      }
      if (numChip) {
        numChip.classList.toggle('pass', numOk);
        numChip.querySelector('.rule-icon').textContent = numOk ? '✓' : '•';
      }
      if (specialChip) {
        specialChip.classList.toggle('pass', specialOk);
        specialChip.querySelector('.rule-icon').textContent = specialOk ? '✓' : '•';
      }

      const score = (lenOk ? 1 : 0) + (upperOk ? 1 : 0) + (numOk ? 1 : 0) + (specialOk ? 1 : 0);
      const bar = pwRules.querySelector('.pw-meter-bar');
      if (bar) {
        bar.style.width = p.length === 0 ? '0%' : `${score * 25}%`;
        const colors = ['#f87171', '#fb923c', '#facc15', '#4ade80'];
        bar.style.backgroundColor = colors[Math.max(0, score - 1)] || '#f87171';
        bar.style.boxShadow = `0 0 10px ${colors[Math.max(0, score - 1)] || '#f87171'}`;
      }
    }

    // 3. Nhập lại mật khẩu
    const pw2Rules = ctx.view.querySelector('.pw2-rules');
    if (pw2Rules) {
      const p = pw || '';
      const p2 = pw2 || '';
      const matchOk = p.length > 0 && p2.length > 0 && p2 === p;
      const matchChip = pw2Rules.querySelector('[data-rule="match"]');
      if (matchChip) {
        matchChip.classList.toggle('pass', matchOk);
        matchChip.querySelector('.rule-icon').textContent = matchOk ? '✓' : '•';
        const txt = matchChip.querySelector('.rule-text');
        if (txt) {
          txt.textContent = matchOk
            ? 'Mật khẩu trùng khớp'
            : 'Trùng khớp với mật khẩu trên';
        }
      }
    }
  }

  function checkAutofill() {
    const authBox = ctx.view.querySelector('.auth-box');
    if (!authBox) return;
    authBox.querySelectorAll('.input').forEach((inp) => {
      const label = inp.closest('.form-control')?.querySelector('.user-label');
      if (!label) return;
      if (inp.value && inp.value.trim().length > 0) {
        label.classList.add('floated');
      } else if (!inp.matches(':focus')) {
        label.classList.remove('floated');
      }
    });
  }

  function expandAuth() {
    state.viewMode = 'auth';
    const authWrapper = ctx.view.querySelector('.auth');
    if (authWrapper) authWrapper.dataset.mode = 'auth';
    const authBox = ctx.view.querySelector('.auth-box');
    if (authBox) {
      authBox.classList.remove('hidden-state');
      setTimeout(checkAutofill, 50);
      setTimeout(checkAutofill, 250);
    }
  }

  function collapseAuth() {
    if (state.viewMode !== 'auth') return;
    const authWrapper = ctx.view.querySelector('.auth');
    if (authWrapper) authWrapper.dataset.mode = 'hero';
    const authBox = ctx.view.querySelector('.auth-box');
    if (!authBox || authBox.classList.contains('hidden-state')) return;
    state.viewMode = 'hero';
    authBox.classList.add('hidden-state');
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

    /* Chữ vừa đổi hiện mờ dần thay vì nhảy tức thì. */
    for (const el of [h2, pMuted, submitSpan]) {
      if (!el) continue;
      el.classList.remove('swap-in');
      void el.offsetWidth;
      el.classList.add('swap-in');
    }

    // Clear alert and errors
    const alert = ctx.view.querySelector('.auth-box .alert');
    if (alert) alert.remove();
    ctx.view.querySelectorAll('.err-text').forEach((el) => el.remove());
    ctx.view.querySelectorAll('.input.err').forEach((el) => el.classList.remove('err'));
    ctx.view.querySelectorAll('.form-control.show-rules').forEach((el) => el.classList.remove('show-rules'));
    updateLiveRules();
    setupTiltCards();
  }

  function setupTiltCards() {
    const cards = ctx.view.querySelectorAll('.tilt-card');
    cards.forEach(card => {
      const glare = card.querySelector('.tilt-card-glare');

      const onMove = (e) => {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const cx = rect.width / 2;
        const cy = rect.height / 2;

        const rotateX = ((y - cy) / cy) * -11;
        const rotateY = ((x - cx) / cx) * 11;

        card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-8px) scale3d(1.025, 1.025, 1.025)`;

        if (glare) {
          glare.style.opacity = '1';
          glare.style.background = `radial-gradient(circle 280px at ${x}px ${y}px, rgba(255, 255, 255, 0.16), transparent 70%)`;
        }
      };

      const onLeave = () => {
        card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0) scale3d(1, 1, 1)';
        if (glare) glare.style.opacity = '0';
      };

      card.addEventListener('mousemove', onMove);
      card.addEventListener('mouseleave', onLeave);
    });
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

    if (isLogin) {
      if (!user.trim()) errors.user = 'Nhập tên đăng nhập';
      if (!pw) errors.pw = 'Nhập mật khẩu';
    } else {
      const u = user.trim();
      const lenOk = u.length >= 3 && u.length <= 24;
      const charsOk = u.length > 0 && /^[A-Za-z0-9_]+$/.test(u);
      if (!lenOk || !charsOk) {
        errors.user = 'invalid';
      }

      const pLen = pw.length;
      const pLenOk = pLen >= 8;
      const upperOk = /[A-Z]/.test(pw);
      const numOk = /[0-9]/.test(pw);
      const specialOk = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pw);
      if (!pLenOk || !upperOk || !numOk || !specialOk) {
        errors.pw = 'invalid';
      }

      if (!pw2 || pw2 !== pw) {
        errors.pw2 = 'invalid';
      }
    }

    if (Object.keys(errors).length) {
      if (!isLogin) {
        state.general = 'Vui lòng hoàn thành đủ các yêu cầu đăng ký bên dưới';
        const firstField = errors.user ? 'user' : (errors.pw ? 'pw' : (errors.pw2 ? 'pw2' : null));
        draw();
        if (firstField) {
          setTimeout(() => {
            const ctrl = ctx.view.querySelector(`.form-control[data-field="${firstField}"]`);
            if (ctrl) {
              ctrl.classList.add('show-rules');
              ctrl.querySelector('input')?.focus();
            }
          }, 40);
        }
        return;
      } else {
        Object.assign(state, { errors });
      }
      draw();
      return;
    }

    Object.assign(state, { loading: true, errors: {}, general: '' });
    draw();
    try {
      const body = { username: user.trim(), password: pw, code, role: state.form.role || 'student' };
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
    const label = e.target.closest('.form-control')?.querySelector('.user-label');
    if (label) {
      if (e.target.value && e.target.value.length > 0) {
        label.classList.add('floated');
      } else if (!e.target.matches(':focus')) {
        label.classList.remove('floated');
      }
    }
    if (state.errors[e.target.name]) {
      delete state.errors[e.target.name];
      e.target.classList.remove('err');
      const errSpan = e.target.closest('.form-control')?.querySelector('.err-text');
      if (errSpan) errSpan.remove();
    }

    if (state.tab === 'register') {
      const ctrl = e.target.closest('.form-control');
      if (ctrl) {
        // Chỉ hiện điều kiện khi click vào ô đó và bắt đầu nhập (value.length > 0)
        if (e.target.value.length > 0) {
          ctrl.classList.add('show-rules');
        } else {
          ctrl.classList.remove('show-rules');
        }
      }
    }

    updateLiveRules();
  }

  const onFocusIn = (e) => {
    if (!e.target.name || state.tab !== 'register') return;
    const ctrl = e.target.closest('.form-control');
    if (!ctrl) return;
    // Khi click vào ô đó và đã có ký tự (đang nhập dở)
    if (e.target.value.length > 0) {
      ctrl.classList.add('show-rules');
    }
  };

  const onFocusOut = (e) => {
    if (e.target.classList?.contains('input')) {
      const label = e.target.closest('.form-control')?.querySelector('.user-label');
      if (label && (!e.target.value || e.target.value.length === 0)) {
        label.classList.remove('floated');
      }
    }
    if (!e.target.name || state.tab !== 'register') return;
    const ctrl = e.target.closest('.form-control');
    if (!ctrl) return;
    // Đợi nhẹ để tránh mất khi click toggle ẩn/hiện mật khẩu
    setTimeout(() => {
      if (!ctrl.contains(document.activeElement)) {
        ctrl.classList.remove('show-rules');
      }
    }, 120);
  };

  const onAnimationStart = (e) => {
    if (e.animationName === 'onAutoFillStart') {
      const label = e.target.closest('.form-control')?.querySelector('.user-label');
      if (label) label.classList.add('floated');
    } else if (e.animationName === 'onAutoFillCancel') {
      if (!e.target.value) {
        const label = e.target.closest('.form-control')?.querySelector('.user-label');
        if (label) label.classList.remove('floated');
      }
    }
  };

  let mouseDownTarget = null;
  const onMouseDown = (e) => {
    mouseDownTarget = e.target;
  };

  const onClick = (e) => {
    const btnCelestial = e.target.closest('#btnCelestial, #btnHeroTheme');
    if (btnCelestial) {
      e.preventDefault();
      e.stopPropagation();
      const current = document.documentElement.dataset.theme || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('mj-theme-v2', next); } catch {}
      return;
    }

    const btnStart = e.target.closest('#btnStart');
    if (btnStart) {
      e.preventDefault();
      e.stopPropagation();
      expandAuth();
      return;
    }

    // Click ngoài vòng form là sẽ quay lại giới thiệu:
    // CHỈ đóng khi CẢ mousedown lẫn mouseup/click đều diễn ra ở ngoài form!
    if (state.viewMode === 'auth') {
      const authBox = ctx.view.querySelector('.auth-box');
      const startedInside = authBox && mouseDownTarget && authBox.contains(mouseDownTarget);
      const endedInside = authBox && authBox.contains(e.target);
      if (authBox && !startedInside && !endedInside) {
        collapseAuth();
        mouseDownTarget = null;
        return;
      }
    }
    mouseDownTarget = null;

    const tab = e.target.closest('[data-tab]');
    if (tab) {
      setTab(tab.dataset.tab);
    }
    const roleBtn = e.target.closest('[data-reg-role]');
    if (roleBtn) {
      const nextRole = roleBtn.dataset.regRole === 'teacher' ? 'teacher' : 'student';
      state.form.role = nextRole;
      ctx.view.querySelectorAll('[data-reg-role]').forEach((btn) => {
        const active = btn.dataset.regRole === nextRole;
        btn.classList.toggle('on', active);
        btn.setAttribute('aria-checked', String(active));
        btn.style.borderColor = active ? 'var(--accent)' : 'var(--line2)';
        btn.style.background = active ? 'color-mix(in oklch, var(--accent) 14%, var(--bg))' : 'var(--bg)';
      });
      const helpEl = ctx.view.querySelector('[data-role-help]');
      if (helpEl) {
        helpEl.textContent =
          nextRole === 'teacher'
            ? 'Tạo lớp học riêng, biên soạn học liệu, giao bài và tổ chức thi.'
            : 'Tham gia lớp học, luyện bài tập và thi trực tuyến.';
      }
    }
    if (e.target.closest('[data-pw]')) {
      togglePw();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && state.viewMode === 'auth') {
      collapseAuth();
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    if (!state.loading) submit();
  };

  ctx.view.addEventListener('input', onInput);
  ctx.view.addEventListener('focusin', onFocusIn);
  ctx.view.addEventListener('focusout', onFocusOut);
  ctx.view.addEventListener('animationstart', onAnimationStart);
  ctx.view.addEventListener('click', onClick);
  ctx.view.addEventListener('submit', onSubmit);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);
  draw();

  return () => {
    ctx.view.removeEventListener('input', onInput);
    ctx.view.removeEventListener('focusin', onFocusIn);
    ctx.view.removeEventListener('focusout', onFocusOut);
    ctx.view.removeEventListener('animationstart', onAnimationStart);
    ctx.view.removeEventListener('click', onClick);
    ctx.view.removeEventListener('submit', onSubmit);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('keydown', onKeyDown);
  };
}
