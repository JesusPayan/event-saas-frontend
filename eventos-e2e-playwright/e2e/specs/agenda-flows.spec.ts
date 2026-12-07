import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test, expect, type TenantSession } from '../fixtures/tenant';
import type { APIRequestContext, Page } from '@playwright/test';

/**
 * AGENDA-QA-01: flujos principales de EasiAcc Agenda contra el servidor aislado de pruebas.
 *
 * Activar Agenda requiere suscripción y bandera de plataforma; el backend ofrece `flask e2e grant-agenda <empresa>`,
 * que solo corre con FLASK_ENV=test y la base `crm_events_test`. Configura:
 *   E2E_AGENDA_GRANT="flask --app app:create_app e2e grant-agenda"   (comando, sin el id)
 *   E2E_BACKEND_DIR=/ruta/a/events-saas-backend                         (con el entorno de pruebas cargado)
 * Sin esas variables las pruebas se omiten (no se puede activar Agenda solo por API).
 */
const GRANT = process.env.E2E_AGENDA_GRANT;
const BACKEND_DIR = process.env.E2E_BACKEND_DIR;
test.skip(!GRANT || !BACKEND_DIR, 'Define E2E_AGENDA_GRANT y E2E_BACKEND_DIR para activar Agenda en la base de pruebas.');

function grantAgenda(t: TenantSession) {
  // El id es un número que devolvió la API; no se interpola texto externo en el comando.
  expect(Number.isInteger(t.tenantId)).toBeTruthy();
  execSync(`${GRANT} ${t.tenantId}`, { cwd: BACKEND_DIR, stdio: 'pipe', env: process.env });
}

type World = { api: string; branch: number; service: number; pro: number; serviceName: string };

async function agendaWorld(request: APIRequestContext, apiUrl: string, t: TenantSession): Promise<World> {
  const api = `${apiUrl}/api/v1/agenda`;
  const ok = async (method: 'post' | 'put', url: string, data: unknown, status = 200) => {
    const r = await request[method](`${api}${url}`, { headers: t.headers, data });
    expect(r.status(), `${url}: ${await r.text()}`).toBe(status);
    return r.json();
  };
  const week = [0, 1, 2, 3, 4, 5, 6];
  const branch = await ok('post', '/branches', { name: 'Sucursal Centro', timezone: 'America/Mazatlan' }, 201);
  await ok('put', `/branches/${branch.id}/schedule`, { intervals: week.map((d) => ({ weekday: d, opens_at: '08:00', closes_at: '21:00' })) });
  const serviceName = `Corte E2E ${randomUUID().slice(0, 6)}`;
  const service = await ok('post', '/services', { name: serviceName, duration_minutes: 30, buffer_after_minutes: 10,
    price: '200', branch_ids: [branch.id] }, 201);
  const pro = await ok('post', '/professionals', { display_name: 'Ana E2E', branch_ids: [branch.id],
    services: [{ service_id: service.id }] }, 201);
  await ok('put', `/professionals/${pro.id}/schedule`, { intervals: week.map((d) => ({ branch_id: branch.id, weekday: d,
    opens_at: '08:00', closes_at: '21:00' })) });
  return { api, branch: branch.id, service: service.id, pro: pro.id, serviceName };
}

/** Primer horario libre en los próximos días según el motor del servidor (nunca calculado aquí). */
async function firstSlot(request: APIRequestContext, w: World, t: TenantSession): Promise<string> {
  const from = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const r = await request.get(`${w.api}/availability?branch_id=${w.branch}&service_id=${w.service}&from=${from}&days=7`,
    { headers: t.headers });
  expect(r.ok(), await r.text()).toBeTruthy();
  const slot = (await r.json()).days.flatMap((d: { slots: { start_at: string }[] }) => d.slots)[0];
  expect(slot, 'sin horarios libres').toBeTruthy();
  return slot.start_at;
}

