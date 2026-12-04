// AGENDA-CORE-02: sucursales, horarios, días especiales y recursos de EasiAcc Agenda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-branches.service.ts');
const list = read('src/app/pages/agenda/branches/agenda-branches.component.ts');
const detail = read('src/app/pages/agenda/branches/agenda-branch-detail.component.ts');
const resources = read('src/app/pages/agenda/resources/agenda-resources.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('agenda branch and resource routes check app access and permissions', () => {
  for (const path of ['agenda/branches', 'agenda/branches/:id', 'agenda/resources']) {
    const block = routeBlock(path);
    assert.match(block, /appGuard\('agenda'\)/, path);
    assert.match(block, /permissionGuard\('agenda\.read'\)/, path);
  }
  assert.match(routeBlock('agenda/branches/new'), /permissionGuard\('agenda\.branches\.manage'\)/);
  // «new» debe declararse antes de «:id» para no tratarse como id.
  assert.ok(routes.indexOf("path: 'agenda/branches/new'") < routes.indexOf("path: 'agenda/branches/:id'"));
});

test('service talks only to the agenda API and never sends tenant_id', () => {
  assert.match(service, /baseUrl = '\/api\/v1\/agenda'/);
  for (const endpoint of ['/branches', '/schedule', '/hours', '/exceptions', '/resources']) {
    assert.ok(service.includes(endpoint), endpoint);
  }
  assert.doesNotMatch(service, /tenant_id/);
  assert.match(service, /export class AgendaBranchesService/);
});

test('every server error code has a Spanish message', () => {
  for (const code of ['branch_name_taken', 'invalid_timezone', 'overlapping_intervals', 'too_many_intervals',
    'exception_overlap', 'exception_in_past', 'resource_name_taken', 'branch_inactive', 'invalid_capacity',
    'billing_entitlement_denied', 'app_access_denied', 'forbidden']) {
    assert.match(service, new RegExp(`${code}: '`), code);
  }
});

test('editing requires manage permissions and no delegated access', () => {
  assert.match(list, /hasPermission\('agenda\.branches\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(detail, /hasPermission\('agenda\.branches\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(resources, /hasPermission\('agenda\.resources\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
});

test('branch detail edits the weekly schedule, special days and shows server-computed hours', () => {
  assert.match(detail, /setSchedule\(/);
  assert.match(detail, /createException\(/);
  assert.match(detail, /deleteException\(/);
  assert.match(detail, /this\.api\.hours\(/);
  assert.match(detail, /Próximos 14 días/);
  assert.match(detail, /type="time"/);
  // Desactivar pide confirmación y nunca borra.
  assert.match(detail, /confirm\('¿Desactivar la sucursal\?/);
  assert.doesNotMatch(service, /delete<[^>]*>\(`\$\{this\.baseUrl\}\/branches\/\$\{id\}`\)/);
});

test('pages use the company terminology and the sidebar links them', () => {
  assert.match(list, /terms\['branch'\]/);
  assert.match(resources, /terms\['resource'\]/);
  assert.match(sidebar, /routerLink="\/agenda\/branches"/);
  assert.match(sidebar, /routerLink="\/agenda\/resources"/);
});
