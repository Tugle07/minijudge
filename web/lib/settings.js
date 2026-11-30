/* Cài đặt chỉnh được trong Admin, lưu trong bảng settings. Giá trị khởi tạo lấy từ biến môi trường. */
export const LANG_CATALOG = [
  { id: 'c', label: 'C (C11)', runtime: 'gcc', defaultFlags: '-std=c11 -O2 -Wall', defaultTimeMult: 1.0, hasFlags: true },
  { id: 'cpp14', label: 'C++ (C++14)', runtime: 'g++', defaultFlags: '-std=c++14 -O2 -Wall', defaultTimeMult: 1.0, hasFlags: true },
  { id: 'cpp', label: 'C++ (C++17)', runtime: 'g++', defaultFlags: '-std=c++17 -O2 -Wall', defaultTimeMult: 1.0, hasFlags: true },
  { id: 'cpp20', label: 'C++ (C++20)', runtime: 'g++', defaultFlags: '-std=c++20 -O2 -Wall', defaultTimeMult: 1.0, hasFlags: true },
  { id: 'py', label: 'Python 3', runtime: 'python3 3.11', defaultFlags: '', defaultTimeMult: 2.5, hasFlags: false },
  { id: 'pypy3', label: 'PyPy 3', runtime: 'pypy3 7.3 JIT', defaultFlags: '', defaultTimeMult: 1.5, hasFlags: false },
  { id: 'js', label: 'JavaScript (Node.js)', runtime: 'node 24', defaultFlags: '', defaultTimeMult: 2.0, hasFlags: false },
];

export const VALID_LANGS = LANG_CATALOG.map((l) => l.id);
const DEFAULTS = { register_code: '', allow_register: '1', banner: '', allowed_langs: 'c', lang_config: '{}' };
const SAFE_FLAG_RE = /^-[A-Za-z0-9=+_.:,-]{1,32}$/;

export function sanitizeCompileFlags(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const tokens = raw.trim().split(/\s+/).filter((t) => SAFE_FLAG_RE.test(t)).slice(0, 8);
  return tokens.length ? tokens.join(' ') : fallback;
}

export function sanitizeTimeMultiplier(raw, fallback = 1.0) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.min(10, Math.max(0.5, n)).toFixed(2));
}

export function defaultLangConfig() {
  const out = {};
  for (const item of LANG_CATALOG) {
    out[item.id] = { flags: item.defaultFlags, timeMultiplier: item.defaultTimeMult };
  }
  return out;
}

export function createSettings(db, { registerCode = '' } = {}) {
  const get = db.prepare('SELECT value FROM settings WHERE key = ?');
  const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

  if (!get.get('register_code') && registerCode) put.run('register_code', registerCode);

  const read = (key) => get.get(key)?.value ?? DEFAULTS[key];
  const readLangConfig = () => {
    const base = defaultLangConfig();
    let saved = {};
    try {
      saved = JSON.parse(read('lang_config') || '{}');
    } catch {}
    for (const item of LANG_CATALOG) {
      const ov = saved && typeof saved[item.id] === 'object' ? saved[item.id] : null;
      if (!ov) continue;
      base[item.id] = {
        flags: item.hasFlags ? sanitizeCompileFlags(ov.flags, item.defaultFlags) : '',
        timeMultiplier: sanitizeTimeMultiplier(ov.timeMultiplier, item.defaultTimeMult),
      };
    }
    return base;
  };

  return {
    get registerCode() {
      return read('register_code');
    },
    get allowRegister() {
      return read('allow_register') === '1';
    },
    get banner() {
      return read('banner');
    },
    get allowedLangs() {
      const raw = read('allowed_langs') || 'c';
      const list = raw.split(',').map((x) => x.trim().toLowerCase()).filter((x) => VALID_LANGS.includes(x));
      return list.length ? list : ['c'];
    },
    get langConfig() {
      return readLangConfig();
    },
    get langCatalog() {
      return LANG_CATALOG;
    },
    update({ registerCode: code, allowRegister, banner, allowedLangs, langConfig }) {
      if (typeof code === 'string') put.run('register_code', code.trim().toUpperCase().slice(0, 32));
      if (typeof allowRegister === 'boolean') put.run('allow_register', allowRegister ? '1' : '0');
      if (typeof banner === 'string') put.run('banner', banner.trim().slice(0, 200));
      if (Array.isArray(allowedLangs)) {
        const cleaned = [...new Set(allowedLangs.map((x) => String(x).trim().toLowerCase()).filter((x) => VALID_LANGS.includes(x)))];
        const val = cleaned.length ? cleaned.join(',') : 'c';
        put.run('allowed_langs', val);
      }
      if (langConfig && typeof langConfig === 'object') {
        const current = readLangConfig();
        const next = {};
        for (const item of LANG_CATALOG) {
          const ov = langConfig[item.id];
          next[item.id] = ov && typeof ov === 'object'
            ? {
                flags: item.hasFlags ? sanitizeCompileFlags(ov.flags, item.defaultFlags) : '',
                timeMultiplier: sanitizeTimeMultiplier(ov.timeMultiplier, item.defaultTimeMult),
              }
            : current[item.id];
        }
        put.run('lang_config', JSON.stringify(next));
      }
    },
  };
}
