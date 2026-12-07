# AGENDA-PWA-01 — App instalable (PWA)

Elemento P1 del backlog de Agenda. Solo frontend; no cambia la API.

## Qué hace
- El panel (Events y Agenda) se puede **instalar** en el celular o la computadora desde el navegador («Agregar a la
  pantalla de inicio» / «Instalar app»): `public/site.webmanifest` con `id`, `scope`, `display: standalone` e íconos
  de 192 y 512 px; metaetiquetas para iOS en `src/index.html`.
- Si se pierde la red al abrir una página, se muestra `public/offline.html` («Sin conexión» con «Reintentar»).

## Qué NO hace (a propósito)
- **No funciona sin conexión**: no guarda la API, datos de clientes ni el código de la app. Agendar, cobrar o ver
  citas siempre requiere red, y el servidor sigue decidiendo todo.
- No hay notificaciones push ni sincronización en segundo plano.
- Por eso una versión nueva nunca queda atrapada en caché (el problema conocido de `main.js` desactualizado).

## Piezas
- `public/sw.js`: guarda solo `/offline.html` y su ícono (`easiacc-offline-v1`). Para páginas usa red primero y, si
  falla, la página «Sin conexión»; ignora `/api/`, `/e/`, `/web-media/` y `/web-assets/`, y todo lo que no sea `GET`.
- `src/app/core/pwa.ts`: lo registra solo en build de producción (`!isDevMode()`) y en HTTPS o localhost. Con
  `ng serve` (como la demo actual) no se registra.
- `deploy/nginx.conf.template`: `sw.js` y `site.webmanifest` con `Cache-Control: no-cache` (si no, la regla de `.js`
  los guardaría un año). Cloudflare: si se usa delante, no guardar en caché `/sw.js` (regla «bypass» como `main.js`).

## Retirarlo
Publicar un `sw.js` que solo llame a `self.registration.unregister()` y quitar `registerServiceWorker` de `main.ts`.

## Pruebas
- `tests/pwa.test.mjs` (4): qué guarda el service worker, registro solo en producción y origen seguro, encabezados de
  nginx y manifest instalable.
- Con el build de producción servido en localhost y Chromium: el service worker se registra y controla la página,
  la caché contiene solo `/offline.html` y el ícono, la API pasa por la red, sin red se ve «Sin conexión» (con ícono) y
  «Reintentar» vuelve a la app.
- No se pudo validar `nginx -t` en este entorno (sin Docker); las reglas siguen el formato de las existentes.
