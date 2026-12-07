# CLAUDE.md — EasiAcc Events (frontend)

Contexto del proyecto para asistentes de código. El contexto general del producto, las reglas
del dueño y los pendientes de producción están en el `CLAUDE.md` del backend
(`JesusPayan/events-saas-backend`); aquí solo lo específico del frontend. Las reglas aplican igual.

## Producto
**EasiAcc Events** (siempre «EasiAcc», nunca «EasyAcc»): SaaS multi-tenant para empresas de eventos.
Este repositorio es la aplicación web Angular que consume la API Flask `/api/v1`.
Versión actual: **v1.8.0** (EasiAcc Suite y EasiAcc Agenda, visible solo con `suite.agenda`; app instalable; antes,
v1.7.0 = S1–S5 del roadmap competitivo: WEB-01, métricas SaaS, kits, tiempos y apartados, listas de preparación,
pipeline de ventas, rol «Finanzas», edición de cotizaciones con versiones y plantillas, cotización interactiva por
enlace, cobros con Mercado Pago, calendario y recordatorios de pago, plantillas de contrato); `master` = último release
etiquetado.

## Stack
- Angular 20, componentes **standalone**, **signals**, control de flujo `@if/@for/@switch`.
- Tailwind CSS con clases utilitarias propias (`card`, `btn-primary`, `btn-secondary`, `form-control`,
  `form-label`, `alert-error`, `alert-success`, `page-title`, `page-subtitle`).
- Pruebas: `node --test tests/*.test.mjs` (pruebas estáticas de rutas/plantillas/servicios) y
  Playwright en `eventos-e2e-playwright/` (E2E-04 cubre los flujos de S1–S4; `agenda-flows.spec.ts` los de Agenda con
  `flask e2e grant-agenda` del backend; ver su README).
- Un solo `QuotesService` (`services/quotes.ts`); no crear servicios HTTP duplicados por dominio.
- Marca centralizada en `src/app/core/brand.ts` y `shared/components/brand-logo`; manual en `docs/BRAND_GUIDELINES.md`.

## Estructura
```
src/app/
  app.routes.ts          rutas con guardas (authGuard, tenantGuard, permissionGuard, moduleGuard, onboardingGuard, platformGuard)
  core/brand.ts          nombre, colores y textos de marca
  core/capabilities/     modelos y ModulesApiService de MOD-01 (giros, módulos, onboarding, plataforma)
  services/              un servicio HTTP por dominio + auth.service / auth.guard / auth.interceptor
  layout/sidebar/        admin-layout (banner de solo lectura) y sidebar (menú según permisos y módulos)
  pages/                 una carpeta por dominio (clients, events, quotes, contracts, inventory, logistics,
                         catalog, billing, members, platform, onboarding, settings, finance, legal…)
  shared/components/     page-header, data-table, pagination, empty-state, stat-card, brand-logo
tests/*.test.mjs         pruebas con node:test
docs/legal/              borradores de aviso de privacidad y términos (pendientes de revisión legal)
```

## Conceptos clave
- `AuthService` (signals): usuario, empresa activa (`tenant`), permisos (`hasPermission`), permisos de
  plataforma y **capacidades** (`capabilities`, `hasModule`, `moduleStatus`) cargadas tras elegir empresa.
- El interceptor agrega el token y `X-Tenant-ID`. El servidor decide el acceso; el frontend solo
  oculta o muestra. Nunca dependas de ocultar un botón como medida de seguridad.
- **MOD-01**: `moduleGuard(code)` solo bloquea módulos no disponibles; un módulo inactivo o fuera del
  plan se puede consultar en solo lectura (banner en el layout). Errores del servidor se traducen con
  `MODULE_ERRORS`. Nuevas pantallas de un módulo opcional: agregar `moduleGuard`, condición en el
  sidebar (`hasModule`) y, si es widget del panel, registrarlo en `DASHBOARD_WIDGETS`.
