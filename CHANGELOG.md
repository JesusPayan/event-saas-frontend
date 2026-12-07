# Changelog — EasiAcc Events (frontend)

La versión técnica **1.1.0** corresponde al lanzamiento comercial **EasiAcc Events 1.0**.
Detalle conjunto con el backend, estado y riesgos: repositorio backend, `CHANGELOG.md` y `docs/PROJECT_STATUS.md`.

## [Sin publicar]

### Agregado
- **AGENDA-REPORTS-01** — Página «Reportes» (`/agenda/reports`, menú con `agenda.reports.read`): pestañas Asistencia,
  Clientes (retención y clientes que dejaron de venir, con enlace al perfil), Demanda (mapa de calor de citas u
  ocupación) e Ingresos, con los filtros del tablero y exportación CSV/Excel (`agenda.reports.export`). Todo lo calcula
  el servidor (requiere el backend con AGENDA-REPORTS-01). `npm test`: 160.
- **AGENDA-EXPORT-01** — Tablero de Agenda: botones «Citas (Excel)» y «Cobros (Excel)» junto a los CSV, con el mismo
  periodo, filtros y permiso (`agenda.reports.export`). El archivo lo arma el servidor (requiere el backend con
  AGENDA-EXPORT-01). `npm test`: 157.

## [1.8.0] — 2026-12-07

**EasiAcc Suite y EasiAcc Agenda** (Sprints 1–14 y P1: lista de espera, comisiones, app instalable). Requiere el
backend v1.8.0. Agenda solo aparece cuando la plataforma enciende `suite.agenda` y la empresa tiene una suscripción de
Agenda; Events no cambia para quien no la tenga. La PWA solo agrega la página «Sin conexión» (ver `docs/PWA.md`).

### Agregado
- **EasiAcc Suite y base de EasiAcc Agenda** (AGENDA-CORE-01, Sprint 1; requiere el backend con AGENDA-CORE-01):
  selector de aplicaciones en el encabezado (`app-app-switcher`) y página «Mis aplicaciones» (`/suite`, también en el
  menú de usuario) con las apps con acceso, las que no tiene contratadas y las «próximamente» (no contratables).
  `SuiteService` (`services/suite.service.ts`) y guarda `appGuard(code)`: el servidor decide el acceso y, si lo niega,
  se regresa a `/suite` con el motivo. EasiAcc Agenda solo aparece cuando la plataforma enciende `suite.agenda` y la
  empresa tiene una suscripción de Agenda; incluye una página de inicio en vista previa (sin funciones operativas
  todavía) y «Terminología» (`/agenda/settings/terminology`) para renombrar profesional, servicio, cita, cliente,
  sucursal y recurso, con sugerencias por giro. El menú lateral cambia según la app actual (`core/suite.ts`).
- `tests/suite.test.mjs` (7 pruebas).
- **Sucursales, horarios y recursos de EasiAcc Agenda** (AGENDA-CORE-02, Sprint 2; requiere el backend con
  AGENDA-CORE-02): «Sucursales» (`/agenda/branches`, alta en `/agenda/branches/new`) y detalle con datos generales, zona
  horaria, horario semanal con descansos («Copiar lunes a martes–viernes»), días especiales (cerrado u horario
  especial) y «Próximos 14 días» calculado por el servidor; «Recursos» (`/agenda/resources`) por sucursal con tipo y
  capacidad, filtro y desactivar/reactivar. Los títulos usan la terminología de la empresa. Servicio
  `AgendaBranchesService` (`services/agenda-branches.service.ts`) con todos los errores del servidor en español.
