// SALES-ADV-01: pipeline de ventas (Kanban).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('pipeline page is guarded by the quotes module and permission', () => {
  const routes = read('src/app/app.routes.ts');
  const i = routes.indexOf("path: 'sales/pipeline'");
  assert.ok(i > 0);
  assert.match(routes.slice(i, i + 300), /moduleGuard\('COMMERCIAL_QUOTES'\), permissionGuard\('quotes\.read'\)/);
  assert.match(read('src/app/layout/sidebar/sidebar/sidebar.html'), /routerLink="\/sales\/pipeline"/);
});

test('pipeline moves cards on the server and asks a reason before losing', () => {
  const service = read('src/app/services/sales-pipeline.service.ts');
  const ts = read('src/app/pages/sales/sales-pipeline/sales-pipeline.component.ts');
  const html = read('src/app/pages/sales/sales-pipeline/sales-pipeline.component.html');
  assert.match(service, /\/api\/v1\/sales/);
  assert.match(service, /opportunities\/\$\{id\}/);
  assert.match(ts, /stage === 'lost'/);
  assert.match(ts, /lost_reason: this\.lostReason\.trim\(\)/);
  assert.match(html, /\(drop\)="onDrop\(column\.stage\)"/);
  // Alternativa sin arrastrar (teclado y móvil).
  assert.match(html, /\(change\)="move\(card/);
});
