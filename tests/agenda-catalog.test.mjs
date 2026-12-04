// AGENDA-CATALOG-01: servicios (variantes, tiempos, anticipo) y profesionales de EasiAcc Agenda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-catalog.service.ts');
const services = read('src/app/pages/agenda/services/agenda-services.component.ts');
const serviceDetail = read('src/app/pages/agenda/services/agenda-service-detail.component.ts');
const pros = read('src/app/pages/agenda/professionals/agenda-professionals.component.ts');
const proDetail = read('src/app/pages/agenda/professionals/agenda-professional-detail.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const home = read('src/app/pages/agenda/agenda-home/agenda-home.component.ts');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('catalog routes check app access and permissions; «new» precedes «:id»', () => {
  for (const path of ['agenda/services', 'agenda/services/:id', 'agenda/professionals', 'agenda/professionals/:id']) {
    const block = routeBlock(path);
    assert.match(block, /appGuard\('agenda'\)/, path);
    assert.match(block, /permissionGuard\('agenda\.read'\)/, path);
  }
  assert.match(routeBlock('agenda/services/new'), /permissionGuard\('agenda\.services\.manage'\)/);
  assert.match(routeBlock('agenda/professionals/new'), /permissionGuard\('agenda\.professionals\.manage'\)/);
  for (const base of ['agenda/services', 'agenda/professionals']) {
    assert.ok(routes.indexOf(`path: '${base}/new'`) < routes.indexOf(`path: '${base}/:id'`), base);
  }
});

test('service uses only the agenda API and never sends tenant_id', () => {
  assert.match(service, /baseUrl = '\/api\/v1\/agenda'/);
  for (const endpoint of ['/service-categories', '/services', '/professionals', '/linkable-members', '/schedule',
    '/time-off', '/hours']) {
    assert.ok(service.includes(endpoint), endpoint);
  }
  assert.doesNotMatch(service, /tenant_id/);
});

test('every catalog error code has a Spanish message', () => {
  for (const code of ['invalid_duration', 'invalid_buffer', 'invalid_deposit', 'deposit_exceeds_price',
    'duplicate_resource_type', 'service_name_taken', 'category_in_use', 'professional_name_taken', 'user_not_member',
    'user_already_linked', 'branch_not_assigned', 'branch_has_schedule', 'billing_entitlement_denied']) {
    assert.match(service, new RegExp(`${code}: '`), code);
  }
  assert.match(service, /\.\.\.BRANCH_ERRORS/);
});

test('pages use company terminology and hide edit actions without permission or with delegated access', () => {
  assert.match(services, /terms\['service'\]/);
  assert.match(pros, /terms\['professional'\]/);
  for (const [src, perm] of [[services, 'agenda.services.manage'], [serviceDetail, 'agenda.services.manage'],
    [pros, 'agenda.professionals.manage'], [proDetail, 'agenda.professionals.manage']]) {
    assert.ok(src.includes(`hasPermission('${perm}') && !this.auth.delegatedAccess()`), perm);
  }
});

test('professional detail covers schedule, time off and server-computed hours', () => {
  assert.match(proDetail, /setProfessionalSchedule/);
  assert.match(proDetail, /createTimeOff/);
  assert.match(proDetail, /deleteTimeOff/);
  assert.match(proDetail, /professionalHours/);
  assert.match(proDetail, /confirm\(/);
});

test('sidebar and home link services and professionals without promising bookings', () => {
  assert.match(sidebar, /routerLink="\/agenda\/services"/);
  assert.match(sidebar, /routerLink="\/agenda\/professionals"/);
  assert.match(home, /\/agenda\/services/);
  assert.match(home, /\/agenda\/professionals/);
  assert.match(home, /todavía no se pueden agendar citas/);
});
