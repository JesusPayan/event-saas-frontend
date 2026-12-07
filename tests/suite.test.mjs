// AGENDA-CORE-01: EasiAcc Suite — selector de aplicaciones, portal y EasiAcc Agenda (vista previa).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const guards = read('src/app/services/auth.guard.ts');
const service = read('src/app/services/suite.service.ts');
const switcher = read('src/app/shared/components/app-switcher/app-switcher.ts');
const suitePage = read('src/app/pages/suite/suite-page.component.ts');
const home = read('src/app/pages/agenda/agenda-home/agenda-home.component.ts');
const terminology = read('src/app/pages/agenda/agenda-terminology/agenda-terminology.component.ts');
const layout = read('src/app/layout/sidebar/admin-layout/admin-layout.component.html');
const sidebarHtml = read('src/app/layout/sidebar/sidebar/sidebar.html');
const sidebarTs = read('src/app/layout/sidebar/sidebar/sidebar.ts');
const suiteCore = read('src/app/core/suite.ts');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('agenda routes require server-side app access and agenda.read', () => {
  for (const path of ['agenda', 'agenda/settings/terminology']) {
    const block = routeBlock(path);
    assert.match(block, /appGuard\('agenda'\)/, path);
    assert.match(block, /permissionGuard\('agenda\.read'\)/, path);
  }
  assert.match(routeBlock('suite'), /SuitePageComponent/);
});

test('appGuard asks the server and redirects to the portal with the reason', () => {
  assert.match(guards, /export const appGuard = \(code: string\)/);
  assert.match(guards, /suite\.access\(code\)/);
  assert.match(guards, /createUrlTree\(\['\/suite'\], \{ queryParams: \{ app: code, reason: r\.reason \} \}\)/);
  assert.match(guards, /catchError\(/, 'un error del servidor nunca concede acceso');
});

test('suite service uses the documented endpoints and never sends tenant ids', () => {
  for (const endpoint of ['/apps`', '/apps/${encodeURIComponent(code)}/access', '/terminology/agenda']) {
    assert.ok(service.includes(endpoint), endpoint);
  }
  assert.match(service, /baseUrl = '\/api\/v1\/suite'/);
  assert.doesNotMatch(service, /tenant_id/);
});

test('switcher lists only apps the server allows and reloads per company', () => {
  assert.match(switcher, /a\.access\.allowed && a\.route/);
  assert.match(switcher, /this\.auth\.tenant\(\)[\s\S]*this\.suite\.loadApps\(\)/);
  assert.match(switcher, /routerLink="\/suite"/);
  assert.match(switcher, /aria-haspopup="menu"/);
  assert.match(switcher, /keydown\.escape/);
  assert.match(layout, /<app-app-switcher \/>/);
  assert.match(layout, /routerLink="\/suite"/);
});

test('portal separates access, other apps and coming soon without selling unreleased apps', () => {
  assert.match(suitePage, /status !== 'coming_soon'/);
  assert.match(suitePage, /a\.status === 'coming_soon'/);
  assert.match(suitePage, /app\.purchasable && canManageBilling\(\)/);
  assert.match(suitePage, /Aún no están disponibles ni se pueden contratar/);
  assert.doesNotMatch(suitePage, /\$\s?\d/, 'sin precios fijos en la interfaz');
});

test('agenda pages do not simulate unreleased functionality', () => {
  // AGENDA-CALENDAR-01: citas y calendario ya existen; las reservaciones en línea aún no.
  assert.match(home, /routerLink="\/agenda\/calendar"/);
  assert.doesNotMatch(home, /routerLink="\/agenda\/bookings/);
  assert.match(home, /Próximamente/);
  assert.match(terminology, /agenda\.settings\.manage/);
  assert.match(terminology, /delegatedAccess\(\)/);
  assert.match(terminology, /maxlength="40"/);
});

test('sidebar switches its operational menu by suite app', () => {
  assert.match(suiteCore, /agenda: \['\/agenda'\]/);
  assert.match(suiteCore, /return 'events'/);
  assert.match(sidebarTs, /this\.currentApp\.set\(appForUrl\(path\)\)/);
  assert.match(sidebarHtml, /@if \(currentApp\(\) === 'agenda'\)/);
  assert.match(sidebarHtml, /routerLink="\/agenda\/settings\/terminology"/);
  // Administración y Plataforma quedan fuera del bloque condicional.
  assert.ok(sidebarHtml.indexOf('fin del menú de EasiAcc Events') < sidebarHtml.indexOf("toggle('admin')"));
});