- `tests/agenda-branches.test.mjs` (6 pruebas).
- **Servicios y profesionales de EasiAcc Agenda** (AGENDA-CATALOG-01, Sprint 3; requiere el backend con
  AGENDA-CATALOG-01): «Servicios» (`/agenda/services`) con filtro por categoría y administración de categorías; detalle
  con duración, preparación y limpieza, precio y moneda, anticipo (el importe lo calcula el servidor), variantes,
  sucursales y recursos requeridos. «Profesionales» (`/agenda/professionals`) con filtro por sucursal; detalle con
  cuenta de EasiAcc opcional, color, servicios con precio y duración especiales, sucursales, horario semanal por
  sucursal, ausencias y disponibilidad de los próximos 14 días calculada por el servidor. Enlaces en el menú de Agenda
  y en su inicio. `AgendaCatalogService` (`services/agenda-catalog.service.ts`) con los errores en español.
- `tests/agenda-catalog.test.mjs` (6 pruebas).
- **Disponibilidad y reglas de reserva de EasiAcc Agenda** (AGENDA-BOOKING-01, Sprint 4; requiere el backend con
  AGENDA-BOOKING-01): «Disponibilidad» (`/agenda/availability`) consulta los horarios libres por sucursal, servicio,
  variante y profesional (o cualquiera) de 1 a 14 días; muestra quién atiende cada horario con precio y anticipo
  calculados por el servidor y, si un día no tiene horarios, el motivo. Opción para consultar sin las reglas de
  reserva. «Reglas de reserva» (`/agenda/settings/booking`): intervalo, anticipación mínima y días máximos.
  `AgendaAvailabilityService` (`services/agenda-availability.service.ts`). Solo consulta: aún no se agendan citas.
- `tests/agenda-availability.test.mjs` (5 pruebas).
- **Citas de EasiAcc Agenda** (AGENDA-BOOKING-02, Sprint 5; requiere el backend con AGENDA-BOOKING-02): «Agendar»
  junto a cada profesional en «Disponibilidad» abre el formulario de reserva (`/agenda/appointments/new`) con el resumen
  calculado por el servidor, cliente existente (búsqueda, permiso `agenda.customers.read`) o nuevo, estado inicial
  (confirmada, por confirmar o apartada con minutos de apartado) y notas; envía `Idempotency-Key`. «Citas»
  (`/agenda/appointments`) lista por rango, sucursal, profesional y estado; el detalle (`/agenda/appointments/:id`)
  muestra precio fijado, recursos, apartado e historial, con las acciones que permite el servidor (confirmar,
  registrar llegada, iniciar, completar, no se presentó), cancelación con motivo y reprogramación eligiendo un horario
  del motor de disponibilidad. `AgendaAppointmentsService` (`services/agenda-appointments.service.ts`).
- `tests/agenda-appointments.test.mjs` (6 pruebas).
- **EasiAcc Agenda en la landing** (AGENDA-LANDING-01): sección «EasiAcc Agenda» (`#agenda`) con enlace en el menú y en
  el encabezado, que separa lo que ya está en vista previa (citas sin empalmes, servicios y profesionales, sucursales y
  recursos, apartados y estados) de lo planeado (calendario, reservaciones en línea, avisos, cobro de anticipos). Se
  presenta como «Próximamente · En desarrollo»: sin precio, sin fecha y sin registro propio (D-09 y D-12 pendientes);
  el botón solo abre un correo a contacto. Pregunta frecuente «¿Qué es EasiAcc Agenda?» y la sección de planes se
  titula «Planes de EasiAcc Events». `tests/landing-agenda.test.mjs` (3 pruebas).
- Encabezado de la landing (AGENDA-LANDING-02): la marca muestra «easiacc» con la frase «Una plataforma. Infinitas
  posibilidades.» en lugar de la línea de producto «EVENTS» (nueva entrada `tagline` de `app-brand-logo`; el resto de
  pantallas no cambia).

