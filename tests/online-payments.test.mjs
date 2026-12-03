// PAY-01: cobro en línea con el Mercado Pago de cada empresa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('online payment calls live in the existing contract payments service', () => {
  const service = read('src/app/services/contract-payments.service.ts');
  assert.match(service, /'\/api\/v1\/payments\/mercadopago\/connection'/);
  assert.match(service, /payment-links\/\$\{linkId\}\/sync/);
  assert.match(service, /'mercadopago'/);
  assert.match(service, /'refunded'/);
  // El registro manual nunca puede usar el método de Mercado Pago.
  assert.match(service, /payment_method: Exclude<PaymentMethod, 'mercadopago'>/);
  const request = service.slice(service.indexOf('export interface CreatePaymentLinkRequest'));
  assert.doesNotMatch(request.slice(0, request.indexOf('}')), /tenant_id/);
});

test('settings route is guarded and the result page is public', () => {
  const routes = read('src/app/app.routes.ts');
  const settings = routes.indexOf("path: 'settings/payments'");
  assert.ok(settings > 0 && settings < routes.indexOf('Fin de children de AdminLayoutComponent'));
  assert.match(routes.slice(settings, settings + 300), /moduleGuard\('COMMERCIAL_PAYMENTS'\), permissionGuard\('contracts.read'\)/);
  const result = routes.indexOf("path: 'pago/resultado'");
  assert.ok(result > routes.indexOf('Fin de children de AdminLayoutComponent'));
  assert.doesNotMatch(routes.slice(result, result + 200), /canActivate/);
});

test('sidebar shows the entry only when the platform enabled the feature', () => {
  const html = read('src/app/layout/sidebar/sidebar/sidebar.html');
  assert.match(html, /auth\.hasPermission\('billing\.manage'\) && auth\.hasModule\('COMMERCIAL_PAYMENTS'\) && auth\.capabilities\(\)\?\.features\?\.online_payments/);
});

test('settings page only navigates to https authorization URLs and states no commission', () => {
  const page = read('src/app/pages/settings/online-payments/online-payments-settings.component.ts');
  assert.match(page, /authorization_url\.startsWith\('https:\/\/'\)/);
  assert.match(page, /EasiAcc no cobra comisión/);
  assert.match(page, /hasPermission\('billing\.manage'\)/);
});

test('contract payments page offers payment links when available', () => {
  const html = read('src/app/pages/contract-payments/contract-payments.component.html');
  assert.match(html, /@if \(online\(\)\?\.enabled\)/);
  assert.match(html, /\(click\)="syncLink\(link\)"/);
  assert.match(html, /rel="noopener noreferrer"/);
  const ts = read('src/app/pages/contract-payments/contract-payments.component.ts');
  assert.match(ts, /refunded: 'Reembolsado'/);
  assert.match(ts, /mercadopago: 'Mercado Pago \(en línea\)'/);
});
