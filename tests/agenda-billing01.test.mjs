import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/pages/billing/billing.service.ts');
const plans = read('src/app/pages/billing/billing-admin-plans/billing-admin-plans.component.ts');
const invoices = read('src/app/pages/billing/billing-admin-invoices/billing-admin-invoices.component.ts');
const fiscal = read('src/app/pages/billing/billing-fiscal/billing-fiscal.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

function routeBlock(path) {
  const index = routes.indexOf(`path: '${path}'`);
  assert.ok(index > 0, `missing route ${path}`);
  return routes.slice(index, index + 400);
}

test('platform plans and invoices pages require their platform permission', () => {
  const start = routes.indexOf("path: 'platform',");
  const end = routes.indexOf("path: 'promoter',");
  const block = routes.slice(start, end);
  for (const [path, perm] of [['plans', 'platform.plans.manage'], ['invoices', 'platform.billing.operate']]) {
    const child = block.slice(block.indexOf(`path: '${path}'`), block.indexOf(`path: '${path}'`) + 400);
    assert.match(child, new RegExp(`platformGuard\\('${perm.replace(/\./g, '\\.')}'\\)`), path);
    assert.doesNotMatch(child, /permissionGuard/);
  }
  assert.match(sidebar, /routerLink="\/platform\/plans"/);
  assert.match(sidebar, /routerLink="\/platform\/invoices"/);
});

test('fiscal data page is a tenant page guarded by billing.manage', () => {
  assert.match(routeBlock('billing/fiscal'), /permissionGuard\('billing\.manage'\)/);
  const layoutEnd = routes.indexOf('// Fin de children de AdminLayoutComponent');
  assert.ok(routes.indexOf("path: 'billing/fiscal'") < layoutEnd);
  assert.match(sidebar, /auth\.hasPermission\('billing\.manage'\)[\s\S]{0,120}\/billing\/fiscal/);
});

test('plan admin service calls the new endpoints and plans page never preloads amounts', () => {
  for (const url of ['/admin/plans`', '/admin/plans/${id}`', '/admin/plans/${id}/entitlements`',
                     '/admin/plans/${id}/prices`', '/admin/invoices`', '/admin/invoices/${id}/retry`',
                     '/fiscal-profile`', '/invoices`']) {
    assert.ok(service.includes(url), url);
  }
  // Sin importes sugeridos: el borrador de precio empieza vacío y los planes nacen inactivos en el servidor.
  assert.match(plans, /amount: ''/);
  assert.doesNotMatch(plans, /\b(299|699|1499)\b/);
  assert.match(plans, /entitlements_locked/);
  assert.match(plans, /price_exists_use_reprice/);
  // Agenda no se vende en línea: el texto lo aclara y no hay botón de checkout.
  assert.doesNotMatch(plans, /checkout/);
});

test('fiscal form validates on the server and shows the field error', () => {
  assert.match(fiscal, /saveFiscalProfile/);
  assert.match(fiscal, /\[attr\.aria-invalid\]="field\(\) === 'rfc'"/);
  assert.match(fiscal, /generic_rfc_not_supported/);
  assert.match(fiscal, /test_mode/);
  assert.match(fiscal, /sin validez fiscal/);
  // Los catálogos vienen del servidor (no se fijan regímenes en el frontend).
  assert.doesNotMatch(fiscal, /'601'/);
});

test('invoices page shows configuration state without issuer values and only retries failed invoices', () => {
  assert.match(invoices, /issuer_configured/);
  assert.match(invoices, /missing_config\.length/);
  assert.match(invoices, /i\.status === 'failed'/);
  assert.match(invoices, /review_reason/);
});
