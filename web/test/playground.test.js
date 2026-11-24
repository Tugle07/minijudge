import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stripWaitMarker, WAIT_INPUT_MARKER, wrapInteractiveSource } from '../routes/playground-routes.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Code Online / Playground Component & Interactive Terminal Tests', () => {
  test('playground.js is valid ES module and exports top-level render(ctx) with interactive terminal and share modal', async () => {
    const playgroundPath = path.join(WEB, 'public/js/views/playground.js');
    assert.ok(fs.existsSync(playgroundPath), 'playground.js must exist');
    const content = fs.readFileSync(playgroundPath, 'utf8');

    assert.match(content, /export\s+async\s+function\s+render\s*\(\s*ctx\s*\)/);
    assert.match(content, /data-pg-run-btn/);
    assert.match(content, /data-io-mode="terminal"/);
    assert.match(content, /data-io-mode="batch"/);
    assert.match(content, /data-pg-share/);
    assert.match(content, /\/api\/playground\/run/);
    assert.match(content, /\/api\/playground\/shares/);
  });

  test('wrapInteractiveSource and stripWaitMarker handle C, C++, and Python interactive prompts cleanly', () => {
    const cSrc = wrapInteractiveSource('int main(){return 0;}', 'c');
    assert.match(cSrc, /#line 1 "main\.c"/);
    assert.match(cSrc, /#define scanf __mj_scanf/);

    const cppSrc = wrapInteractiveSource('int main(){return 0;}', 'cpp');
    assert.match(cppSrc, /#line 1 "main\.cpp"/);
    assert.match(cppSrc, /__MjCinBuf/);

    const pySrc = wrapInteractiveSource('x = input("N: ")', 'py');
    assert.match(pySrc, /__mj_input/);

    const stripped = stripWaitMarker(`Nhap so n: ${WAIT_INPUT_MARKER}`);
    assert.equal(stripped.waitingInput, true);
    assert.equal(stripped.output, 'Nhap so n: ');

    const normal = stripWaitMarker('Xin chao 42\n');
    assert.equal(normal.waitingInput, false);
    assert.equal(normal.output, 'Xin chao 42\n');
  });

  test('playground.css defines dedicated IDE topbar, terminal screen, share modal, and responsive layout', () => {
    const cssPath = path.join(WEB, 'public/css/playground.css');
    assert.ok(fs.existsSync(cssPath), 'playground.css must exist');
    const css = fs.readFileSync(cssPath, 'utf8');

    assert.match(css, /\.pg-page/);
    assert.match(css, /\.pg-ide-topbar/);
    assert.match(css, /\.pg-term-screen/);
    assert.match(css, /\.pg-term-input/);
    assert.match(css, /\.pg-share-dialog/);
    assert.match(css, /\.pg-split/);
    assert.match(css, /\.pg-editor-pane/);
    assert.match(css, /\.pg-col-sep/);
    assert.match(css, /\.pg-io-pane/);
    assert.match(css, /@media\s*\(\s*max-width:\s*820px\s*\)/);
  });

  test('main.js allows guest access to #/playground and auth.js exposes Code Online CTA', () => {
    const mainJs = fs.readFileSync(path.join(WEB, 'public/js/main.js'), 'utf8');
    const authJs = fs.readFileSync(path.join(WEB, 'public/js/views/auth.js'), 'utf8');
    assert.match(mainJs, /playground:\s*\{\s*view:\s*playgroundView,\s*nav:\s*'playground',\s*title:\s*'Code Online'/);
    assert.match(mainJs, /page\s*!==\s*'playground'/);
    assert.match(authJs, /href="#\/playground"/);
  });

  test('index.html links playground.css', () => {
    const indexHtml = fs.readFileSync(path.join(WEB, 'public/index.html'), 'utf8');
    assert.match(indexHtml, /<link\s+rel="stylesheet"\s+href="css\/playground\.css(?:\?v=[a-f0-9]+)?"\s*\/>/);
  });
});
