// AGENDA-BOOKING-01: consulta de disponibilidad y reglas de reserva de EasiAcc Agenda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-availability.service.ts');
const page = read('src/app/pages/agenda/availability/agenda-availability.component.ts');
const settings = read('src/app/pages/agenda/booking-settings/agenda-booking-settings.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const home = read('src/app/pages/agenda/agenda-home/agenda-home.component.ts');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('availability and booking settings routes check app access and agenda.read', () => {
  for (const path of ['agenda/availability', 'agenda/settings/booking']) {
    const block = routeBlock(path);
    assert.match(block, /appGuard\('agenda'\)/, path);
    assert.match(block, /permissionGuard\('agenda\.read'\)/, path);
  }
});

test('service queries the server engine and never sends tenant_id', () => {
  assert.match(service, /baseUrl = '\/api\/v1\/agenda'/);
  assert.ok(service.includes('/availability'));
  assert.ok(service.includes('/settings/booking'));
  assert.doesNotMatch(service, /tenant_id/);
  for (const code of ['service_not_offered_in_branch', 'professional_not_eligible', 'variant_inactive',
    'service_inactive', 'invalid_days', 'branch_id_required', 'service_id_required']) {
    assert.match(service, new RegExp(`${code}: '`), code);
  }
  for (const reason of ['weekly_closed', 'exception_closed', 'branch_inactive', 'no_eligible_professionals',
    'no_professionals_working', 'outside_booking_window', 'fully_booked', 'resources_unavailable']) {
    assert.match(service, new RegExp(`${reason}: '`), reason);
  }
});

test('availability page does not book or compute slots itself; it links to the booking form', () => {
  assert.doesNotMatch(page, /\.post\(|\.put\(|createAppointment|book\(/);
  assert.match(page, /\/agenda\/appointments\/new/);
  assert.ok(page.includes("hasPermission('agenda.create') && !this.auth.delegatedAccess()"));
  assert.match(page, /this\.api\.availability\(/);
});

test('booking settings edit requires agenda.settings.manage without delegated access', () => {
  assert.ok(settings.includes("hasPermission('agenda.settings.manage') && !this.auth.delegatedAccess()"));
  assert.match(settings, /saveBookingSettings/);
});

test('sidebar and home link availability', () => {
  assert.match(sidebar, /routerLink="\/agenda\/availability"/);
  assert.match(sidebar, /routerLink="\/agenda\/settings\/booking"/);
  assert.match(home, /\/agenda\/availability/);
});
