// WEB-01 (EasiAcc Web): rutas, permisos, menú, notificaciones, cotización desde solicitud y proxy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const sidebarTs = read('src/app/layout/sidebar/sidebar/sidebar.ts');
const service = read('src/app/services/website.service.ts');

const block = (path) => {
  const i = routes.indexOf(`path: '${path}'`);
  assert.ok(i > 0, path);
  return routes.slice(i, i + 260);
};

test('website routes require the right tenant permission', () => {
  for (const path of ['website', 'website/settings', 'website/catalog', 'website/gallery']) {
    assert.match(block(path), /permissionGuard\('website\.manage'\)/, path);
  }
  for (const path of ['website/requests', 'website/requests/:id']) {
    assert.match(block(path), /permissionGuard\('website\.requests'\)/, path);
  }
  assert.match(block('websites'), /platformGuard\('platform\.orgs\.manage'\)/);
});

test('sidebar shows «Mi página web» as a collapsible group by permission', () => {
  assert.match(sidebar, /Mi página web/);
  assert.match(sidebar, /toggle\('website'\)/);
  assert.match(sidebarTs, /website: \['\/website'\]/);
  assert.match(sidebarTs, /hasPermission\('website\.manage'\) \|\| this\.auth\.hasPermission\('website\.requests'\)/);
  assert.match(sidebar, /routerLink="\/platform\/websites"/);
});

test('the client never sends tenant ids or prices for public data', () => {
  // Solo aparece en la respuesta del panel de plataforma; nunca se envía desde la empresa.
  assert.equal((service.match(/tenant_id/g) || []).length, 1);
  assert.match(service, /tenant_id: number; tenant_name/);
  assert.match(service, /\/api\/v1\/website/);
  // La cotización se arma con el formulario existente (precios calculados en el backend).
  const form = read('src/app/pages/quotes/quote-form/quote-form.ts');
  assert.match(form, /queryParamMap\.get\('fromRequest'\)/);
  assert.match(form, /updateRequest\(requestId, \{ quote_id: quote\.id \}\)/);
  const detail = read('src/app/pages/website/website-request-detail.component.ts');
  assert.match(detail, /navigate\(\['\/quotes\/new'\], \{ queryParams: \{ fromRequest/);
});

test('preview is isolated and notifications live in the header', () => {
  const settings = read('src/app/pages/website/website-settings.component.html');
  assert.match(settings, /<iframe[^>]*sandbox=""/);
  const layout = read('src/app/layout/sidebar/admin-layout/admin-layout.component.html');
  assert.match(layout, /Notificaciones/);
  assert.match(read('src/app/layout/sidebar/admin-layout/admin-layout.component.ts'), /setInterval\(\(\) => this\.loadNotifications\(\), 60000\)/);
});

test('public pages are proxied without capturing app routes', () => {
  const proxy = JSON.parse(read('proxy.conf.json'));
  assert.ok(proxy['/e/'] && proxy['/web-media/'] && proxy['/web-assets/']);
  assert.equal(proxy['/e'], undefined, '"/e" would also capture /events');
  const nginx = read('deploy/nginx.conf.template');
  assert.match(nginx, /location \^~ \/e\/ \{/);
  assert.match(nginx, /location \^~ \/web-media\/ \{/);
});