- **Calendario de EasiAcc Agenda** (AGENDA-CALENDAR-01, Sprint 6; requiere el backend con AGENDA-CALENDAR-01):
  «Calendario» (`/agenda/calendar`, en el menú y en el inicio de Agenda) con vistas día, semana (todos o un
  profesional) y mes, columnas por profesional o por recurso, horario de la sucursal sombreado y horas en la zona de la
  sucursal. Arrastrar una cita la reprograma con la reprogramación del servidor (alineada al intervalo de la agenda,
  con confirmación; permiso `agenda.reschedule`). «Bloquear horario» (o clic en un espacio vacío) para un profesional
  o recurso y clic en un bloqueo para quitarlo (`agenda.update`); «Walk-in» registra a un cliente sin cita que empieza
  ahora (cliente opcional, `Idempotency-Key`, `agenda.create`). `AgendaCalendarService`
  (`services/agenda-calendar.service.ts`). `tests/agenda-calendar.test.mjs` (6 pruebas).

- **Búsqueda, citas recurrentes, clientes y .ics en EasiAcc Agenda** (AGENDA-CALENDAR-02, Sprint 7; requiere el
  backend con AGENDA-CALENDAR-02): «Citas» busca en el servidor por cliente, teléfono, correo, servicio o notas y filtra
  por servicio; al agendar, «Repetir esta cita» (cada semana, cada 2 semanas o cada mes, de 2 a 26 citas) con «Ver
  fechas» (vista previa del servidor) y «Omitir las fechas que no estén libres»; página de la serie
  (`/agenda/series/:id`) con «Cancelar citas futuras» (`agenda.cancel`). «Clientes» (`/agenda/clients`, menú con
  `agenda.customers.read`) y perfil (`/agenda/clients/:id`) con métricas e historial calculados por el servidor y
  edición de contacto y notas (`agenda.customers.manage`). «Descargar .ics» en el detalle de la cita y «Exportar .ics»
  en el calendario (descarga con la sesión). `tests/agenda-calendar02.test.mjs` (5 pruebas).
- **Página pública de reservas de EasiAcc Agenda** (AGENDA-PUBLIC-01, Sprint 8; requiere el backend con
  AGENDA-PUBLIC-01): «Página de reservas» (`/agenda/settings/booking-page`: dirección, publicar, título y mensaje,
  confirmación automática, mostrar precios, copiar enlace y QR PNG/SVG). Portal público sin sesión (`/reservar/:slug`):
  sucursal → servicio (y opción) → profesional o «cualquiera» → horarios de 7 en 7 días calculados por el servidor →
  datos del cliente, con campo trampa, token de formulario, Cloudflare Turnstile si el servidor da la clave e
  `Idempotency-Key`; confirmación con el enlace privado. «Mi cita» (`/reservar/cita#<token>`): el token va en el
  `#fragmento` y en el cuerpo de las peticiones; ver, cambiar horario y cancelar según `can_reschedule`/`can_cancel`
  del servidor. `AgendaPublicService` (`services/agenda-public.service.ts`). `tests/agenda-public01.test.mjs`
  (6 pruebas).
- **Políticas, aviso de privacidad y ajustes móviles de la página de reservas** (AGENDA-PUBLIC-02, Sprint 9; requiere
  el backend con AGENDA-PUBLIC-02): sección «Políticas y privacidad» en la página de reservas del panel (hasta cuándo
  se puede cancelar o cambiar en línea, cambios de horario en línea por cita 0–5, texto de la política, enlace o texto
  del aviso de privacidad del negocio, con aviso de que publicar exige un aviso). El portal muestra la política y una
  casilla obligatoria (no premarcada) para aceptarla junto con el aviso de privacidad; selector de días deslizable,
  horarios en cuadrícula con botones de 44 px, indicador de pasos, botón fijo en móvil y título de pestaña. «Mi cita»
  muestra la política aceptada (rige aunque el negocio la cambie), los cambios de horario que quedan, el mismo selector
  móvil y `robots: noindex`. El detalle de una cita en línea muestra cuándo se aceptó y «Ver lo que aceptó» (versión
  exacta, `GET /agenda/policy-versions/<id>`). `tests/agenda-public02.test.mjs` (6 pruebas).
