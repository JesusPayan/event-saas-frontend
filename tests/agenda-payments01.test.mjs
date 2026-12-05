// AGENDA-PAYMENTS-01: cobros de citas (manuales, anticipo en línea, reembolsos, conciliación y corte de caja).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const appointments = read('src/app/services/agenda-appointments.service.ts');
const publicService = read('src/app/services/agenda-public.service.ts');
const card = read('src/app/pages/agenda/appointments/agenda-appointment-payments.component.ts');
const detail = read('src/app/pages/agenda/appointments/agenda-appointment-detail.component.ts');
const report = read('src/app/pages/agenda/payments/agenda-payments-report.component.ts');
const deposit = read('src/app/pages/public-booking/public-deposit.component.ts');
const portal = read('src/app/pages/public-booking/public-booking.component.ts');
const manage = read('src/app/pages/public-booking/public-booking-manage.component.ts');
const settings = read('src/app/pages/agenda/booking-page/agenda-booking-page.component.ts');
const result = read('src/app/pages/public-payment/public-payment-result.component.ts');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('payments API lives in the appointments service (no duplicate HTTP service)', () => {
  for (const fragment of ['/appointments/${appointmentId}/payments`', '/payments/${paymentId}/cancel`',
    '/payments/${paymentId}/refund`', '/payment-links/${linkId}/sync`', '`${this.baseUrl}/payments`']) {
    assert.ok(appointments.includes(fragment), fragment);
  }
  for (const code of ['payment_exceeds_balance', 'refund_exceeds_payment', 'online_refund_unavailable',
    'payment_not_cancellable', 'online_payment_not_cancellable']) {
    assert.match(appointments, new RegExp(`${code}:`), code);
  }
});

test('payments card respects permissions and never offers to cancel an online payment', () => {
  assert.match(card, /writable\('agenda\.payments\.manage'\)/);
  assert.match(card, /writable\('agenda\.payments\.refund'\)/);
  assert.match(card, /p\.method !== 'mercadopago'/);
  assert.match(card, /actionReason\.trim\(\)\.length < 3/);
  assert.match(detail, /<app-agenda-appointment-payments \[appointmentId\]="a\.id"/);
});

test('report route is guarded by agenda.reports.read and linked in the Agenda menu', () => {
  assert.match(routeBlock('agenda/payments'), /appGuard\('agenda'\), permissionGuard\('agenda\.reports\.read'\)/);
  assert.match(sidebar, /hasPermission\('agenda\.reports\.read'\)[\s\S]{0,120}routerLink="\/agenda\/payments"/);
  assert.match(report, /paymentsReport\(/);
  assert.match(report, /<caption class="sr-only">/);
});

test('deposit is paid in a new tab without leaking the private link', () => {
  assert.match(deposit, /target="_blank" rel="noopener noreferrer"/);
  assert.match(publicService, /post<PublicBooking>\('\/api\/v1\/public\/agenda\/manage\/pay', \{ token \}\)/);
  for (const page of [portal, manage]) {
    assert.match(page, /<app-public-deposit/);
    assert.match(page, /tab\.opener = null/);
  }
  assert.match(result, /readonly agenda = !!this\.route\.snapshot\.data\['agenda'\]/);
});

test('return page /reservar/pago is public and declared before /reservar/:slug', () => {
  const block = routeBlock('reservar/pago');
  assert.doesNotMatch(block, /canActivate/);
  assert.ok(routes.indexOf("path: 'reservar/pago'") < routes.indexOf("path: 'reservar/:slug'"));
});

test('settings only allow online deposits when the server says they are available', () => {
  assert.match(settings, /name="online_deposits"/);
  assert.match(settings, /\[disabled\]="!c\.online_payments_available && !form\.online_deposits"/);
  assert.match(settings, /name="hold"/);
});