- **FIN-01**: `pages/finance/finance-page.component` sirve a `/finance` (empresa) y `/platform/finance` (plataforma)
  según `data.scope`; `FinanceService` nunca envía `tenant_id` en el alcance de empresa. Organizaciones
  (`/platform/organizations`) administra desactivar, archivar y restaurar con motivo.
- **WEB-01**: `pages/website/*` («Mi página web»), `services/website.service.ts`; la página pública la genera el
  backend (proxy `/e/`, `/web-media/`, `/web-assets/`; nunca usar la clave `/e` sin barra: captura `/events`).
- **PAY-01**: cobros en línea en `ContractPaymentsService` (no crear otro servicio), `/settings/payments` y la página
  pública `/pago/resultado`; el menú depende de `capabilities().features.online_payments` (bandera de plataforma).
- **CTR-01**: plantillas de contrato en `ContractsService`; `/contracts/templates` y `app-contract-terms` (página de firmas).
- **EasiAcc Suite (AGENDA-CORE-01)**: `SuiteService`, `appGuard(code)` (el servidor decide), `/suite` y selector de
  apps en el encabezado; rutas de Agenda bajo `/agenda` con `appGuard('agenda')` + `permissionGuard('agenda.*')`; el
  sidebar cambia de menú con `appForUrl` (`core/suite.ts`). Plan en `docs/agenda/` del backend.
  Sucursales, horarios y recursos (AGENDA-CORE-02): `AgendaBranchesService`, `pages/agenda/branches` y
  `pages/agenda/resources`; las horas se capturan en hora local de la sucursal (formato 24 h al servidor).
  Servicios y profesionales (AGENDA-CATALOG-01): `AgendaCatalogService`, `pages/agenda/services` y
  `pages/agenda/professionals`; anticipos y disponibilidad los calcula el servidor (nunca en el frontend).
  Disponibilidad (AGENDA-BOOKING-01): `AgendaAvailabilityService`, `pages/agenda/availability` y
  `pages/agenda/booking-settings`; el frontend solo muestra los horarios que devuelve el motor del servidor.
  Citas (AGENDA-BOOKING-02): `AgendaAppointmentsService`, `pages/agenda/appointments`; se agenda desde un horario de
  Disponibilidad con `Idempotency-Key`; las acciones del detalle salen de `allowed_transitions`/`can_reschedule`.
  Calendario (AGENDA-CALENDAR-01): `AgendaCalendarService` (con `zonedParts`/`zonedToUtcIso` para la zona de la
  sucursal) y `pages/agenda/calendar`; arrastrar llama a `reschedule` y el servidor revalida; bloqueos y walk-ins
  también los valida el servidor.
  Series, clientes e iCalendar (AGENDA-CALENDAR-02): en `AgendaAppointmentsService` (no crear otro servicio);
  `pages/agenda/appointments/agenda-series.component` y `pages/agenda/clients`; los `.ics` se piden como `blob` con la
  sesión y se guardan con `saveBlob` (no hay enlace público).
  Página pública de reservas (AGENDA-PUBLIC-01): `AgendaPublicService`, `pages/agenda/booking-page` (panel) y
  `pages/public-booking` (rutas públicas `/reservar/cita` —antes que `/reservar/:slug`— sin guardas). El token de la
  cita va en el `#fragmento` y en el cuerpo de las peticiones, nunca en la URL de la API; Turnstile se carga solo si el
  servidor entrega `turnstile_site_key`.
  Políticas y privacidad (AGENDA-PUBLIC-02): el aviso de privacidad es del negocio (EasiAcc no lo redacta); el portal
  exige la casilla `accept_terms` (nunca premarcada) y «Mi cita» muestra la política aceptada y `reschedules_left`; los
  límites (aviso previo, cambios de horario) los aplica el servidor.
  Cobros (AGENDA-PAYMENTS-01): en `AgendaAppointmentsService` (no crear otro servicio);
  `pages/agenda/appointments/agenda-appointment-payments.component` (tarjeta «Cobros»), `pages/agenda/payments` (corte de
  caja) y `pages/public-booking/public-deposit.component`; saldo, anticipo y totales los calcula el servidor. El enlace
  de pago abre en otra pestaña (`noopener`) para no perder el enlace privado; la cita solo se confirma cuando el servidor
  verifica el pago con Mercado Pago. El slug `pago` está reservado (`/reservar/pago`).
  Avisos (AGENDA-NOTIF-01): en `AgendaAppointmentsService` y `AgendaPublicService` (no crear otro servicio);
  `pages/agenda/notifications` («Avisos a clientes») y `agenda-appointment-notifications.component` (tarjeta en la cita).
  Los envía el servidor; el frontend nunca muestra el cuerpo del aviso. La casilla de WhatsApp del portal nunca va
  premarcada y solo aparece si `notifications.whatsapp` es verdadero.
  Tablero (AGENDA-DASH-01): `AgendaDashboardService` y `pages/agenda/dashboard` (dentro del inicio de Agenda con
  `agenda.reports.read`); indicadores, ocupación y montos vienen del servidor (nunca sumar en el frontend). Exportar en
  CSV o Excel (AGENDA-EXPORT-01) con `exportAppointments/exportPayments(f, format)`; el archivo lo arma el servidor.
  Reportes avanzados (AGENDA-REPORTS-01) en el mismo `AgendaDashboardService` (no crear otro servicio) y
  `pages/agenda/reports`; tasas, minutos, retención y montos vienen del servidor.
  Lista de espera (AGENDA-WAITLIST-01): en `AgendaAppointmentsService` (no crear otro servicio); `pages/agenda/waitlist`
  y `agenda-appointment-waitlist.component` (tarjeta en la cita); los horarios que encajan los da el servidor.
  Comisiones (AGENDA-COMMISSIONS-01): `AgendaCommissionsService` y `pages/agenda/commissions`; reglas, montos y totales
  los calcula el servidor (nunca en el frontend).
