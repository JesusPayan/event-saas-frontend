// CTR-01: plantillas de contrato.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('templates route lives under /contracts before the :id routes', () => {
  const routes = read('src/app/app.routes.ts');
  const templates = routes.indexOf("path: 'templates'");
  assert.ok(templates > routes.indexOf("path: 'contracts'") && templates < routes.indexOf("path: ':id/signatures'"));
});

test('contracts service sends template_id only when chosen and never tenant_id', () => {
  const service = read('src/app/services/contracts.service.ts');
  assert.match(service, /templateId \? \{ quote_id: quoteId, template_id: templateId \} : \{ quote_id: quoteId \}/);
  assert.match(service, /\$\{this\.endpoint\}\/\$\{contractId\}\/terms/);
  assert.doesNotMatch(service, /tenant_id/);
});

test('terms can only be edited on draft contracts with permission', () => {
  const terms = read('src/app/pages/contracts/contract-terms/contract-terms.component.ts');
  assert.match(terms, /status === 'draft' && this\.auth\.hasPermission\('contracts\.update'\)/);
  assert.match(terms, /requires_new_document/);
  assert.match(read('src/app/pages/contract-signatures/contract-signatures.component.html'), /<app-contract-terms \[contractId\]="contractId" \/>/);
});

test('quote review lets the user pick a template', () => {
  const html = read('src/app/pages/quotes/quote-detail/quote-detail.html');
  assert.match(html, /\(ngModelChange\)="contractTemplateId\.set\(\$event\)"/);
  assert.match(read('src/app/pages/quotes/quote-detail/quote-detail.ts'), /createFromQuote\(q\.id, this\.contractTemplateId\(\)\)/);
});
