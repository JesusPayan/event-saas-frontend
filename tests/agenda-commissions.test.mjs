import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-commissions.service.ts');
const page = read('src/app/pages/agenda/commissions/agenda-commissions.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

test('commissions route requires Agenda and agenda.commissions.manage; menu shows it only with the permission', () => {
  const index = routes.indexOf("path: 'agenda/commissions'");
  assert.ok(index > 0);
  const block = routes.slice(index, index + 300);
  assert.match(block, /appGuard\('agenda'\)/);
  assert.match(block, /permissionGuard\('agenda\.commissions\.manage'\)/);
  assert.match(sidebar, /hasPermission\('agenda\.commissions\.manage'\)\) \{\s*<a routerLink="\/agenda\/commissions"/);
});

test('one HTTP service for commissions covering rules, list, sync and settlements', () => {
  for (const url of ['/commission-rules', '/commissions`', '/commissions/sync', '/commission-settlements', '/void`']) {
    assert.ok(service.includes(url), url);
  }
  assert.doesNotMatch(page, /HttpClient/);
});

test('amounts come from the server; the page never computes commissions', () => {
  // Sin aritmética de montos en la página: solo se formatean los valores del servidor.
  assert.doesNotMatch(page, /rate_value\)?\s*\*|amount\)?\s*\*|\/\s*100\b/);
  assert.doesNotMatch(page, /reduce\(/);
  assert.match(page, /hasPermission\('agenda\.commissions\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(page, /confirm\(/);
  assert.match(page, /voidSettlement\(s\.id, reason\.trim\(\)\)/);
});
