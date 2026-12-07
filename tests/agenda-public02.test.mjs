// AGENDA-PUBLIC-02: políticas de cancelación, aviso de privacidad del negocio, consentimiento y ajustes móviles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const service = read('src/app/services/agenda-public.service.ts');
const appointments = read('src/app/services/agenda-appointments.service.ts');
const settings = read('src/app/pages/agenda/booking-page/agenda-booking-page.component.ts');
const portal = read('src/app/pages/public-booking/public-booking.component.ts');
const manage = read('src/app/pages/public-booking/public-booking-manage.component.ts');
const detail = read('src/app/pages/agenda/appointments/agenda-appointment-detail.component.ts');

test('service types carry the policy fields and the new error codes have messages', () => {
  for (const field of ['privacy_url', 'privacy_text', 'policy_text', 'cancel_notice_minutes', 'max_online_reschedules',
    'min_advance_minutes', 'has_privacy_notice']) {
    assert.match(service, new RegExp(`${field}[?]?:`), field);
  }
  assert.match(service, /accept_terms: true/);
  assert.match(service, /reschedules_left: number/);
  for (const code of ['privacy_notice_required', 'invalid_url', 'invalid_number', 'terms_not_accepted',
    'reschedule_limit_reached', 'policy_version_not_found']) {
    assert.match(service, new RegExp(`${code}:`), code);
  }
  assert.match(service, /get<PolicyVersion>\(`\/api\/v1\/agenda\/policy-versions\/\$\{id\}`\)/);
  assert.match(appointments, /consent\?: \{ policy_version_id: number; accepted_at: string \} \| null/);
});

test('portal requires explicit consent before booking and links the business privacy notice safely', () => {
  assert.match(portal, /name="accept_terms"/);
  assert.match(portal, /accept_terms: true/);
  assert.match(portal, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(portal, /accept_terms[^\n]*checked/);  // nunca premarcado
});

test('portal is mobile friendly: day chips, large tap targets and pre-line texts', () => {
  assert.match(portal, /role="tablist"/);
  assert.match(portal, /min-h-11/);
  assert.match(portal, /whitespace-pre-line/);
  assert.match(portal, /setTitle\(/);
});

test('«Mi cita» shows the accepted policy, reschedules left and is not indexed', () => {
  assert.match(manage, /b\.policy; as pol/);
  assert.match(manage, /b\.reschedules_left/);
  assert.match(manage, /reschedule_limit_reached/);
  assert.match(manage, /name: 'robots', content: 'noindex, nofollow'/);
  assert.match(manage, /removeTag\("name='robots'"\)/);
  assert.match(manage, /role="tablist"/);
  assert.match(manage, /min-h-11/);
});

test('panel settings capture policies and warn that publishing needs a privacy notice', () => {
  for (const name of ['privacy_url', 'privacy_text', 'policy', 'notice', 'resch']) {
    assert.match(settings, new RegExp(`name="${name}"`), name);
  }
  assert.match(settings, /Para publicar la página necesitas un aviso de privacidad/);
  assert.match(settings, /EasiAcc no redacta/);
  assert.match(settings, /rescheduleOptions = \[0, 1, 2, 3, 4, 5\]/);
});

test('appointment detail shows consent and loads the exact accepted version on demand', () => {
  assert.match(detail, /a\.consent; as c/);
  assert.match(detail, /policyVersion\(id\)/);
  assert.match(detail, /Ver lo que aceptó/);
});
