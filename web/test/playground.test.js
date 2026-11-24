import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Code Online / Playground Component & View Tests', () => {
  test('playground.js is valid ES module and exports top-level render(ctx) compatible with main.js namespace import', async () => {
    const playgroundPath = path.join(WEB, 'public/js/views/playground.js');
    assert.ok(fs.existsSync(playgroundPath), 'playground.js must exist');
    const content = fs.readFileSync(playgroundPath, 'utf8');

    assert.match(content, /export\s+async\s+function\s+render\s*\(\s*ctx\s*\)/);
    assert.match(content, /data-pg-run-btn/);
    assert.doesNotMatch(content, /data-run-btn/);
    assert.match(content, /TEMPLATES/);
    assert.match(content, /LANG_NAMES/);
    assert.match(content, /LANG_EXTS/);
  });

  test('playground.css defines split columns, drag separators, tab bar, and responsive layout', () => {
    const cssPath = path.join(WEB, 'public/css/playground.css');
    assert.ok(fs.existsSync(cssPath), 'playground.css must exist');
    const css = fs.readFileSync(cssPath, 'utf8');

    assert.match(css, /\.pg-page/);
    assert.match(css, /\.pg-split/);
    assert.match(css, /\.pg-editor-pane/);
    assert.match(css, /\.pg-col-sep/);
    assert.match(css, /\.pg-io-pane/);
    assert.match(css, /\.pg-input-box/);
    assert.match(css, /\.pg-row-sep/);
    assert.match(css, /\.pg-output-box/);
    assert.match(css, /\.pg-tabs-bar/);
    assert.match(css, /\.pg-tab/);
    assert.match(css, /\.pg-run-btn/);
    assert.match(css, /@media\s*\(\s*max-width:\s*820px\s*\)/);
  });

  test('main.js registers playground in ROUTES and NAV', () => {
    const mainJs = fs.readFileSync(path.join(WEB, 'public/js/main.js'), 'utf8');
    assert.match(mainJs, /playground:\s*\{\s*view:\s*playgroundView,\s*nav:\s*'playground',\s*title:\s*'Code Online'/);
    assert.match(mainJs, /\['playground',\s*'Code Online'\]/);
    assert.match(mainJs, /page\s*!==\s*'playground'/);
  });

  test('index.html links playground.css', () => {
    const indexHtml = fs.readFileSync(path.join(WEB, 'public/index.html'), 'utf8');
    assert.match(indexHtml, /<link\s+rel="stylesheet"\s+href="css\/playground\.css(?:\?v=[a-f0-9]+)?"\s*\/>/);
  });
});
