import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-appointments.service.ts');
const page = read('src/app/pages/agenda/waitlist/agenda-waitlist.component.ts');
const card = read('src/app/pages/agenda/appointments/agenda-appointment-waitlist.component.ts');
const detail = read('src/app/pages/agenda/appointments/agenda-appointment-detail.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

test('waitlist route is an Agenda page guarded by app access and agenda.read', () => {
  const index = routes.indexOf("path: 'agenda/waitlist'");
  assert.ok(index > 0);
  const block = routes.slice(index, index + 300);
  assert.match(block, /appGuard\('agenda'\)/);
  assert.match(block, /permissionGuard\('agenda\.read'\)/);
  assert.match(sidebar, /routerLink="\/agenda\/waitlist"/);
});

test('waitlist lives in the single appointments service (no duplicate HTTP service)', () => {
  for (const method of ['waitlist(', 'addToWaitlist(', 'updateWaitlist(', 'waitlistContacted(', 'cancelWaitlist(',
    'waitlistMatches(', 'bookFromWaitlist(', 'waitlistCandidates(']) {
    assert.ok(service.includes(method), method);
  }
  assert.match(service, /waitlist\/\$\{id\}\/book`[\s\S]{0,80}'Idempotency-Key': idempotencyKey/);
  assert.match(service, /WAITLIST_ERRORS\[code\]/);
  assert.doesNotMatch(page, /HttpClient/);
});

test('slots come from the server; the page never computes availability', () => {
  assert.match(page, /waitlistMatches\(/);
  assert.doesNotMatch(page, /availability\(/);
  assert.match(page, /bookFromWaitlist\(p\.entry\.id, \{ start_at: p\.slot\.start_at/);
  // Escribir requiere permiso y no se ofrece con acceso delegado (solo lectura).
  assert.match(page, /hasPermission\('agenda\.create'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(page, /hasPermission\('agenda\.update'\) && !this\.auth\.delegatedAccess\(\)/);
});

test('appointment detail shows waitlist candidates only when the slot is free', () => {
  assert.match(detail, /<app-agenda-appointment-waitlist/);
  assert.match(card, /d\.slot_free && d\.items\.length/);
  assert.match(card, /waitlistCandidates\(/);
  assert.match(card, /confirm\(/);
  // Al ir de la cita liberada a la nueva, la ruta reutiliza el componente: el detalle debe recargar por paramMap.
  assert.match(detail, /this\.route\.paramMap\.subscribe\(/);
});
