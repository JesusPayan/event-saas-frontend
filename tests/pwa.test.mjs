import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const sw = read('public/sw.js');
const main = read('src/main.ts');
const pwa = read('src/app/core/pwa.ts');
const nginx = read('deploy/nginx.conf.template');
const manifest = JSON.parse(read('public/site.webmanifest'));
const index = read('src/index.html');

test('service worker only precaches the offline page and never touches the API or app code', () => {
  assert.match(sw, /const OFFLINE_URL = '\/offline\.html';/);
  assert.match(sw, /const PRECACHE = \[OFFLINE_URL, '\/icons\/icon-192\.png'\];/);
  assert.match(sw, /request\.mode === 'navigate'/);
  assert.match(sw, /PRECACHE\.includes\(url\.pathname\)/);
  assert.match(sw, /'\/api\/'/);
  // Red primero: la caché solo se usa si la red falla, y solo para la página «Sin conexión».
  assert.match(sw, /fetch\(request\)\.catch\(\(\) => caches\.match\(OFFLINE_URL\)\)/);
  assert.doesNotMatch(sw, /cache\.put\(/);
  assert.doesNotMatch(sw, /caches\.match\(request\)/);
  // Página sin conexión sin scripts en línea (CSP script-src 'self').
  assert.doesNotMatch(read('public/offline.html'), /<script/);
});

test('registered only in production builds and secure origins', () => {
  assert.match(main, /registerServiceWorker\(!isDevMode\(\)\)/);
  assert.match(pwa, /if \(!production \|\| !\('serviceWorker' in nav\)\) return;/);
  assert.match(pwa, /loc\.protocol === 'https:'/);
});

test('nginx never caches sw.js or the manifest (exact locations before the long-cache .js rule)', () => {
  const swRule = nginx.indexOf('location = /sw.js');
  const longCache = nginx.indexOf('location ~* \\.(?:js|css');
  assert.ok(swRule > 0 && longCache > swRule);
  assert.match(nginx.slice(swRule, swRule + 200), /Cache-Control "no-cache"/);
  assert.match(nginx, /location = \/site\.webmanifest \{\s*add_header Cache-Control "no-cache";/);
});

test('manifest is installable (id, scope, standalone, 192 and 512 icons) and linked from index.html', () => {
  assert.equal(manifest.id, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  const sizes = manifest.icons.map(i => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.match(index, /<link rel="manifest" href="site\.webmanifest">/);
  assert.match(index, /apple-mobile-web-app-capable/);
});
