// AGENDA-CALENDAR-01: calendario de EasiAcc Agenda (vistas, arrastrar y soltar, bloqueos y walk-ins).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-calendar.service.ts');
const page = read('src/app/pages/agenda/calendar/agenda-calendar.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

test('calendar route requires the agenda app and agenda.read', () => {
  const start = routes.indexOf("path: 'agenda/calendar'");
  assert.ok(start >= 0);
  const block = routes.slice(start, routes.indexOf('}', start));
  assert.match(block, /appGuard\('agenda'\)/);
  assert.match(block, /permissionGuard\('agenda\.read'\)/);
  assert.match(sidebar, /routerLink="\/agenda\/calendar"/);
});

test('service calls the calendar, block and walk-in endpoints', () => {
  assert.match(service, /\/calendar`/);
  assert.match(service, /\/blocks`/);
  assert.match(service, /\/blocks\/\$\{id\}`/);
  assert.match(service, /\/appointments\/walk-in`/);
  assert.match(service, /'Idempotency-Key': idempotencyKey/);
  assert.match(service, /block_overlaps_appointments/);
});

test('local times are converted with the branch time zone, not the browser', () => {
  assert.match(service, /timeZone: tz/);
  assert.match(page, /zonedToUtcIso\(col\.date, minutes, v\.timezone\)/);
  assert.match(page, /zonedParts\(new Date\(\)\.toISOString\(\), v\.timezone\)/);
});

test('day, week and month views; columns by professional or resource', () => {
  for (const label of ["label: 'Día'", "label: 'Semana'", "label: 'Mes'"]) assert.ok(page.includes(label));
  assert.match(page, /<option value="professionals">Profesionales<\/option>/);
  assert.match(page, /<option value="resources">Recursos<\/option>/);
  assert.match(page, /length: 42/);
});

test('drag and drop reuses the server reschedule and respects permissions', () => {
  assert.match(page, /this\.appointments\.reschedule\(/);
  assert.match(page, /hasPermission\('agenda\.reschedule'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(page, /a\.can_move/);
  assert.match(page, /slot_interval_minutes/);
  assert.match(page, /confirm\(/);
});

test('blocks and walk-ins are gated by permissions and validated by the server', () => {
  assert.match(page, /hasPermission\('agenda\.update'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(page, /hasPermission\('agenda\.create'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(page, /this\.api\.createBlock\(/);
  assert.match(page, /this\.api\.deleteBlock\(/);
  assert.match(page, /this\.api\.walkIn\(payload, this\.walkInKey\)/);
  assert.match(page, /crypto\.randomUUID\(\)/);
});
