// AGENDA-REPORTS-01: reportes avanzados de la agenda (asistencia, clientes, demanda e ingresos).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const service = read('src/app/services/agenda-dashboard.service.ts');
const page = read('src/app/pages/agenda/reports/agenda-reports.component.ts');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const sidebarTs = read('src/app/layout/sidebar/sidebar/sidebar.ts');

test('service calls the four report endpoints and the CSV/Excel export of each', () => {
  for (const kind of ['attendance', 'clients', 'demand', 'revenue']) {
    assert.ok(service.includes(`\`\${this.baseUrl}/reports/${kind}\``), kind);
  }
  assert.ok(service.includes("`${this.baseUrl}/reports/${kind}.${format}`, { params: this.reportParams(f, o), responseType: 'blob' }"));
  assert.match(service, /export type ReportKind = 'attendance' \| 'clients' \| 'demand' \| 'revenue';/);
  assert.match(service, /params\.set\('group_by', o\.groupBy\)/);
  assert.match(service, /params\.set\('inactive_days', o\.inactiveDays\)/);
});

test('route and menu require agenda.reports.read; exports require agenda.reports.export', () => {
  assert.match(routes, /path: 'agenda\/reports',\s*loadComponent: \(\) => import\('\.\/pages\/agenda\/reports\/agenda-reports\.component'\)\.then\(m => m\.AgendaReportsComponent\),\s*canActivate: \[appGuard\('agenda'\), permissionGuard\('agenda\.reports\.read'\)\]/);
  assert.match(sidebar, /@if \(auth\.hasPermission\('agenda\.reports\.read'\)\) \{[\s\S]*?routerLink="\/agenda\/reports"[\s\S]*?<span>Reportes<\/span>[\s\S]*?\}/);
  assert.match(sidebarTs, /reports: ChartColumn/);
  assert.match(page, /canExport = computed\(\(\) => this\.auth\.hasPermission\('agenda\.reports\.export'\)\)/);
  assert.match(page, /@if \(canExport\(\)\)/);
  assert.match(page, /this\.api\.exportReport\(kind, format, f, this\.options\(\)\)/);
});

test('four tabs with their options; figures come from the server', () => {
  for (const label of ['Asistencia', 'Clientes', 'Demanda', 'Ingresos']) assert.ok(page.includes(`label: '${label}'`), label);
  for (const opt of ['value="professional">Profesional', 'value="service">Servicio', 'value="branch">Sucursal']) {
    assert.ok(page.includes(opt), opt);
  }
  // Tasas, minutos, retención y montos los da el servidor: nada de sumas ni parseo de montos en la página.
  assert.doesNotMatch(page, /reduce\(/);
  assert.doesNotMatch(page, /parseFloat|Number\(/);
  for (const field of ['r.no_show_rate', 'r.cancel_rate', 'r.no_show_change_pts', 'c.visits_per_client', 'r.rate',
    'row.attended_value', 'row.average_ticket', 'row.collected_net', 'row.commissions', 'row.share_pct', 'c.occupancy']) {
    assert.ok(page.includes(field), field);
  }
  assert.match(page, /\[routerLink\]="\['\/agenda\/clients', l\.client_id\]"/);
  assert.match(page, /canSeeClients = computed\(\(\) => this\.auth\.hasPermission\('agenda\.customers\.read'\)\)/);
});