- **Cobros de citas y anticipo en línea** (AGENDA-PAYMENTS-01, Sprint 10; requiere el backend con AGENDA-PAYMENTS-01):
  tarjeta «Cobros» en el detalle de la cita (precio, anticipo, cobrado neto y saldo calculados por el servidor;
  registrar cobro en efectivo, tarjeta en terminal, transferencia u otro; anular un registro manual con motivo;
  reembolsos totales o parciales con motivo; «Revisar en Mercado Pago» para el enlace del anticipo). Página «Cobros»
  (`/agenda/payments`, permiso `agenda.reports.read`, también en el menú) con el corte de caja por fecha de pago,
  sucursal y forma de pago, con totales por moneda. En «Página de reservas», sección «Anticipos»: cobrar el anticipo en
  línea con la cuenta de Mercado Pago de la empresa (deshabilitado si el cobro en línea no está disponible) y tiempo
  para pagar (apartado). El portal y «Mi cita» muestran el anticipo (`app-public-deposit`): pagar en Mercado Pago en
  otra pestaña, «Ya pagué: actualizar», pagado o en revisión; la confirmación dice «Tu horario está apartado» mientras
  falta el pago. Regreso de Mercado Pago en `/reservar/pago` (antes de `/reservar/:slug`).
  `tests/agenda-payments01.test.mjs` (6 pruebas).
- **Avisos a clientes** (AGENDA-NOTIF-01, Sprint 11; requiere el backend con AGENDA-NOTIF-01): página «Avisos a
  clientes» (`/agenda/settings/notifications`, también en el menú) para encender el correo, los recordatorios de 24 h y
  2 h, WhatsApp (solo si la plataforma lo ofrece) y un mensaje adicional de hasta 300 caracteres; editar exige
  `agenda.settings.manage`. Tarjeta «Avisos al cliente» en el detalle de la cita con cada aviso, canal, destinatario
  enmascarado y estado (enviado, omitido con motivo, en cola, fallido) y «Reenviar datos de la cita» (`agenda.update`).
  El portal ofrece la casilla de WhatsApp (nunca premarcada) solo si el negocio lo ofrece e informa los avisos por
  correo; «Mi cita» permite activar o dejar de recibir avisos por WhatsApp. `tests/agenda-notif01.test.mjs`
  (6 pruebas).
- **Tablero de EasiAcc Agenda** (AGENDA-DASH-01, Sprint 12; requiere el backend con AGENDA-DASH-01): el inicio de
  Agenda muestra, con `agenda.reports.read`, «Hoy» (citas, próximas, por confirmar y cobros por revisar), indicadores
  contra el periodo anterior (agendadas, atendidas, ocupación, inasistencia, cancelación, en línea, clientes nuevos y
  recurrentes), cobrado neto y valor promedio, gráfica de citas por día (con tooltip y vista de tabla), servicios,
  profesionales y origen; filtros por periodo, sucursal y profesional; exportar citas y cobros a CSV con
  `agenda.reports.export`. Todos los números los calcula el servidor. Accesos rápidos actualizados (ya no anuncia como
  «próximamente» funciones que existen). Finanzas enlaza los cobros de citas a su cita. `AgendaDashboardService` y
  `tests/agenda-dash01.test.mjs` (6 pruebas).
- **App instalable (PWA)** (AGENDA-PWA-01): el panel se puede instalar en el celular o la computadora
  (`site.webmanifest` con `id`, `scope` y `standalone`; metaetiquetas de iOS) y muestra «Sin conexión» si se pierde la
  red (`public/offline.html`). Service worker mínimo (`public/sw.js`, registrado solo en producción y HTTPS/localhost)
  que no guarda la API ni el código de la app; nginx sirve `sw.js` y el manifest sin caché. Ver `docs/PWA.md`.
  `tests/pwa.test.mjs` (4 pruebas).
