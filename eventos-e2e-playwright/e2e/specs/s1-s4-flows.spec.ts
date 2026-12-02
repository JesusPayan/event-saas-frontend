import { test, expect, type TenantSession } from '../fixtures/tenant';
import type { APIRequestContext, Page } from '@playwright/test';

/**
 * E2E-04: flujos de S1–S4 (kits, listas de preparación, cotización con kit, enlace para el cliente
 * y pipeline de ventas) contra el servidor aislado de pruebas.
 */

async function setupInventory(request: APIRequestContext, apiUrl: string, t: TenantSession) {
  const api = `${apiUrl}/api/v1`;
  const mod = await request.patch(`${api}/tenants/current/modules`, { headers: t.headers, data: { modules: { INVENTORY: true } } });
  expect(mod.ok(), await mod.text()).toBeTruthy();
  const item = async (sku: string, total: number) => {
    const r = await request.post(`${api}/inventory/items`, { headers: t.headers, data: { sku, name: sku, quantity_total: total } });
    expect(r.status(), await r.text()).toBe(201);
    return (await r.json()).id as number;
  };
  const mesa = await item('E2E-MESA', 5);
  const silla = await item('E2E-SILLA', 50);
  const kit = await request.post(`${api}/inventory/bundles`, { headers: t.headers, data: {
    code: 'E2E-KIT', name: 'Mesa con 10 sillas', rental_price: '450.00',
    components: [{ inventory_item_id: mesa, quantity: 1 }, { inventory_item_id: silla, quantity: 10 }] } });
  expect(kit.status(), await kit.text()).toBe(201);
  const client = await request.post(`${api}/clients`, { headers: t.headers, data: { first_name: 'Ana', last_name: 'López' } });
  expect(client.status()).toBe(201);
  const clientId = (await client.json()).id as number;
  const event = await request.post(`${api}/events`, { headers: t.headers, data: {
    client_id: clientId, name: 'Boda E2E', event_type: 'wedding',
    starts_at: '2027-06-12T22:00:00Z', ends_at: '2027-06-13T04:00:00Z' } });
  expect(event.status(), await event.text()).toBe(201);
  return { api, mesa, silla, kitId: (await kit.json()).id as number, clientId, eventId: (await event.json()).id as number };
}

async function sentQuoteWithKit(request: APIRequestContext, s: Awaited<ReturnType<typeof setupInventory>>, t: TenantSession, kits: number) {
  const q = await request.post(`${s.api}/quotes`, { headers: t.headers, data: {
    client_id: s.clientId, event_id: s.eventId, items: [{ bundle_id: s.kitId, quantity: kits }] } });
  expect(q.status(), await q.text()).toBe(201);
  const id = (await q.json()).id as number;
  expect((await request.patch(`${s.api}/quotes/${id}/status`, { headers: t.headers, data: { status: 'sent' } })).ok()).toBeTruthy();
  return id;
}

async function shareToken(request: APIRequestContext, api: string, t: TenantSession, quoteId: number) {
  const r = await request.post(`${api}/quotes/${quoteId}/share-link`, { headers: t.headers });
  expect(r.status(), await r.text()).toBe(201);
  const url: string = (await r.json()).url;
  expect(url).toContain('/cotizacion#token=');
  return url.split('#token=')[1];
}

