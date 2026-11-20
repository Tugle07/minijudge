import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.resolve(ROOT, 'web', 'public');

function getHash(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(content).digest('hex').slice(0, 8);
}

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;
  const dir = path.dirname(filePath);

  // Match: href="...", src="...", url('...'), import ... from '...'
  // Patterns like: ("|'|`)([^"'`\r\n]+\.(css|js|png|jpg|jpeg|svg|webp|gif))(\?v=[a-zA-Z0-9_-]*)?(\1)
  const regex = /((?:href|src)=["']|url\(\s*["']?|import\s+.*?from\s+["'])([^"'\s)]+?\.(?:css|js|png|jpg|jpeg|svg|webp|ico|gif))(?:\?v=[a-zA-Z0-9._-]*)?((?:["']|\s*\)))/g;

  content = content.replace(regex, (match, prefix, assetPath, suffix) => {
    if (assetPath.startsWith('http://') || assetPath.startsWith('https://') || assetPath.startsWith('//')) {
      return match;
    }

    // Resolve asset path:
    // If it starts with '/', resolve relative to PUBLIC_DIR
    // Otherwise, first try relative to current file's dir, then relative to PUBLIC_DIR
    let fullPath;
    if (assetPath.startsWith('/')) {
      fullPath = path.resolve(PUBLIC_DIR, assetPath.slice(1));
    } else {
      const candidate1 = path.resolve(dir, assetPath);
      if (fs.existsSync(candidate1)) {
        fullPath = candidate1;
      } else {
        fullPath = path.resolve(PUBLIC_DIR, assetPath);
      }
    }

    const hash = getHash(fullPath);
    if (!hash) {
      return match;
    }

    const newTarget = `${prefix}${assetPath}?v=${hash}${suffix}`;
    if (newTarget !== match) {
      changed = true;
    }
    return newTarget;
  });

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
  }
  return changed;
}

function scanDirectory(dir, extensions) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanDirectory(full, extensions));
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

export function hashAssets() {
  const targetFiles = [
    path.join(PUBLIC_DIR, 'index.html'),
    path.join(PUBLIC_DIR, 'admin.html'),
    ...scanDirectory(path.join(PUBLIC_DIR, 'css'), ['.css']),
    ...scanDirectory(path.join(PUBLIC_DIR, 'js'), ['.js']),
  ];

  let iterations = 0;
  const maxIterations = 5;
  let anyChanged = true;

  while (anyChanged && iterations < maxIterations) {
    anyChanged = false;
    iterations++;
    for (const file of targetFiles) {
      if (processFile(file)) {
        anyChanged = true;
      }
    }
  }

  console.log(`[hash-assets] Completed in ${iterations} passes.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  hashAssets();
}