- **Lista de espera de Agenda** (AGENDA-WAITLIST-01; requiere el backend con AGENDA-WAITLIST-01): página «Lista de
  espera» (`/agenda/waitlist`, `agenda.read`, en el menú de Agenda) para anotar clientes (existentes o nuevos) con
  servicio, sucursal, profesional opcional, fechas, horas y días; filtros por estado, sucursal y cliente; «Ver horarios
  libres» con los horarios que devuelve el servidor y «Agendar cita» con `Idempotency-Key`; marcar contactado y quitar
  con motivo. En el detalle de una cita que liberó su horario, tarjeta «Lista de espera para este horario» para agendar
  a un candidato. Todo en `AgendaAppointmentsService`. El detalle de la cita ahora recarga al navegar de una cita a otra
  (antes mostraba la anterior). `tests/agenda-waitlist.test.mjs` (4 pruebas).
- **Comisiones de profesionales** (AGENDA-COMMISSIONS-01; requiere el backend con AGENDA-COMMISSIONS-01): página
  «Comisiones» (`/agenda/commissions`, `agenda.commissions.manage`, en el menú de Agenda) con pendientes por profesional
  y moneda («Liquidar hasta…» y «generar las que falten del periodo»), reglas (porcentaje o monto fijo por profesional
  y/o servicio; editar, activar y desactivar) y liquidaciones (detalle y anulación con motivo). Montos calculados por el
  servidor. `AgendaCommissionsService` y `tests/agenda-commissions.test.mjs` (3 pruebas).
- **Planes y facturación** (AGENDA-BILLING-01, Sprint 13; requiere el backend con AGENDA-BILLING-01): página de
  plataforma «Planes» (`/platform/plans`, `platform.plans.manage`) para crear planes de Events o Agenda (inactivos y sin
  precio), capturar sus límites y su primer precio y activarlos o desactivarlos, sin importes precargados; «Facturas
  (CFDI)» (`/platform/invoices`, `platform.billing.operate`) con el estado de la configuración (sin valores del
  emisor), filtros y reintento de fallidas; y para la empresa «Datos de facturación» (`/billing/fiscal`,
  `billing.manage`) con RFC, régimen y uso del CFDI de los catálogos del servidor y la lista de sus facturas (las de
  prueba se marcan sin validez fiscal). `tests/agenda-billing01.test.mjs` (5 pruebas).
- **E2E de Agenda** (AGENDA-QA-01, Sprint 14): `eventos-e2e-playwright/e2e/specs/agenda-flows.spec.ts` con la cita
  desde el panel (idempotencia, doble reserva rechazada, aislamiento entre empresas, cancelar libera el horario) y la
  reserva en la página pública con navegador hasta verla en el panel y cancelarla desde el enlace privado. Usa
  `flask e2e grant-agenda` del backend (variables `E2E_AGENDA_GRANT` y `E2E_BACKEND_DIR`; sin ellas se omite).
  Instrucciones en el README de E2E.

### Corregido
- Las tarjetas «Cobros» y «Avisos al cliente» del detalle de la cita se muestran como bloque (sin quedar pegadas).

### Cambiado
- `tests/suite.test.mjs`: el inicio de Agenda ya puede enlazar a servicios y profesionales; sigue prohibido enlazar a
  citas o calendario, que aún no existen.
- AGENDA-BOOKING-02: el inicio de Agenda y «Disponibilidad» ya no dicen que no se pueden agendar citas; las pruebas
  (`suite`, `agenda-catalog`, `agenda-availability`) siguen prohibiendo enlazar al calendario, que llega en S6.
- AGENDA-CALENDAR-01: el inicio de Agenda y el menú enlazan al calendario (las pruebas `suite` y
  `agenda-appointments` ya lo exigen; reservaciones en línea sigue prohibido) y la landing marca «Calendario visual»
  como disponible en la vista previa.

## [1.7.0] — 2026-12-03

Sprint S5 del roadmap competitivo. Requiere el backend v1.7.0. Los cobros en línea (PAY-01) solo se muestran cuando la
plataforma enciende `payments.mercadopago_connect` (apagada hasta la revisión legal).

