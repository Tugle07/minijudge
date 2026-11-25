import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, before, beforeEach, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* Tiny deterministic DOM shim so notifications.js can run directly under Node ESM tests. */
function decodeAttr(s) {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function toCamel(k) {
  return k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class MiniClassList {
  constructor(el) {
    this.el = el;
  }
  _set() {
    return new Set((this.el.attrs.class || '').split(/\s+/).filter(Boolean));
  }
  _save(set) {
    const v = [...set].join(' ');
    if (v) this.el.attrs.class = v;
    else delete this.el.attrs.class;
  }
  add(...names) {
    const s = this._set();
    names.forEach((n) => s.add(n));
    this._save(s);
  }
  remove(...names) {
    const s = this._set();
    names.forEach((n) => s.delete(n));
    this._save(s);
  }
  toggle(name, force) {
    const s = this._set();
    const shouldAdd = force === undefined ? !s.has(name) : Boolean(force);
    if (shouldAdd) s.add(name);
    else s.delete(name);
    this._save(s);
    return shouldAdd;
  }
  contains(name) {
    return this._set().has(name);
  }
}

class MiniText {
  constructor(text) {
    this.text = decodeAttr(text);
    this.parentNode = null;
  }
  get textContent() {
    return this.text;
  }
}

class MiniElement {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this.classList = new MiniClassList(this);
    this._datasetProxy = new Proxy(
      {},
      {
        get: (_, prop) => {
          const attrName = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          return this.attrs[attrName];
        },
        set: (_, prop, val) => {
          const attrName = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          this.attrs[attrName] = String(val);
          return true;
        },
      },
    );
  }
  get dataset() {
    return this._datasetProxy;
  }
  get id() {
    return this.attrs.id || '';
  }
  get hidden() {
    return Object.hasOwn(this.attrs, 'hidden');
  }
  set hidden(v) {
    if (v) this.attrs.hidden = '';
    else delete this.attrs.hidden;
  }
  get disabled() {
    return Object.hasOwn(this.attrs, 'disabled');
  }
  set disabled(v) {
    if (v) this.attrs.disabled = '';
    else delete this.attrs.disabled;
  }
  get textContent() {
    return this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.children = [new MiniText(String(v ?? ''))];
    this.children[0].parentNode = this;
  }
  get innerHTML() {
    return this._rawHtml || '';
  }
  set innerHTML(html) {
    this._rawHtml = String(html ?? '');
    this.children = [];
    parseHtmlInto(this._rawHtml, this);
  }
  get isConnected() {
    let cur = this;
    while (cur.parentNode) cur = cur.parentNode;
    return cur.tagName === 'DOCUMENT' || cur.tagName === 'BODY';
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null;
  }
  appendChild(node) {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  matches(selector) {
    return selector
      .split(',')
      .map((s) => s.trim())
      .some((part) => matchSingleSelector(this, part));
  }
  closest(selector) {
    let cur = this;
    while (cur && cur instanceof MiniElement) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  querySelectorAll(selector) {
    const out = [];
    const visit = (node) => {
      for (const ch of node.children) {
        if (ch instanceof MiniElement) {
          if (ch.matches(selector)) out.push(ch);
          visit(ch);
        }
      }
    };
    visit(this);
    return out;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this.listeners.get(type)?.delete(fn);
  }
  focus() {}
  dispatchEvent(evt) {
    evt.target = evt.target || this;
    const path = [];
    let cur = this;
    while (cur) {
      path.push(cur);
      cur = cur.parentNode;
    }
    evt.composedPath = () => path;
    evt.preventDefault = evt.preventDefault || (() => {});
    for (const node of path) {
      const fns = [...(node.listeners.get(evt.type) || [])];
      for (const fn of fns) fn(evt);
    }
  }
}

function matchSingleSelector(el, sel) {
  if (!sel) return false;
  let rest = sel;
  const tagMatch = rest.match(/^[a-zA-Z0-9]+/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  for (const m of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
    if (!el.classList.contains(m[1])) return false;
  }
  for (const m of rest.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)) {
    if (!Object.hasOwn(el.attrs, m[1])) return false;
    if (m[2] !== undefined && el.attrs[m[1]] !== m[2]) return false;
  }
  return true;
}

const VOID_TAGS = new Set(['IMG', 'BR', 'HR', 'INPUT']);
function parseHtmlInto(html, root) {
  const stack = [root];
  const tokenRe = /<(\/?)([a-zA-Z0-9]+)([^>]*?)(\/?)>|([^<]+)/g;
  for (const m of html.matchAll(tokenRe)) {
    if (m[5] !== undefined) {
      const txt = new MiniText(m[5]);
      stack[stack.length - 1].appendChild(txt);
      continue;
    }
    const isClose = Boolean(m[1]);
    const tag = m[2].toUpperCase();
    const attrStr = m[3] || '';
    const selfClose = Boolean(m[4]) || VOID_TAGS.has(tag);
    if (isClose) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tagName === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const attrs = {};
    for (const am of attrStr.matchAll(/([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g)) {
      attrs[am[1]] = am[2] === undefined ? '' : decodeAttr(am[2]);
    }
    const el = new MiniElement(tag, attrs);
    stack[stack.length - 1].appendChild(el);
    if (!selfClose) stack.push(el);
  }
}

function installDomEnv() {
  const docEl = new MiniElement('DOCUMENT');
  const body = new MiniElement('BODY');
  docEl.appendChild(body);
  const toastEl = new MiniElement('DIV', { id: 'toast', hidden: '' });
  body.appendChild(toastEl);

  const docListeners = new Map();
  const doc = {
    visibilityState: 'visible',
    documentElement: { dataset: { theme: 'light' } },
    body,
    getElementById(id) {
      return id === 'toast' ? toastEl : body.querySelector(`[id="${id}"]`);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(evt) {
      evt.preventDefault = evt.preventDefault || (() => {});
      for (const fn of [...(docListeners.get(evt.type) || [])]) fn(evt);
    },
    listenerCount(type) {
      return docListeners.get(type)?.size || 0;
    },
  };
  docEl.listeners = docListeners;

  globalThis.document = doc;
  globalThis.window = {
    location: { hash: '#/home' },
    dispatchEvent() {},
    matchMedia: () => ({ matches: true }),
  };
  globalThis.location = globalThis.window.location;
  globalThis.HashChangeEvent = class HashChangeEvent {
    constructor(type) {
      this.type = type;
    }
  };
  return { doc, body, toastEl };
}

describe('Task 2: Notification Bell Widget (notifications.js)', () => {
  let mountNotificationBell;
  let NOTIF_POLL_MS;
  let env;
  let fetchCalls;
  let fetchImpl;

  before(async () => {
    env = installDomEnv();
    globalThis.fetch = async (url, opts) => fetchImpl(url, opts);
    const mod = await import('../public/js/notifications.js');
    mountNotificationBell = mod.mountNotificationBell;
    NOTIF_POLL_MS = mod.NOTIF_POLL_MS;
  });

  beforeEach(() => {
    env = installDomEnv();
    fetchCalls = [];
    fetchImpl = async (url, opts = {}) => {
      fetchCalls.push({ url, method: opts.method || 'GET', body: opts.body });
      return { ok: true, status: 200, json: async () => ({ unreadCount: 0, items: [] }) };
    };
  });

  afterEach(() => {
    // Ensure clean document listeners after tests that destroy their instances
  });

  test('polls every 35_000ms ONLY when visible, pauses when hidden, refreshes when becoming visible, and cleans up in destroy()', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
    assert.equal(NOTIF_POLL_MS, 35_000);

    const host = new MiniElement('DIV');
    env.body.appendChild(host);

    let pollCount = 0;
    fetchImpl = async (url) => {
      fetchCalls.push({ url, method: 'GET' });
      pollCount += 1;
      return { ok: true, status: 200, json: async () => ({ unreadCount: pollCount, items: [] }) };
    };

    const ctl = mountNotificationBell(host, { initialUnread: 2 });
    const badge = host.querySelector('.notif-badge');
    assert.equal(badge.hidden, false);
    assert.equal(badge.textContent, '2');

    // Before 35s: no interval poll yet
    t.mock.timers.tick(34_000);
    assert.equal(fetchCalls.length, 0);

    // At 35s: polls once
    t.mock.timers.tick(1_000);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, '/api/notifications');
    assert.equal(badge.textContent, '1');

    // Hide tab -> pauses polling
    env.doc.visibilityState = 'hidden';
    env.doc.dispatchEvent({ type: 'visibilitychange' });
    t.mock.timers.tick(70_000);
    for (let i = 0; i < 4; i++) await Promise.resolve();
    assert.equal(fetchCalls.length, 1);

    // Become visible -> refreshes immediately
    env.doc.visibilityState = 'visible';
    env.doc.dispatchEvent({ type: 'visibilitychange' });
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.equal(fetchCalls.length, 2);
    assert.equal(badge.textContent, '2');

    // Destroy cleans up interval and all document listeners
    assert.ok(env.doc.listenerCount('click') >= 1);
    assert.ok(env.doc.listenerCount('keydown') >= 1);
    assert.ok(env.doc.listenerCount('visibilitychange') >= 1);
    ctl.destroy();
    assert.equal(env.doc.listenerCount('click'), 0);
    assert.equal(env.doc.listenerCount('keydown'), 0);
    assert.equal(env.doc.listenerCount('visibilitychange'), 0);

    t.mock.timers.tick(70_000);
    assert.equal(fetchCalls.length, 2);
  });

  test('ignores transient 401/423 errors silently during polling without toast spam', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
    const host = new MiniElement('DIV');
    env.body.appendChild(host);

    let seq = 0;
    fetchImpl = async () => {
      seq += 1;
      const status = seq === 1 ? 401 : 423;
      return { ok: false, status, json: async () => ({ error: 'Locked or unauth' }) };
    };

    const ctl = mountNotificationBell(host, { initialUnread: 1 });
    t.mock.timers.tick(35_000);
    await Promise.resolve();
    await Promise.resolve();
    t.mock.timers.tick(35_000);
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(env.toastEl.hidden, true);
    assert.equal(env.toastEl.textContent, '');
    ctl.destroy();
  });

  test('renders friend requests with XSS-escaped text, supports inline accept/reject, mark-all-read, Escape and outside click', async () => {
    const host = new MiniElement('DIV');
    const outside = new MiniElement('DIV');
    env.body.appendChild(host);
    env.body.appendChild(outside);

    const items = [
      {
        id: 11,
        type: 'friend_request',
        actorId: 2,
        actorUsername: 'sv_xss',
        actorName: '<img src=x onerror=alert(1)>',
        actorAvatar: '',
        refId: '42',
        title: '<script>alert(1)</script> đã gửi lời mời kết bạn',
        body: 'Nhấn Đồng ý <img src=x onerror=alert(1)> để kết bạn',
        linkHash: '#/profile?tab=friends',
        readAt: null,
        createdAt: Date.now() - 5000,
      },
      {
        id: 12,
        type: 'friend_accepted',
        actorId: 3,
        actorUsername: 'sv_lan',
        actorName: 'Nguyễn Lan',
        actorAvatar: '',
        refId: '43',
        title: 'Nguyễn Lan đã chấp nhận lời mời kết bạn',
        body: '',
        linkHash: '#/profile/sv_lan',
        readAt: null,
        createdAt: Date.now() - 10000,
      },
    ];

    fetchImpl = async (url, opts = {}) => {
      fetchCalls.push({ url, method: opts.method || 'GET' });
      if (url === '/api/notifications') {
        return { ok: true, status: 200, json: async () => ({ unreadCount: 2, items }) };
      }
      if (url === '/api/friends/42/accept' && opts.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ ok: true, status: 'accepted', friendshipId: 42 }) };
      }
      if (url === '/api/notifications/read' && opts.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ ok: true, unreadCount: 0 }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };

    let changedCount = 0;
    const ctl = mountNotificationBell(host, {
      initialUnread: 2,
      onChanged: () => {
        changedCount += 1;
      },
    });

    const toggleBtn = host.querySelector('.notif-btn');
    const popover = host.querySelector('.notif-popover');
    const badge = host.querySelector('.notif-badge');

    // Open bell popover -> triggers refresh immediately
    toggleBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(popover.hidden, false);
    assert.equal(toggleBtn.getAttribute('aria-expanded'), 'true');
    const bodyHtml = host.querySelector('.notif-body').innerHTML;
    assert.ok(bodyHtml.length > 0);
    assert.ok(bodyHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'Must escape script tags');
    assert.ok(bodyHtml.includes('&lt;img src=x onerror=alert(1)&gt;'), 'Must escape img tags');
    assert.ok(!bodyHtml.includes('<script>'), 'Must not contain raw script tags');
    assert.ok(!bodyHtml.includes('<img src=x'), 'Must not contain raw img tags');

    // Accept friend request inline
    const acceptBtn = host.querySelector('[data-notif-action="accept"]');
    assert.ok(acceptBtn);
    assert.equal(acceptBtn.dataset.refId, '42');
    acceptBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));

    assert.ok(fetchCalls.some((c) => c.url === '/api/friends/42/accept' && c.method === 'POST'));
    assert.equal(badge.textContent, '1');
    assert.equal(changedCount, 1);
    assert.equal(env.toastEl.hidden, false);
    // Clicking inline button must keep popover open
    assert.equal(popover.hidden, false);

    // Mark all read
    const markAllBtn = host.querySelector('[data-notif-read-all]');
    markAllBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));

    assert.ok(fetchCalls.some((c) => c.url === '/api/notifications/read' && c.method === 'POST'));
    assert.equal(badge.hidden, true);

    // Escape closes popover
    env.doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(popover.hidden, true);

    // Re-open and outside click closes popover
    toggleBtn.dispatchEvent({ type: 'click' });
    assert.equal(popover.hidden, false);
    outside.dispatchEvent({ type: 'click' });
    assert.equal(popover.hidden, true);

    ctl.destroy();
  });

  test('supports inline reject, single-item click read+navigation, and blocks non-hash linkHash', async () => {
    const host = new MiniElement('DIV');
    env.body.appendChild(host);

    const items = [
      {
        id: 21,
        type: 'friend_request',
        actorId: 5,
        actorUsername: 'sv_hoa',
        actorName: 'Phạm Hoa',
        actorAvatar: '',
        refId: '88',
        title: 'Phạm Hoa đã gửi lời mời kết bạn',
        body: '',
        linkHash: '#/profile?tab=friends',
        readAt: null,
        createdAt: Date.now() - 2000,
      },
      {
        id: 22,
        type: 'friend_accepted',
        actorId: 6,
        actorUsername: 'sv_minh',
        actorName: 'Minh',
        actorAvatar: '',
        refId: '89',
        title: 'Minh đã chấp nhận',
        body: '',
        linkHash: '#/profile/sv_minh',
        readAt: null,
        createdAt: Date.now() - 1000,
      },
      {
        id: 23,
        type: 'system',
        actorId: null,
        actorUsername: '',
        actorName: '',
        actorAvatar: '',
        refId: null,
        title: 'Thông báo hệ thống',
        body: '',
        linkHash: 'javascript:alert(1)',
        readAt: null,
        createdAt: Date.now(),
      },
    ];

    fetchImpl = async (url, opts = {}) => {
      fetchCalls.push({ url, method: opts.method || 'GET' });
      if (url === '/api/notifications') {
        return { ok: true, status: 200, json: async () => ({ unreadCount: 3, items }) };
      }
      if (url === '/api/notifications/22/read') {
        return { ok: true, status: 200, json: async () => ({ ok: true, unreadCount: 1 }) };
      }
      if (url === '/api/notifications/23/read') {
        return { ok: true, status: 200, json: async () => ({ ok: true, unreadCount: 0 }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };

    let changed = 0;
    const ctl = mountNotificationBell(host, {
      initialUnread: 3,
      onFriendChanged: () => {
        changed += 1;
      },
    });

    const toggleBtn = host.querySelector('.notif-btn');
    const popover = host.querySelector('.notif-popover');
    const badge = host.querySelector('.notif-badge');

    toggleBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));

    // Reject request
    const rejectBtn = host.querySelector('[data-notif-action="reject"]');
    rejectBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));

    assert.ok(fetchCalls.some((c) => c.url === '/api/friends/88/reject' && c.method === 'POST'));
    assert.equal(badge.textContent, '2');
    assert.equal(changed, 1);

    // Click normal notification row -> marks read and navigates
    const row22 = host.querySelector('[data-notif-id="22"]');
    row22.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(fetchCalls.some((c) => c.url === '/api/notifications/22/read' && c.method === 'POST'));
    assert.equal(globalThis.location.hash, '#/profile/sv_minh');
    assert.equal(popover.hidden, true);

    // Re-open and click unsafe javascript: linkHash -> marks read but does NOT navigate
    toggleBtn.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));
    const row23 = host.querySelector('[data-notif-id="23"]');
    row23.dispatchEvent({ type: 'click' });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(globalThis.location.hash, '#/profile/sv_minh');

    ctl.destroy();
  });
});

