// TECH-01: un solo servicio HTTP de cotizaciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out); else if (path.endsWith('.ts')) out.push(path);
  }
  return out;
}

test('quotes have a single HTTP service', () => {
  assert.equal(existsSync(resolve(root, 'src/app/services/quotes.service.ts')), false);
  const classes = walk(resolve(root, 'src/app')).filter(f => /export class QuotesService\b/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(classes.map(f => f.slice(root.length + 1)), ['src/app/services/quotes.ts']);
  const service = readFileSync(resolve(root, 'src/app/services/quotes.ts'), 'utf8');
  for (const method of ['getQuotes(', 'getQuote(', 'createQuote(', 'changeStatus(', 'downloadPdf(', 'updateItem(', 'editQuote(']) {
    assert.ok(service.includes(method), method);
  }
});