/** Empresa nueva: completa el onboarding por API (primer giro disponible) para entrar directo al panel. */
async function completeOnboarding(request: APIRequestContext, apiUrl: string, t: TenantSession) {
  const types = await request.get(`${apiUrl}/api/v1/business-types`, { headers: t.headers });
  expect(types.ok(), await types.text()).toBeTruthy();
  const body = await types.json();
  const code = (body.items ?? body.business_types ?? body)[0].code as string;
  const r = await request.post(`${apiUrl}/api/v1/onboarding/complete`, { headers: t.headers,
    data: { business_types: [{ code, is_primary: true }], modules: { INVENTORY: true } } });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function uiLogin(page: Page, t: TenantSession) {
  await page.goto('/login');
  await page.fill('input[type=email]', t.email);
  await page.fill('input[type=password]', t.password);
  await page.click('button[type=submit]');
  await page.waitForURL(/\/dashboard/);
}

test('E2E-04-01 kit reservado, lista de preparación y cotización con kit aceptada por enlace', async ({ request, tenantA, apiUrl }) => {
  const s = await setupInventory(request, apiUrl, tenantA);
  const reserve = await request.post(`${s.api}/events/${s.eventId}/bundle-reservations`, { headers: tenantA.headers,
    data: { bundle_id: s.kitId, quantity: 2 } });
  expect(reserve.status(), await reserve.text()).toBe(201);

  const pick = await request.get(`${s.api}/events/${s.eventId}/pick-list`, { headers: tenantA.headers });
  expect(pick.ok()).toBeTruthy();
  const bySku = Object.fromEntries((await pick.json()).items.map((i: { sku: string; quantity: number }) => [i.sku, i.quantity]));
  expect(bySku).toEqual({ 'E2E-MESA': 2, 'E2E-SILLA': 20 });
  const pdf = await request.get(`${s.api}/events/${s.eventId}/pick-list.pdf?kind=loading`, { headers: tenantA.headers });
  expect(pdf.headers()['content-type']).toContain('application/pdf');

  // Cotización con 3 kits más: al aceptar por enlace se reservan (2 + 3 = 5 mesas).
  const quoteId = await sentQuoteWithKit(request, s, tenantA, 3);
  const token = await shareToken(request, s.api, tenantA, quoteId);
  const view = await request.post(`${s.api}/public/quotes/view`, { data: { token } });
  expect(view.ok()).toBeTruthy();
  const { fingerprint, total } = await view.json();
  expect(total).toBe('1350.00');
  const accept = await request.post(`${s.api}/public/quotes/accept`, { data: { token, full_name: 'Ana López', accept_terms: true, fingerprint } });
  expect(accept.status(), await accept.text()).toBe(200);
  const kits = await (await request.get(`${s.api}/events/${s.eventId}/bundle-reservations`, { headers: tenantA.headers })).json();
  expect(kits.items[0].quantity).toBe(5);

  // Sin existencias para otro kit: otra cotización no se puede aceptar.
  const other = await sentQuoteWithKit(request, s, tenantA, 1);
  const otherToken = await shareToken(request, s.api, tenantA, other);
  const fp = (await (await request.post(`${s.api}/public/quotes/view`, { data: { token: otherToken } })).json()).fingerprint;
  const denied = await request.post(`${s.api}/public/quotes/accept`, { data: { token: otherToken, full_name: 'Ana López', accept_terms: true, fingerprint: fp } });
  expect(denied.status()).toBe(409);
  expect((await denied.json()).error).toBe('inventory_unavailable');

});

test('E2E-04-02 el cliente acepta la cotización desde la página pública', async ({ page, request, tenantA, apiUrl }) => {
  const s = await setupInventory(request, apiUrl, tenantA);
  const quoteId = await sentQuoteWithKit(request, s, tenantA, 1);
  const token = await shareToken(request, s.api, tenantA, quoteId);
  await page.goto(`/cotizacion#token=${token}`);
  await expect(page.getByRole('heading', { name: /Cotización/ })).toBeVisible();
  await expect(page).toHaveURL(/\/cotizacion$/);   // el token sale de la barra de direcciones
  await page.getByRole('button', { name: 'Aceptar cotización' }).click();
  await page.fill('#pq-name', 'Ana López');
  await page.check('input[name=accept_terms]');
  await page.getByRole('button', { name: 'Confirmar aceptación' }).click();
  await expect(page.getByText('Aceptaste la cotización')).toBeVisible();
  await expect(page.getByText('Cargando cotización')).toHaveCount(0);
  const quote = await (await request.get(`${s.api}/quotes/${quoteId}`, { headers: tenantA.headers })).json();
  expect(quote.status).toBe('accepted');
});

test('E2E-04-03 pipeline de ventas: mover a Ganado y aislamiento', async ({ page, request, tenantA, tenantB, apiUrl }) => {
  const api = `${apiUrl}/api/v1`;
  const opp = await request.post(`${api}/sales/opportunities`, { headers: tenantA.headers,
    data: { full_name: 'Carlos Ruiz', title: 'XV años Ruiz E2E', estimated_value: '42000', stage: 'negotiation' } });
  expect(opp.status(), await opp.text()).toBe(201);
  const oppId = (await opp.json()).id;
  expect((await request.patch(`${api}/sales/opportunities/${oppId}`, { headers: tenantB.headers, data: { probability: 50 } })).status()).toBe(404);

  await completeOnboarding(request, apiUrl, tenantA);
  await uiLogin(page, tenantA);
  await page.getByRole('link', { name: 'Pipeline de ventas' }).click();
  await expect(page).toHaveURL(/\/sales\/pipeline/);
  const card = page.locator('li', { hasText: 'XV años Ruiz E2E' });
  await expect(card).toBeVisible();
  await card.locator('select').selectOption('won');
  await expect(page.getByText('Oportunidad movida')).toBeVisible();
  const board = await (await request.get(`${api}/sales/pipeline`, { headers: tenantA.headers })).json();
  expect(board.totals.won_count).toBe(1);
  expect(board.totals.won_value).toBe('42000.00');
});