- **Planes y facturación (AGENDA-BILLING-01)**: en `BillingService` (no crear otro servicio); `/platform/plans`,
  `/platform/invoices` y `/billing/fiscal` (`billing.manage`). Nunca precargar importes ni catálogos del SAT en el
  frontend: los da el servidor. Las facturas de prueba (`test_mode`) se marcan sin validez fiscal.
- **PWA (AGENDA-PWA-01)**: `public/sw.js` solo guarda `/offline.html` y su ícono; nunca agregues caché de la API ni del
  código de la app (una versión nueva quedaría atrapada). Se registra en `core/pwa.ts` solo en producción. Ver `docs/PWA.md`.
- Las plantillas de Angular no aceptan funciones flecha en bindings: usa métodos del componente.
- Textos de interfaz en español de México.

## Desarrollo
```bash
npm ci
npm start              # ng serve con proxy /api → http://127.0.0.1:5000 (backend local)
npm test               # 160 pruebas (con AGENDA-REPORTS-01)
npm run build          # build de producción (solo existe una advertencia CSS conocida de 2 reglas)
```
- Demo pública (`demo.easiacc.com` vía Cloudflare Tunnel): `ng serve --allowed-hosts` y regla de
  caché «bypass» en Cloudflare para evitar `main.js` desactualizado.
- `eventos-e2e-playwright/e2e/specs/crm-api-backend` está registrado como submódulo sin `.gitmodules`;
  no lo modifiques ni lo borres sin acordarlo.
- No versionar `.angular/cache/`, `dist/`, `node_modules/`, `test-results/`, `playwright-report/`.

## Flujo de trabajo y Git
- Ramas `feature/<ID>-<descripcion>` desde `development` → PR a `development` → release a `master` → tag (los crea el dueño).
- Autor: `Jesus Payan <JesusPayan@users.noreply.github.com>`; mensajes en español (`feat(ID): …`).
- Actualizar `CHANGELOG.md` en cada cambio funcional.
- **No hacer commit, push, PR ni merge sin autorización explícita del dueño.** No force push,
  `git reset --hard` ni `git clean -fd` sin aprobación. No subir secretos ni `.env`.
- No inventar funcionalidades, precios, testimonios ni estadísticas; no afirmar pruebas no ejecutadas.
