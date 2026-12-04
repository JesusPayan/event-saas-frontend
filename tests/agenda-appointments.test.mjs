// AGENDA-BOOKING-02: reserva, lista y detalle de citas de EasiAcc Agenda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-appointments.service.ts');
const list = read('src/app/pages/agenda/appointments/agenda-appointments.component.ts');
const create = read('src/app/pages/agenda/appointments/agenda-appointment-new.component.ts');
const detail = read('src/app/pages/agenda/appointments/agenda-appointment-detail.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const home = read('src/app/pages/agenda/agenda-home/agenda-home.component.ts');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('appointment routes check app access and the right permission; new is declared before :id', () => {
  for (const [path, perm] of [['agenda/appointments', 'agenda.read'], ['agenda/appointments/new', 'agenda.create'],
    ['agenda/appointments/:id', 'agenda.read']]) {
    const block = routeBlock(path);
    assert.match(block, /appGuard\('agenda'\)/, path);
    assert.ok(block.includes(`permissionGuard('${perm}')`), path);
  }
  assert.ok(routes.indexOf("path: 'agenda/appointments/new'") < routes.indexOf("path: 'agenda/appointments/:id'"));
});

test('service uses the agenda API, sends an Idempotency-Key and never sends tenant_id', () => {
  assert.match(service, /baseUrl = '\/api\/v1\/agenda'/);
  for (const path of ['/appointments', '/status', '/cancel', '/reschedule', '/clients']) assert.ok(service.includes(path), path);
  assert.match(service, /'Idempotency-Key': idempotencyKey/);
  assert.doesNotMatch(service, /tenant_id/);
  for (const code of ['slot_unavailable', 'booking_busy_retry', 'client_required', 'client_contact_required',
    'client_not_found', 'invalid_start_at', 'invalid_transition', 'too_early', 'hold_expired', 'use_cancel_endpoint',
    'hold_requires_pending_payment', 'appointment_not_found', 'idempotency_key_conflict', 'idempotency_retry_required']) {
    assert.match(service, new RegExp(`${code}: '`), code);
  }
});

test('booking form takes the slot from availability and lets the server decide', () => {
  assert.match(create, /this\.availabilityApi\.availability\(/);
  assert.match(create, /crypto\.randomUUID\(\)/);
  assert.match(create, /this\.api\.create\(payload, this\.idempotencyKey\)/);
  assert.doesNotMatch(create, /price\s*[*+]|deposit_amount\s*[*+]/, 'sin cálculos de precio en el cliente');
  assert.match(create, /agenda\.customers\.read/);
});

test('detail actions come from the server and respect permissions and delegated access', () => {
  assert.match(detail, /allowed_transitions/);
  assert.match(detail, /can_reschedule/);
  assert.match(detail, /delegatedAccess\(\)/);
  for (const perm of ['agenda.update', 'agenda.cancel', 'agenda.reschedule']) assert.ok(detail.includes(`'${perm}'`), perm);
  assert.match(detail, /cancelReason\.trim\(\)\.length < 3/);
  assert.match(detail, /this\.availabilityApi\.availability\(/);
});

test('list filters by range and shows history-aware statuses', () => {
  assert.match(list, /this\.api\.list\(/);
  assert.match(list, /hold_expired/);
  assert.match(list, /62 días/);
});

test('sidebar and home link appointments; calendar is still not linked', () => {
  assert.match(sidebar, /routerLink="\/agenda\/appointments"/);
  assert.match(home, /\/agenda\/appointments/);
  assert.doesNotMatch(sidebar, /routerLink="\/agenda\/calendar"/);
  assert.doesNotMatch(home, /todavía no se pueden agendar citas/);
});
