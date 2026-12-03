// PAY-02: calendario de pagos del contrato.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('schedule calls live in the contract payments service and never send tenant_id', () => {
  const service = read('src/app/services/contract-payments.service.ts');
  assert.match(service, /payment-schedule`, \{ installments \}/);
  assert.match(service, /'\/api\/v1\/payments\/installments\/upcoming'/);
  const input = service.slice(service.indexOf('export interface InstallmentInput'));
  assert.doesNotMatch(input.slice(0, input.indexOf('}')), /tenant_id/);
});

test('contract payments page shows and edits the schedule only when allowed', () => {
  const html = read('src/app/pages/contract-payments/contract-payments.component.html');
  assert.match(html, /@if \(canUpdatePayments\(\) && plan\.editable && !editingSchedule\(\)\)/);
  assert.match(html, /\(click\)="splitEvenly\(\)"/);
  assert.match(html, /\(click\)="chargeInstallment\(inst\)"/);
  const ts = read('src/app/pages/contract-payments/contract-payments.component.ts');
  assert.match(ts, /overdue: 'Vencido'/);
  assert.match(ts, /schedule_exceeds_total/);
});

test('dashboard registers the payments due widget (PAY-03)', () => {
  const ts = read('src/app/pages/dashboard-component/dashboard.component.ts');
  assert.match(ts, /\{ id: 'payments_due', module: 'COMMERCIAL_PAYMENTS', permission: 'contracts.read' \}/);
  assert.match(ts, /upcomingInstallments\(14\)/);
  const html = read('src/app/pages/dashboard-component/dashboard.component.html');
  assert.match(html, /\['\/contracts', inst\.contract_id, 'payments'\]/);
});
