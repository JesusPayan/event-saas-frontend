// AGENDA-DASH-01: tablero de la agenda, exportaciones CSV y cobros de citas en Finanzas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const service = read('src/app/services/agenda-dashboard.service.ts');
const dashboard = read('src/app/pages/agenda/dashboard/agenda-dashboard.component.ts');
const home = read('src/app/pages/agenda/agenda-home/agenda-home.component.ts');
const appointments = read('src/app/services/agenda-appointments.service.ts');
const finance = read('src/app/pages/finance/finance-page.component.html');
const financeService = read('src/app/services/finance.service.ts');

test('dashboard service calls the server endpoints and downloads CSV as blobs', () => {
  assert.ok(service.includes('`${this.baseUrl}/dashboard`'));
  // AGENDA-EXPORT-01: la extensión (csv por defecto, xlsx) elige el formato.
  assert.ok(service.includes("`${this.baseUrl}/reports/appointments.${format}`, { params: this.params(f), responseType: 'blob' }"));
  assert.ok(service.includes("`${this.baseUrl}/reports/payments.${format}`, { params: this.params(f), responseType: 'blob' }"));
  assert.match(service, /export type ExportFormat = 'csv' \| 'xlsx';/);
  assert.match(service, /exportAppointments\(f: DashboardFilters, format: ExportFormat = 'csv'\)/);
  for (const p of ["'from'", "'to'", "'branch_id'", "'professional_id'", "'status'"]) assert.ok(service.includes(p), p);
  assert.match(appointments, /professional_not_found:/);
  assert.match(appointments, /export_too_large:/);
});

test('home shows the dashboard only with agenda.reports.read and keeps the quick links', () => {
  assert.match(home, /@if \(auth\.hasPermission\('agenda\.reports\.read'\)\) \{\s*<app-agenda-dashboard \/>/);
  for (const link of ['/agenda/calendar', '/agenda/appointments', '/agenda/availability', '/agenda/services',
    '/agenda/professionals', '/agenda/clients']) {
    assert.ok(home.includes(`routerLink="${link}"`), link);
  }
  assert.doesNotMatch(home, /Avisos al cliente, reservaciones en línea y cobro de anticipos/);
});

test('figures come from the server: no client-side KPI or money arithmetic', () => {
  assert.doesNotMatch(dashboard, /reduce\(/);
  assert.doesNotMatch(dashboard, /parseFloat|Number\(.*amount/);
  assert.match(dashboard, /d\.kpis\[tile\.key\]/);
  assert.match(dashboard, /d\.collected\.current\[cur\]\.net/);
  for (const key of ['appointments', 'completed', 'occupancy', 'no_show_rate', 'cancel_rate', 'online', 'new_clients',
    'recurring_clients']) {
    assert.ok(dashboard.includes(`key: '${key}'`), key);
  }
});

test('chart is accessible: tooltip on hover and focus, and a table view', () => {
  assert.match(dashboard, /role="tooltip"[^>]*group-hover:block group-focus:block/);
  assert.match(dashboard, /tabindex="0" \[attr\.aria-label\]="dayTip\(day\)"/);
  assert.match(dashboard, /<summary[^>]*>Ver como tabla<\/summary>/);
  assert.match(dashboard, /<figure[\s\S]*<figcaption/);
});

test('exports require agenda.reports.export and are saved with the session', () => {
  assert.match(dashboard, /hasPermission\('agenda\.reports\.export'\)/);
  assert.match(dashboard, /@if \(canExport\(\)\)/);
  assert.match(dashboard, /saveBlob\(blob,/);
});

test('finance links appointment movements to the appointment', () => {
  assert.match(financeService, /appointment\?: \{ id: number; service_name: string \| null \} \| null;/);
  assert.match(finance, /@if \(m\.appointment\) \{ <a [^>]*\[routerLink\]="\['\/agenda\/appointments', m\.appointment\.id\]"/);
});

test('AGENDA-EXPORT-01: CSV and Excel buttons share the same filters and permission', () => {
  for (const b of ["export('appointments')\">Citas (CSV)", "export('appointments', 'xlsx')\">Citas (Excel)",
    "export('payments')\">Cobros (CSV)", "export('payments', 'xlsx')\">Cobros (Excel)"]) {
    assert.ok(dashboard.includes(b), b);
  }
  assert.match(dashboard, /@if \(canExport\(\)\)/);
  assert.match(dashboard, /_\$\{f\.from\}_\$\{f\.to\}\.\$\{format\}`/);
  assert.match(dashboard, /this\.api\.exportAppointments\(f, format\) : this\.api\.exportPayments\(f, format\)/);
});