describe('Task 2: CSS, Index & Main Navbar Structure Checks', () => {
  test('base.css & theme.css enforce 3-zone flexbox navbar, auto-flow tabbar, 36px logo-mark & neo-brutalist popover', () => {
    const baseCss = fs.readFileSync(path.join(WEB, 'public/css/base.css'), 'utf8');
    const themeCss = fs.readFileSync(path.join(WEB, 'public/css/theme.css'), 'utf8');

    assert.match(baseCss, /\.topbar-inner\s*\{[^}]*display:\s*flex/s);
    assert.doesNotMatch(baseCss, /\.topnav\s*\{[^}]*position:\s*absolute/s);
    assert.match(baseCss, /\.topnav\s*\{[^}]*flex:\s*1/s);
    assert.match(baseCss, /\.has-tabbar\s+\.tabbar\s*\{[^}]*grid-auto-flow:\s*column;\s*grid-auto-columns:\s*1fr/s);
    assert.doesNotMatch(baseCss, /repeat\(4,\s*1fr\)/);

    assert.match(themeCss, /\.logo-mark\s*\{[^}]*width:\s*36px;\s*height:\s*36px/s);
    for (const cls of ['.notif-wrap', '.notif-btn', '.notif-badge', '.notif-popover']) {
      assert.ok(themeCss.includes(cls), `Missing ${cls} in theme.css`);
    }
    assert.match(themeCss, /\.notif-popover\s*\{[^}]*border:\s*1\.5px\s+solid\s+var\(--ink\)/s);
    assert.match(themeCss, /\.notif-popover\s*\{[^}]*box-shadow:\s*var\(--hard\)/s);
    const baseNotifBtnIdx = themeCss.search(/\.notif-btn\s*\{[^}]*width:\s*36px/s);
    const mobileNotifBtnIdx = themeCss.search(/@media\s*\(max-width:\s*480px\)\s*\{[^}]*\.notif-btn\s*\{[^}]*width:\s*32px/s);
    assert.ok(baseNotifBtnIdx > -1 && mobileNotifBtnIdx > baseNotifBtnIdx, 'Mobile @media (max-width: 480px) .notif-btn override must follow base .notif-btn rule');
  });

  test('main.js defines 5-item NAV/TABS, role pills, TA roleText, bell mount, and zero inline script handlers', () => {
    const mainJs = fs.readFileSync(path.join(WEB, 'public/js/main.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(WEB, 'public/index.html'), 'utf8');

    assert.match(mainJs, /classes:\s*\{\s*view:\s*profileView,\s*nav:\s*'classes'/);
    assert.match(mainJs, /profile:\s*\{\s*view:\s*profileView,\s*nav:\s*'profile'/);
    assert.match(mainJs, /playground:\s*\{\s*view:\s*playgroundView,\s*nav:\s*'playground',\s*title:\s*'Code Online'/);
    for (const label of ['Khóa học', 'Lớp học', 'Bài tập', 'Cuộc thi', 'Hồ sơ', 'Code Online']) {
      assert.ok(mainJs.includes(label), `Missing nav item ${label}`);
    }
    assert.ok(fs.existsSync(path.join(WEB, 'public/js/views/playground.js')), 'playground.js must exist');
    assert.ok(fs.existsSync(path.join(WEB, 'public/css/playground.css')), 'playground.css must exist');
    assert.match(indexHtml, /href="css\/playground\.css(?:\?v=[a-f0-9]+)?"/);
    assert.ok(mainJs.includes('data-act="admin">Quản trị</button>'));
    assert.ok(!mainJs.includes('data-role-portal'), 'Topbar must not render role-portal pill');
    assert.ok(mainJs.includes('Sinh viên · Trợ giảng'));
    assert.ok(mainJs.includes('mountNotificationBell'));
    assert.doesNotMatch(mainJs, /style="width:30px;height:30px/);
    assert.doesNotMatch(mainJs, /\son(?:click|mouseover|mouseout)=/i);

    assert.doesNotMatch(indexHtml, /base\.css\?v=300"/);
    assert.doesNotMatch(indexHtml, /theme\.css\?v=37"/);
    assert.doesNotMatch(indexHtml, /main\.js\?v=312"/);
  });
});
