// SALES-ADV-02: edición con versiones, duplicado y plantillas de cotización.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('quote edit route requires quotes.create and reuses the form', () => {
  const routes = read('src/app/app.routes.ts');
  const i = routes.indexOf("path: 'quotes/:id/edit'");
  assert.ok(i > 0);
  assert.match(routes.slice(i, i + 250), /quote-form/);
  assert.match(routes.slice(i, i + 250), /permissionGuard\('quotes\.create'\)/);
});

test('form edits with PUT, locks client and event, and applies templates', () => {
  const form = read('src/app/pages/quotes/quote-form/quote-form.ts');
  const service = read('src/app/services/quotes.ts');
  assert.match(service, /this\.http\.put<.*>\(`\$\{this\.apiUrl\}\/\$\{id\}`/);
  assert.match(form, /editQuote\(editId/);
  assert.match(form, /client_id\.disable\(\)/);
  assert.match(form, /event_id\.disable\(\)/);
  assert.match(form, /applyTemplate/);
});

test('detail offers edit, duplicate, template and versions', () => {
  const html = read('src/app/pages/quotes/quote-detail/quote-detail.html');
  assert.match(html, /\['\/quotes', q\.id, 'edit'\]/);
  assert.match(html, /\(click\)="duplicate\(\)"/);
  assert.match(html, /\(click\)="saveTemplate\(\)"/);
  assert.match(html, /\(click\)="toggleVersions\(\)"/);
});
