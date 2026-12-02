// CUSTOMER-PORTAL-01: cotización interactiva por enlace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('public quote page is outside the admin layout and reads the token from the fragment', () => {
  const routes = read('src/app/app.routes.ts');
  const i = routes.indexOf("path: 'cotizacion'");
  assert.ok(i > routes.indexOf('Fin de children de AdminLayoutComponent'));
  assert.doesNotMatch(routes.slice(i, i + 200), /canActivate/);
  const page = read('src/app/pages/public-quote/public-quote.component.ts');
  assert.match(page, /tokenFromFragment/);
  assert.match(page, /history\.replaceState/);
});

test('public calls send the token in the body, never in the URL', () => {
  const service = read('src/app/services/quote-portal.service.ts');
  assert.match(service, /'\/api\/v1\/public\/quotes\/view', \{ token \}/);
  assert.doesNotMatch(service, /public\/quotes\/\$\{token/);
  assert.match(service, /accept_terms: true, fingerprint/);
});

test('quote detail manages the client link', () => {
  const html = read('src/app/pages/quotes/quote-detail/quote-detail.html');
  assert.match(html, /\(click\)="createShareLink\(\)"/);
  assert.match(html, /\(click\)="revokeShareLink\(\)"/);
  assert.match(html, /whatsappUrl\(\)/);
});
