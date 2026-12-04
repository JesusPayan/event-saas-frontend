// AGENDA-LANDING-01: la landing presenta EasiAcc Agenda sin venderla ni inventar precios o fechas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const html = read('src/app/pages/landing/landing.component.html');
const ts = read('src/app/pages/landing/landing.component.ts');
const section = html.slice(html.indexOf('id="agenda"'), html.indexOf('<!-- Planes -->'));

test('landing has an Agenda section linked from the menu and the hero', () => {
  assert.ok(section.length > 0);
  assert.equal((html.match(/href="#agenda"/g) || []).length, 3, 'menú, menú móvil y hero');
  assert.match(section, /EasiAcc Agenda/);
});

test('Agenda is presented as in development: no price, no date, no sign-up', () => {
  assert.match(section, /Próximamente · En desarrollo/);
  assert.match(section, /Aún no se puede contratar ni tiene precio publicado/);
  assert.doesNotMatch(section, /\$\s?\d|MXN|currency/, 'sin precios');
  assert.doesNotMatch(section, /routerLink="\/register"/, 'sin registro propio de Agenda');
  assert.doesNotMatch(section, /\b20\d\d\b|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre/i, 'sin fecha');
  assert.match(ts, /no tiene precio ni fecha de lanzamiento/);
});

test('planned features are separated from those already in preview', () => {
  for (const t of ['Reservaciones en línea', 'Avisos a tus clientes', 'Cobro de anticipos']) {
    assert.match(ts, new RegExp(`title: '${t}'[^}]*ready: false`), t);
  }
  for (const t of ['Citas sin empalmes', 'Apartados y estados', 'Calendario visual']) {
    assert.match(ts, new RegExp(`title: '${t}'[^}]*ready: true`), t);
  }
  assert.match(html, /Planes de EasiAcc Events/);
});

test('landing header shows the platform brand with its tagline, not the Events product line', () => {
  const header = html.slice(0, html.indexOf('</header>'));
  assert.match(header, /<app-brand-logo \[size\]="36" \[tagline\]="brand\.secondaryTagline" \/>/);
  assert.doesNotMatch(header, /showProduct/);
});
