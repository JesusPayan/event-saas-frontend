import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../services/auth.service';
import { AgendaDashboardComponent } from '../dashboard/agenda-dashboard.component';

/**
 * Inicio de EasiAcc Agenda. AGENDA-DASH-01: con `agenda.reports.read` muestra el tablero (hoy, indicadores, ocupación,
 * cobrado); todos ven los accesos rápidos a lo que ya funciona. Nada se simula aquí.
 */
@Component({
  selector: 'app-agenda-home',
  standalone: true,
  imports: [RouterLink, AgendaDashboardComponent],
  template: `
<section class="mx-auto w-full max-w-6xl space-y-6">
  <header>
    <p class="text-xs font-semibold uppercase tracking-wide text-blue-700">EasiAcc Agenda · Vista previa</p>
    <h1 class="page-title">Inicio</h1>
    <p class="page-subtitle">Tu día, tus indicadores y accesos a citas, calendario, clientes y cobros.</p>
  </header>

  @if (auth.hasPermission('agenda.reports.read')) {
    <app-agenda-dashboard />
  }

  <nav class="card space-y-3" aria-labelledby="ah-links">
    <h2 id="ah-links" class="text-lg font-semibold text-slate-900">Accesos rápidos</h2>
    <ul class="grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-3">
      <li><a routerLink="/agenda/calendar" class="font-semibold text-blue-700 underline">Calendario</a> — día, semana y mes; bloqueos y walk-ins.</li>
      <li><a routerLink="/agenda/appointments" class="font-semibold text-blue-700 underline">Citas</a> — buscar, agendar y citas recurrentes.</li>
      <li><a routerLink="/agenda/availability" class="font-semibold text-blue-700 underline">Disponibilidad</a> — horarios libres por servicio.</li>
      <li><a routerLink="/agenda/clients" class="font-semibold text-blue-700 underline">Clientes</a> — historial, visitas e inasistencias.</li>
      <li><a routerLink="/agenda/services" class="font-semibold text-blue-700 underline">Servicios</a> — duración, precio, anticipo y variantes.</li>
      <li><a routerLink="/agenda/professionals" class="font-semibold text-blue-700 underline">Profesionales</a> — horarios y ausencias.</li>
      <li><a routerLink="/agenda/branches" class="font-semibold text-blue-700 underline">Sucursales</a> y
        <a routerLink="/agenda/resources" class="font-semibold text-blue-700 underline">recursos</a>.</li>
      @if (auth.hasPermission('agenda.reports.read')) {
        <li><a routerLink="/agenda/payments" class="font-semibold text-blue-700 underline">Cobros</a> — corte de caja.</li>
      }
      <li><a routerLink="/agenda/settings/terminology" class="font-semibold text-blue-700 underline">Terminología</a> — cómo llamas a tus profesionales y citas.</li>
    </ul>
  </nav>

  <div class="card space-y-2">
    <h2 class="text-lg font-semibold text-slate-900">Próximamente</h2>
    <p class="text-sm text-slate-600">EasiAcc Agenda sigue en vista previa: sus planes y precios todavía no están publicados.</p>
  </div>

  <p class="text-sm text-slate-500">¿Necesitas volver a tus eventos? Usa el selector de aplicaciones arriba a la derecha o
    <a routerLink="/dashboard" class="font-semibold text-blue-700 underline">abre EasiAcc Events</a>.</p>
</section>
`,
})
export class AgendaHomeComponent {
  readonly auth = inject(AuthService);
}
