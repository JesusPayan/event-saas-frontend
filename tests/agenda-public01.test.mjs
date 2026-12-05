// AGENDA-PUBLIC-01: página pública de reservas, «Mi cita» por enlace privado y configuración en el panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const service = read('src/app/services/agenda-public.service.ts');
const settings = read('src/app/pages/agenda/booking-page/agenda-booking-page.component.ts');
const portal = read('src/app/pages/public-booking/public-booking.component.ts');
const manage = read('src/app/pages/public-booking/public-booking-manage.component.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');

const routeBlock = (path) => {
  const start = routes.indexOf(`path: '${path}'`);
  assert.ok(start >= 0, `ruta ${path}`);
  return routes.slice(start, routes.indexOf('}', start));
};

test('panel settings route is guarded; public routes have no guards and cita precedes :slug', () => {
  assert.match(routeBlock('agenda/settings/booking-page'), /appGuard\('agenda'\), permissionGuard\('agenda\.read'\)/);
  assert.doesNotMatch(routeBlock('reservar/:slug'), /canActivate/);
  assert.doesNotMatch(routeBlock('reservar/cita'), /canActivate/);
  assert.ok(routes.indexOf("path: 'reservar/cita'") < routes.indexOf("path: 'reservar/:slug'"));
  assert.match(sidebar, /routerLink="\/agenda\/settings\/booking-page"/);
});

test('private token never goes in an API URL: it is read from the fragment and sent in the body', () => {
  assert.match(manage, /location\.hash/);
  for (const action of ['view', 'availability', 'cancel', 'reschedule']) {
    assert.match(service, new RegExp(`post<[A-Za-z]+>\\('/api/v1/public/agenda/manage/${action}'`));
  }
  assert.doesNotMatch(service, /manage\/\$\{/);
});

test('portal sends anti-bot fields, an Idempotency-Key and never prices or status', () => {
  assert.match(service, /'Idempotency-Key': idempotencyKey/);
  assert.match(portal, /form_token: p\.form_token/);
  assert.match(portal, /name="company_url"/);
  assert.match(portal, /turnstile_token/);
  assert.match(service, /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit/);
  const payload = portal.slice(portal.indexOf('this.api.book('), portal.indexOf('this.idemKey).pipe'));
  assert.doesNotMatch(payload, /price|status|client_id/);
});

test('portal shows only server availability and handles a taken slot', () => {
  assert.match(portal, /this\.api\.availability\(this\.slug/);
  assert.match(portal, /slot_unavailable'\) \{ this\.idemKey = crypto\.randomUUID\(\); this\.load\(\)/);
  assert.match(portal, /manage_url/);
  assert.match(service, /slot_unavailable: 'Ese horario se acaba de ocupar/);
});

test('manage page relies on server flags to cancel or reschedule', () => {
  assert.match(manage, /@if \(b\.can_reschedule\)/);
  assert.match(manage, /@if \(b\.can_cancel\)/);
  assert.match(service, /self_service_closed:/);
});

test('settings page saves through the API, downloads the QR as blob and respects permissions', () => {
  assert.match(settings, /hasPermission\('agenda\.settings\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(service, /put<BookingPageConfig>\('\/api\/v1\/agenda\/booking-page'/);
  assert.match(service, /booking-page\/qr\.\$\{format\}`, \{ responseType: 'blob' \}/);
  assert.match(settings, /saveBlob\(blob, `reservas-\$\{slug\}\.\$\{format\}`\)/);
  assert.match(service, /slug_taken:/);
});