### Agregado
- **Plantillas de contrato** (CTR-01, S5; requiere el backend con CTR-01): página «Plantillas de contrato»
  (`/contracts/templates`, enlace desde Contratos) para crear, editar, archivar y marcar una predeterminada, con
  botones para insertar variables. Al generar el contrato desde la cotización se puede elegir la plantilla, y en
  «Gestión de firmas» la sección «Términos del contrato» permite aplicar una plantilla (con vista previa) o editar el
  texto mientras el contrato esté en borrador.
- `tests/contract-templates.test.mjs` (4 pruebas).
- **Pagos por cobrar en el panel** (PAY-03): indicador con los plazos de los próximos 14 días y los vencidos, y lista
  con acceso directo a los pagos del contrato (widget `payments_due`, módulo `COMMERCIAL_PAYMENTS`). Los
  recordatorios del servidor aparecen en la campana de notificaciones.
- **Calendario de pagos del contrato** (PAY-02, S5; requiere el backend con PAY-02): en «Gestión de pagos y anticipos»
  se definen los plazos (concepto, fecha, importe, notas), con «Repartir el total en partes iguales» y fechas
  mensuales sugeridas. Cada plazo muestra lo pendiente y su estado (Pagado, Vencido, Por vencer, Próximo) calculado
  por el servidor; «Cobrar en línea» prepara el enlace de Mercado Pago por lo pendiente cuando PAY-01 está activo.
- `tests/payment-schedule.test.mjs` (3 pruebas).
- **Cobros en línea con Mercado Pago** (PAY-01, S5; requiere el backend con PAY-01). Visible solo cuando la plataforma
  enciende la bandera `payments.mercadopago_connect` (apagada hasta la revisión legal):
  - «Administración › Cobros en línea» (`/settings/payments`): conectar o desconectar la cuenta de Mercado Pago de la
    empresa (OAuth; solo con `billing.manage`), estado de la conexión y aviso de que EasiAcc no cobra comisión.
  - En «Gestión de pagos y anticipos» del contrato: crear enlaces de pago, copiarlos, abrirlos, verificar el pago y
    cancelarlos. Los pagos se muestran con el método «Mercado Pago (en línea)» y el estado «Reembolsado».
  - Página pública `/pago/resultado` a la que Mercado Pago regresa al cliente final.
- Borrador de cláusulas legales `docs/legal/PAY-01_CLAUSULAS_BORRADOR.md` (pendiente de revisión).
- `tests/online-payments.test.mjs` (5 pruebas).

## [1.6.2] — 2026-12-03

Mantenimiento; compatible con el backend v1.6.2 (sin cambios de API ni migraciones).

### Seguridad
- `npm audit fix` (sin cambios de versión mayor): corrige el aviso crítico de `cross-spawn` y otros de herramientas de
  desarrollo. Las dependencias que se despliegan siguen sin vulnerabilidades (`npm audit --omit=dev`). Los avisos
  restantes (10 moderados, 1 alto en `tar`) vienen de Angular CLI 20 y requieren subir a la v22.

## [1.6.1] — 2026-12-02

Mantenimiento del frontend; compatible con el backend v1.6.0 (sin cambios de API ni migraciones).

### Cambiado
- **Un solo servicio de cotizaciones** (TECH-01): se eliminó `services/quotes.service.ts`, duplicado de
  `services/quotes.ts`; todas las pantallas usan el mismo `QuotesService` (prueba que evita que vuelva a duplicarse).
- Página pública de cotización: tras aceptar o pedir cambios recarga sin ocultar la cotización.

### Añadido
- Pruebas E2E-04 de Playwright para kits, listas de preparación, cotización aceptada por enlace y pipeline de ventas.

## [1.6.0] — 2026-12-02

Sprint S4 del roadmap competitivo (COMP-00). Requiere el backend v1.6.0.

### Añadido
- **Cotización interactiva por enlace** (CUSTOMER-PORTAL-01): página pública `/cotizacion` (sin sesión, adaptada a
  celular) para ver, descargar, aceptar o pedir cambios; en el detalle de la cotización, «Enlace para el cliente» con
  copiar, WhatsApp, vistas, respuesta y desactivar.
