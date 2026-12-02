// FIN-02: rol de plataforma «Finanzas» (solo lectura).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('finance role is no longer reserved and lands on platform finances', () => {
  const roles = read('src/app/pages/platform/platform-roles/platform-roles.component.ts');
  assert.match(roles, /reserved = \['support', 'auditor'\]/);
  assert.match(roles, /finance: 'Consulta las finanzas/);
  assert.match(read('src/app/pages/tenants-component/tenants.component.ts'),
    /hasPlatformPermission\('platform\.finance\.read'\)\) return '\/platform\/finance'/);
  // Solo el permiso de administración registra egresos.
  assert.match(read('src/app/pages/finance/finance-page.component.ts'), /platform\.finance\.manage/);
});
