// AGENDA-CALENDAR-02: búsqueda de citas, citas recurrentes, perfil de cliente y exportación .ics.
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
const series = read('src/app/pages/agenda/appointments/agenda-series.component.ts');
const clients = read('src/app/pages/agenda/clients/agenda-clients.component.ts');
const profile = read('src/app/pages/agenda/clients/agenda-client-profile.component.ts');
const calendar = read('src/app/pages/agenda/calendar/agenda-calendar.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('new routes are guarded by the agenda app and the right permission', () => {
  assert.match(routeBlock('agenda/series/:id'), /appGuard\('agenda'\), permissionGuard\('agenda\.read'\)/);
  assert.match(routeBlock('agenda/clients'), /appGuard\('agenda'\), permissionGuard\('agenda\.customers\.read'\)/);
  assert.match(routeBlock('agenda/clients/:id'), /appGuard\('agenda'\), permissionGuard\('agenda\.customers\.read'\)/);
  assert.match(sidebar, /@if \(auth\.hasPermission\('agenda\.customers\.read'\)\) \{\s*<a routerLink="\/agenda\/clients"/);
});

test('appointment list searches on the server by text and service', () => {
  assert.match(service, /params\.set\('q', q\.q\.trim\(\)\)/);
  assert.match(service, /params\.set\('service_id'/);
  assert.match(list, /id="f-q"/);
  assert.match(list, /serviceId: this\.serviceId, q: this\.q/);
});

test('recurring appointments: preview, idempotent creation and series cancel', () => {
  assert.match(service, /\/appointments\/recurring\/preview`/);
  assert.match(service, /\/appointments\/recurring`, payload,\s*\{ headers: \{ 'Idempotency-Key': idempotencyKey \} \}/);
  assert.match(service, /\/series\/\$\{id\}\/cancel`/);
  assert.match(create, /this\.api\.previewSeries\(/);
  assert.match(create, /this\.api\.createSeries\(series, this\.idempotencyKey\)/);
  assert.match(create, /skip_unavailable: this\.skipUnavailable/);
  assert.match(create, /@if \(!repeat\) \{ <option value="pending_payment">/, 'una serie no admite apartados');
  assert.match(series, /hasPermission\('agenda\.cancel'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(series, /this\.api\.cancelSeries\(/);
  assert.match(detail, /\['\/agenda\/series', a\.series_id\]/);
});

test('client profile shows server metrics and edits only with customers.manage', () => {
  assert.match(service, /clientProfile\(id: number\)/);
  assert.match(service, /this\.http\.patch<ClientProfile>/);
  assert.match(profile, /hasPermission\('agenda\.customers\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(profile, /spent_by_currency/);
  assert.doesNotMatch(profile, /reduce\(|\.price\) \+/, 'el frontend no suma importes');
  assert.match(clients, /this\.api\.searchClients\(/);
  assert.match(detail, /\['\/agenda\/clients', a\.client\.id\]/);
});

test('.ics files are downloaded with the session, not a public link', () => {
  assert.match(service, /appointments\/\$\{id\}\/ics`, \{ responseType: 'blob' \}/);
  assert.match(service, /calendar\.ics`, \{ params, responseType: 'blob' \}/);
  assert.match(detail, /this\.api\.appointmentIcs\(a\.id\)/);
  assert.match(calendar, /this\.appointments\.calendarIcs\(/);
  assert.match(service, /URL\.revokeObjectURL/);
});
