// INV-ADV-01 / INV-ADV-02: paquetes, tiempos entre eventos y apartados temporales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const bundles = read('src/app/services/inventory-bundles.service.ts');
const reservations = read('src/app/services/inventory-reservations.service.ts');
const eventTs = read('src/app/pages/events/event-detail/event-inventory-reservations/event-inventory-reservations.component.ts');
const eventHtml = read('src/app/pages/events/event-detail/event-inventory-reservations/event-inventory-reservations.component.html');
const form = read('src/app/pages/inventory/inventory-form.component.ts');

test('bundles page is an inventory module screen', () => {
  const i = routes.indexOf("path: 'inventory/bundles'");
  assert.ok(i > 0);
  assert.match(routes.slice(i, i + 300), /moduleGuard\('INVENTORY'\), permissionGuard\('inventory\.read'\)/);
  assert.match(sidebar, /routerLink="\/inventory\/bundles"/);
});

test('bundle client uses the bundle endpoints and maps server errors', () => {
  assert.match(bundles, /\/inventory\/bundles/);
  assert.match(bundles, /\/bundle-reservations`/);
  assert.match(bundles, /bundle-reservations\/\$\{bundleId\}\/cancel/);
  for (const code of ['insufficient_inventory', 'bundle_in_use', 'component_on_hold']) {
    assert.match(bundles, new RegExp(`${code}:`));
  }
});

test('temporary holds are optional and confirmable; buffers are captured on the item', () => {
  assert.match(reservations, /hold_minutes: holdMinutes/);
  assert.match(reservations, /reservations\/\$\{reservationId\}\/confirm/);
  assert.match(eventTs, /isActiveHold/);
  assert.match(eventHtml, /Confirmar apartado/);
  assert.match(eventHtml, /saveBundle\(\)/);
  assert.match(form, /name="prep_minutes"/);
  assert.match(form, /name="cleanup_minutes"/);
});

test('inventory bundles are labeled «Kits» and do not clash with the website catalog', () => {
  assert.match(sidebar, /routerLink="\/inventory\/bundles"[^>]*>Kits</);
  assert.match(sidebar, /Catálogo y paquetes/);
  assert.doesNotMatch(read('src/app/pages/inventory/inventory-bundles/inventory-bundles.component.html'), /[Pp]aquete/);
});

test('quotes can include kits that reserve components on acceptance (INV-ADV-03)', () => {
  const formTs = read('src/app/pages/quotes/quote-form/quote-form.ts');
  const formHtml = read('src/app/pages/quotes/quote-form/quote-form.html');
  const detail = read('src/app/pages/quotes/quote-detail/quote-detail.ts');
  assert.match(formTs, /bundle_id: Number\(item\.bundle_id\)/);
  assert.match(formTs, /availabilityForEvent\(bundleId, eventId\)/);
  assert.match(formHtml, /\+ Agregar kit/);
  assert.match(detail, /bundle_unavailable/);
});
