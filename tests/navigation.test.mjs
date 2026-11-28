// UX-NAV-01: menú lateral agrupado por uso diario.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const html = read('src/app/layout/sidebar/sidebar/sidebar.html');
const ts = read('src/app/layout/sidebar/sidebar/sidebar.ts');
const layout = read('src/app/layout/sidebar/admin-layout/admin-layout.component.html');

test('sidebar groups follow daily use and drop action shortcuts', () => {
  const headings = [...html.matchAll(/class="menu-heading">([^<]+)</g)].map(m => m[1].trim());
  for (const h of ['Operación', 'Ventas', 'Inventario y logística', 'Finanzas']) assert.ok(headings.includes(h), h);
  assert.ok(headings.indexOf('Operación') < headings.indexOf('Ventas'));
  assert.ok(headings.indexOf('Ventas') < headings.indexOf('Finanzas'));
  assert.doesNotMatch(html, /routerLink="\/quotes\/new"/);
  assert.doesNotMatch(html, /routerLink="\/logistics\/new"/);
  assert.match(html, /Administración/);
});

test('collapsible groups persist, open for the current route and reveal the active item', () => {
  assert.match(ts, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(ts, /try \{[\s\S]*localStorage\.getItem/);
  assert.match(ts, /syncRoute\(event\.urlAfterRedirects\)/);
  assert.match(ts, /scrollIntoView\(\{ block: 'nearest' \}\)/);
  assert.match(ts, /admin: \[[^\]]*'\/members'/);
  for (const group of ['inventory', 'admin', 'platform']) assert.match(html, new RegExp(`toggle\\('${group}'\\)`));
  assert.match(html, /\[attr\.aria-expanded\]="isOpen\('admin'\)"/);
});

test('account shortcuts live in the user menu', () => {
  for (const link of ['/billing/subscription', '/billing/plans', '/tenants']) {
    assert.match(layout, new RegExp(`routerLink="${link}"`), link);
  }
});