- **Edición de cotizaciones** (SALES-ADV-02): botón «Editar» (borrador o enviada) que reutiliza el formulario con
  cliente y evento bloqueados y motivo del cambio; «Versiones» con la foto de cada versión anterior; «Duplicar»;
  «Guardar como plantilla» y selector «Usar plantilla» en la nueva cotización.

## [1.5.0] — 2026-12-02

Sprints S1–S3 del roadmap competitivo (COMP-00). Requiere el backend v1.5.0.



### Añadido
- **Métricas SaaS** (PLATFORM-ADV-01): pantalla `/platform/metrics` (Plataforma → Métricas SaaS, permiso
  `platform.finance.read`) con MRR, ARR, ARPU, empresas que pagan, churn, conversión de pruebas, LTV, CAC,
  flujo del mes, MRR por plan, cobrado neto de 12 meses y definiciones. Valores sin datos se muestran como «Sin datos».
- **Pipeline de ventas** (SALES-ADV-01): Ventas → Pipeline de ventas, tablero por etapa con valor, probabilidad y
  ponderado por columna, resumen (abiertas, valor, ponderado, tasa de cierre), filtros, alta de oportunidades,
  mover tarjetas arrastrando o con selector (motivo obligatorio al perder) y edición de valor y probabilidad.
- **Listas de preparación y de carga** (LOG-ADV-01): botones «Lista de preparación (PDF)» y «Lista de carga (PDF)» en el
  inventario del evento; el PDF lo genera el servidor.
- **Rol de plataforma «Finanzas»** (FIN-02): asignable por el dueño en Roles de plataforma, con descripción; al entrar
  lleva a Finanzas de EasiAcc en solo lectura (también ve Métricas SaaS). Soporte y Auditoría siguen reservados.
- **Kits en cotizaciones** (INV-ADV-03): selector «Kit de inventario» en la nueva cotización con aviso de cuántos caben
  además de lo ya reservado en el evento; mensaje claro si al aceptar faltan componentes.
- Los paquetes de inventario se muestran como **Kits** (menú Inventario → Kits) para distinguirlos de «Catálogo y
  paquetes» de Mi página web.
- **Mi página web** (WEB-01): resumen con estado, publicación, compartir y QR; configuración y diseño con vista previa
  en escritorio y móvil; catálogo y paquetes; preguntas frecuentes; galería; solicitudes y prospectos con WhatsApp,
  seguimiento, disponibilidad, conversión a cliente y cotización precargada en el formulario existente.
- Campana de notificaciones en el encabezado y panel de plataforma «Páginas web».
- Proxy y nginx para `/e/`, `/web-media/`, `/web-assets/` y `/e-sitemap.xml`.
- **Paquetes** (INV-ADV-01): pantalla Inventario → Paquetes para crear y editar paquetes con sus componentes, y
  sección «Reservar paquete» en el inventario del evento con el máximo posible, desglose por componente y liberación.
- **Tiempos entre eventos** (INV-ADV-02): preparación y limpieza en el formulario del artículo y aviso en la
  disponibilidad.
- **Apartados temporales**: reservar como apartado (1 h, 24 h, 3 días o 7 días), estado con vencimiento y botón
  «Confirmar apartado».

## [1.4.1] — 2026-11-28

### Cambiado
- **Menú lateral reorganizado** (UX-NAV-01): grupos por uso diario (Operación, Ventas, Inventario y logística,
  Finanzas, Administración); «Nueva cotización» y «Nueva orden» quedan como botones dentro de sus listas;
  Mi suscripción, Planes y precios y Cambiar de empresa en el menú del usuario; grupos plegables que recuerdan
  su estado y se abren con la página actual, que siempre queda a la vista; íconos en todas las opciones y menor
  espaciado. El menú del dueño cabe completo en una pantalla de 1366×768.

## [1.4.0] — 2026-11-28

