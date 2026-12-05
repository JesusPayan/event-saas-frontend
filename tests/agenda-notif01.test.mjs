// AGENDA-NOTIF-01: avisos a clientes (correo, recordatorios y WhatsApp con consentimiento).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const routes = read('src/app/app.routes.ts');
const sidebar = read('src/app/layout/sidebar/sidebar/sidebar.html');
const appointments = read('src/app/services/agenda-appointments.service.ts');
const publicService = read('src/app/services/agenda-public.service.ts');
const settings = read('src/app/pages/agenda/notifications/agenda-notification-settings.component.ts');
const card = read('src/app/pages/agenda/appointments/agenda-appointment-notifications.component.ts');
const detail = read('src/app/pages/agenda/appointments/agenda-appointment-detail.component.ts');
const portal = read('src/app/pages/public-booking/public-booking.component.ts');
const manage = read('src/app/pages/public-booking/public-booking-manage.component.ts');

test('notifications API lives in the appointments service (no duplicate HTTP service)', () => {
  for (const fragment of ['`${this.baseUrl}/notification-settings`', '/appointments/${appointmentId}/notifications`',
    '/notifications/resend`']) {
    assert.ok(appointments.includes(fragment), fragment);
  }
  for (const code of ['whatsapp_unavailable', 'appointment_not_active', 'notifications_disabled', 'resend_limit_reached']) {
    assert.match(appointments, new RegExp(`${code}:`), code);
  }
  assert.ok(publicService.includes("'/api/v1/public/agenda/manage/notifications', { token, whatsapp }"));
});

test('settings page is guarded, in the menu and only editable with agenda.settings.manage', () => {
  const start = routes.indexOf("path: 'agenda/settings/notifications'");
  assert.ok(start >= 0);
  const block = routes.slice(start, routes.indexOf('}', start));
  assert.match(block, /appGuard\('agenda'\)/);
  assert.match(block, /permissionGuard\('agenda\.read'\)/);
  assert.match(sidebar, /routerLink="\/agenda\/settings\/notifications"[\s\S]*?Avisos a clientes/);
  assert.match(settings, /hasPermission\('agenda\.settings\.manage'\) && !this\.auth\.delegatedAccess\(\)/);
  assert.match(settings, /\[disabled\]="!canManage\(\) \|\| saving\(\)"/);
});

test('WhatsApp can only be turned on when the platform offers it and is sent only when it changed', () => {
  assert.match(settings, /\[disabled\]="!s\.whatsapp_available && !form\.whatsapp_enabled"/);
  assert.match(settings, /if \(this\.form\.whatsapp_enabled !== s\.whatsapp_enabled\) payload\.whatsapp_enabled/);
  assert.match(settings, /maxlength="300"/);
});

test('appointment card lists notices, reloads on changes and resends only with agenda.update', () => {
  assert.match(detail, /<app-agenda-appointment-notifications [^>]*\[version\]="a\.status \+ a\.start_at"/);
  assert.match(card, /hasPermission\('agenda\.update'\)/);
  assert.match(card, /@if \(canResend\(\) && active\(\)\)/);
  assert.match(card, /effect\(/);
  assert.ok(!card.includes('n.body'), 'el panel no muestra el cuerpo del mensaje');
});

test('portal asks for WhatsApp consent only when offered and never pre-checked', () => {
  assert.match(portal, /@if \(p\.notifications\?\.whatsapp\) \{/);
  assert.match(portal, /whatsapp_opt_in: false/);
  assert.match(portal, /f\.whatsapp_opt_in && p\.notifications\?\.whatsapp \? \{ whatsapp_opt_in: true \}/);
  assert.ok(!/name="whatsapp_opt_in"[^>]*checked/.test(portal));
});

test('«Mi cita» lets the client withdraw WhatsApp consent', () => {
  assert.match(manage, /setWhatsapp\(false\)/);
  assert.match(manage, /Ya no quiero avisos por WhatsApp/);
  assert.match(manage, /this\.api\.setWhatsapp\(this\.token, value\)/);
});
