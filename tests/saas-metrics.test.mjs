// PLATFORM-ADV-01: métricas SaaS de la plataforma.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const service = read('src/app/services/saas-metrics.service.ts');
const page = read('src/app/pages/platform/platform-metrics/platform-metrics.component.ts');
const html = read('src/app/pages/platform/platform-metrics/platform-metrics.component.html');

test('metrics page is guarded by the platform finance permission', () => {
  const i = routes.indexOf("path: 'metrics'");
  assert.ok(i > 0);
  assert.match(routes.slice(i, i + 300), /platformGuard\('platform\.finance\.read'\)/);
  assert.match(sidebar, /hasPlatformPermission\('platform\.finance\.read'\)[\s\S]{0,400}routerLink="\/platform\/metrics"/);
});

test('metrics client calls the platform endpoint and never computes figures locally', () => {
  assert.match(service, /'\/api\/v1\/platform\/metrics'/);
  assert.doesNotMatch(service, /tenant_id/);
  // Valores nulos del servidor se muestran como «Sin datos», no como cero.
  assert.match(page, /'Sin datos'/);
  assert.match(html, /snapshot_note/);
  assert.match(html, /definitions\(\)/);
  assert.doesNotMatch(html, /EasyAcc/);
});