### Añadido
- **Finanzas** de la empresa (`/finance`) y **Finanzas de EasiAcc** (`/platform/finance`): totales por moneda,
  flujo neto registrado, filtros, paginación, exportación CSV, registro, corrección con motivo, anulación e historial de egresos.
- Organizaciones: detalle con estado administrativo y suscripción, desactivar/reactivar con motivo, eliminar (archivar)
  con confirmación del identificador, restaurar y filtro de archivadas.

## [1.3.0] — 2026-11-28 (publicada junto con 1.4.0)

### Añadido
- Asistente de configuración inicial en 6 pasos (`/onboarding`) con borrador, giros múltiples y vista previa del menú.
- Configuración → **Giros y módulos** (`/settings/modules`): giros, sugerencias, activar/desactivar módulos con
  aviso de operaciones en curso y dependencias.
- Menú lateral y panel adaptados a los módulos activos; aviso de solo lectura en módulos inactivos o fuera del plan.
- Plataforma: **Giros comerciales** (plantillas) y **Módulos y planes** (adopción, interruptor global, módulos por plan, banderas).
- Filtro por giro en Solicitudes de la red / catálogo de la red.

## [1.2.0] — 2026-11-27

### Añadido
- Panel de plataforma sin necesidad de elegir empresa: Organizaciones, Roles de plataforma (con transferencia de
  propiedad), Categorías del catálogo y Auditoría; aceptación de invitaciones de plataforma (`/platform-invite`).
- Panel del promotor (`/promoter`): enlace de referido, prospectos y avance de altas. Registro con `?ref=`.
- Catálogo de servicios (`/catalog`), formulario de ofertas y proveedores (`/providers`).
- Cotización con partidas del catálogo: filtro por categoría, proveedor, unidad de cobro, precio pendiente y total
  confirmado; seguimiento de partidas en el detalle (importe acordado, confirmación y documentos).
- Portal del proveedor (`/provider/items`) y rol «Proveedor» en Miembros, con accesos temporales de solo lectura.
- Catálogo compartido entre organizaciones: «Compartir en el catálogo de la red» en las ofertas, pestaña «Catálogo
  de la red», servicios de otras organizaciones en la cotización (costo, precio de venta y margen) y bandeja
  «Solicitudes de la red» (`/network/requests`).

### Cambiado
- El panel global de plataforma ya no exige elegir empresa; cada página exige su permiso de plataforma.

## [1.1.2] — 2026-11-25

### Cambiado
- Calendario de eventos con el diseño estándar: encabezado y botones comunes, navegación del mes con flechas,
  día actual resaltado y eventos coloreados por estado; «+ Nuevo evento» solo con permiso de creación.

## [1.1.1] — 2026-11-25

### Cambiado
- Correo comercial `contacto@easiacc.com` en `BRAND.contactEmail`: activa «Solicitar una demostración» en la
  landing y el enlace «Contacto» en el pie y en las páginas legales.

## [1.1.0] — 2026-11-24 — EasiAcc Events 1.0

### Añadido
- Identidad visual EasiAcc Events: logos SVG, favicon, íconos, manifiesto y `docs/BRAND_GUIDELINES.md` (#21).
- Landing comercial en `/` con planes desde `/api/v1/public/plans`, capturas reales y preguntas frecuentes;
  páginas `/privacidad` y `/terminos` (#23). Borradores legales en `docs/legal/`.
- Gestión de miembros, sesión persistente y recuperación de contraseña (#20).
- Resumen de inventario (`/inventory/dashboard`), recuperado de `master` (#22).
- Pantallas base estandarizadas con Tailwind/Flowbite (#19).

### Cambiado
- Idioma es-MX y moneda MXN por defecto en fechas y montos (#23).

### Corregido
- Dashboard sin próximos eventos (fechas sin zona horaria) (#23).
- Límites contables de 1 mostrados como «Incluido» (#23).
- Historial de `master` reconciliado con `development` (QA-RELEASE-01).

## [1.0.0] — 2026-11-23
Build de producción reparado, interfaz de suscripciones y panel global, imagen nginx con CSP/HSTS (#18).
