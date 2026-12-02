// LOG-ADV-01: listas de preparación y de carga por evento.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('event inventory offers preparation and loading PDFs from the server', () => {
  const service = read('src/app/services/inventory-reservations.service.ts');
  const html = read('src/app/pages/events/event-detail/event-inventory-reservations/event-inventory-reservations.component.html');
  assert.match(service, /\/pick-list\.pdf`/);
  assert.match(service, /responseType: 'blob'/);
  assert.match(html, /downloadPickList\('preparation'\)/);
  assert.match(html, /downloadPickList\('loading'\)/);
});