/** Empresa nueva: completa el onboarding por API (primer giro disponible) para entrar directo al panel. */
async function completeOnboarding(request: APIRequestContext, apiUrl: string, t: TenantSession) {
  const types = await request.get(`${apiUrl}/api/v1/business-types`, { headers: t.headers });
  expect(types.ok(), await types.text()).toBeTruthy();
  const body = await types.json();
  const code = (body.items ?? body.business_types ?? body)[0].code as string;
  const r = await request.post(`${apiUrl}/api/v1/onboarding/complete`, { headers: t.headers,
    data: { business_types: [{ code, is_primary: true }], modules: {} } });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function uiLogin(page: Page, t: TenantSession) {
  await page.goto('/login');
  await page.fill('input[type=email]', t.email);
  await page.fill('input[type=password]', t.password);
  await page.click('button[type=submit]');
  // Con una sola empresa /tenants redirige solo al panel; con varias hay que elegir «Entrar».
  const enter = page.getByRole('button', { name: /Entrar/ }).first();
  await Promise.race([page.waitForURL(/\/dashboard/), enter.waitFor()]);
  if (!page.url().includes('/dashboard')) {
    await enter.click();
    await page.waitForURL(/\/dashboard/);
  }
}

test('E2E-AGENDA-01 cita desde el panel: idempotencia, sin doble reserva y aislamiento entre empresas',
  async ({ request, tenantA, tenantB, apiUrl }) => {
    grantAgenda(tenantA);
    grantAgenda(tenantB);
    const w = await agendaWorld(request, apiUrl, tenantA);
    const startAt = await firstSlot(request, w, tenantA);
    const data = { branch_id: w.branch, service_id: w.service, professional_id: w.pro, start_at: startAt,
      client: { first_name: 'Lucía', last_name: 'E2E', phone: '669 000 1122' } };
    const key = randomUUID();
    const first = await request.post(`${w.api}/appointments`, { headers: { ...tenantA.headers, 'Idempotency-Key': key }, data });
    expect(first.status(), await first.text()).toBe(201);
    const appt = await first.json();
    // Repetir la misma petición (doble clic, reintento de red) no crea otra cita.
    const again = await request.post(`${w.api}/appointments`, { headers: { ...tenantA.headers, 'Idempotency-Key': key }, data });
    expect([200, 201]).toContain(again.status());
    expect((await again.json()).id).toBe(appt.id);
    // Otra petición al mismo horario: el servidor lo rechaza.
    const clash = await request.post(`${w.api}/appointments`, { headers: { ...tenantA.headers, 'Idempotency-Key': randomUUID() }, data });
    expect(clash.status()).toBe(409);
    expect((await clash.json()).error).toBe('slot_unavailable');

    // La empresa B (también con Agenda) no ve ni modifica la cita de A.
    const foreign = await request.get(`${w.api}/appointments/${appt.id}`, { headers: tenantB.headers });
    expect(foreign.status()).toBe(404);
    const foreignCancel = await request.post(`${w.api}/appointments/${appt.id}/cancel`, { headers: tenantB.headers, data: {} });
    expect(foreignCancel.status()).toBeGreaterThanOrEqual(400);
    const listB = await request.get(`${w.api}/appointments`, { headers: tenantB.headers });
    expect((await listB.json()).items).toEqual([]);

    // Cancelar libera el horario.
    const cancel = await request.post(`${w.api}/appointments/${appt.id}/cancel`, { headers: tenantA.headers,
      data: { reason: 'Prueba E2E' } });
    expect(cancel.ok(), await cancel.text()).toBeTruthy();
    const rebook = await request.post(`${w.api}/appointments`, { headers: { ...tenantA.headers, 'Idempotency-Key': randomUUID() }, data });
    expect(rebook.status(), await rebook.text()).toBe(201);
  });

test('E2E-AGENDA-02 reserva en la página pública, la cita aparece en el panel y el cliente la cancela',
  async ({ page, request, tenantA, apiUrl }) => {
    grantAgenda(tenantA);
    await completeOnboarding(request, apiUrl, tenantA);
    const w = await agendaWorld(request, apiUrl, tenantA);
    const slug = `e2e-${randomUUID().replaceAll('-', '').slice(0, 10)}`;
    const pub = await request.put(`${w.api}/booking-page`, { headers: tenantA.headers,
      data: { slug, enabled: true, privacy_url: 'https://negocio.example/privacidad' } });
    expect(pub.ok(), await pub.text()).toBeTruthy();

    // Visitante sin sesión.
    await page.goto(`/reservar/${slug}`);
    await page.getByRole('button', { name: new RegExp(w.serviceName) }).click();
    const slot = page.locator('[role=tabpanel] button').first();
    for (const tab of await page.getByRole('tab').all()) {
      if (await slot.isVisible()) break;
      await tab.click();
    }
    await slot.click();
    await page.fill('#pb-first', 'Mariana');
    await page.fill('#pb-last', 'E2E');
    await page.fill('#pb-phone', '669 222 3344');
    await page.fill('#pb-email', 'mariana.e2e@example.test');
    await expect(page.locator('#pb-terms')).not.toBeChecked();  // nunca premarcada
    await page.check('#pb-terms');
    await page.waitForTimeout(3_200);  // tiempo mínimo de llenado (anti-bot, AGENDA_PUBLIC_MIN_FILL_SECONDS=3)
    await page.getByRole('button', { name: 'Reservar' }).click();
    await expect(page.getByRole('heading', { name: '¡Recibimos tu reserva!' })).toBeVisible();
    const manageUrl = await page.locator('a[href*="/reservar/cita#"]').getAttribute('href');
    expect(manageUrl).toBeTruthy();
    expect(manageUrl!).not.toContain('?');  // el token va en el #fragmento, no en la consulta

    // El negocio la ve en el panel (rango por defecto: hoy y 6 días).
    const staff = await page.context().browser()!.newContext();
    const panel = await staff.newPage();
    await uiLogin(panel, tenantA);
    await panel.goto('/agenda/appointments');
    await expect(panel.getByText(/Mariana E2E/)).toBeVisible();
    await staff.close();

    // El cliente cancela con su enlace privado.
    await page.goto(manageUrl!);
    await expect(page.getByRole('heading', { name: 'Hola, Mariana' })).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Cancelar mi cita' }).click();
    await expect(page.getByText('Cancelada', { exact: false }).first()).toBeVisible();
  });
