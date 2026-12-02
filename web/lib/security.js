import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/* Hash các <script> inline trong trang HTML để CSP chỉ cho phép đúng những đoạn đó chạy
 * (thay vì 'unsafe-inline' cho mọi script). */
function inlineScriptHashes(publicDir) {
  const hashes = new Set();
  for (const file of fs.readdirSync(publicDir).filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      hashes.add(`'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
    }
  }
  return [...hashes];
}

const STATIC_ASSET_RE = /\.(?:css|js|woff2?|ttf|eot|svg|png|jpe?g|gif|ico|webp)$/i;

export function securityHeaders(publicDir) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' https://cdn.jsdelivr.net ${inlineScriptHashes(publicDir).join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return (req, res, next) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    /* Tối ưu hóa Cache-Control:
     * - API: không cache để luôn cập nhật trạng thái mới nhất.
     * - File tĩnh có ?v=...: cache 1 ngày (86400s) vì đã có cache busting.
     * - File tĩnh không có ?v=... hoặc HTML: no-cache, must-revalidate để không bị kẹt cache cũ. */
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (STATIC_ASSET_RE.test(req.path) && req.query && req.query.v) {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    } else {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }

    next();
  };
}
