import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../services/auth.service';

/**
 * AGENDA-CORE-01: inicio de EasiAcc Agenda (vista previa). Solo muestra lo que ya funciona;
 * los módulos operativos se agregan en los siguientes sprints y no se simulan aquí.
 */
@Component({
  selector: 'app-agenda-home',
  standalone: true,
  imports: [RouterLink],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <header>
    <p class="text-xs font-semibold uppercase tracking-wide text-blue-700">EasiAcc Agenda · Vista previa</p>
    <h1 class="page-title">Bienvenido a EasiAcc Agenda</h1>
    <p class="page-subtitle">Citas, reservaciones en línea, profesionales, servicios y sucursales en la misma cuenta de EasiAcc.</p>
  </header>

  <div class="card space-y-3">
    <h2 class="text-lg font-semibold text-slate-900">Disponible ahora</h2>
    <ul class="space-y-2 text-sm text-slate-700">
      <li>
        <span class="font-medium">Terminología de tu negocio:</span> llama «Barbero», «Estilista» o «Terapeuta» a tus profesionales, y
        «Cita», «Sesión» o «Reservación» a tus servicios agendados.
        @if (auth.hasPermission('agenda.read')) {
          <a routerLink="/agenda/settings/terminology" class="ml-1 font-semibold text-blue-700 underline">Configurar</a>
        }
      </li>
      <li>
        <span class="font-medium">Sucursales y horarios:</span> dirección, zona horaria, horario semanal con descansos y días
        especiales (festivos, vacaciones u horario distinto).
        <a routerLink="/agenda/branches" class="ml-1 font-semibold text-blue-700 underline">Ver sucursales</a>
      </li>
      <li>
        <span class="font-medium">Recursos:</span> cabinas, sillas, salas o equipos de cada sucursal, con su capacidad.
        <a routerLink="/agenda/resources" class="ml-1 font-semibold text-blue-700 underline">Ver recursos</a>
      </li>
      <li>
        <span class="font-medium">Servicios:</span> duración, tiempos de preparación y limpieza, precio, anticipo, variantes,
        sucursales donde se ofrecen y recursos que ocupan.
        <a routerLink="/agenda/services" class="ml-1 font-semibold text-blue-700 underline">Ver servicios</a>
      </li>
      <li>
        <span class="font-medium">Profesionales:</span> servicios que realizan, sucursales, horario semanal y ausencias
        (vacaciones, incapacidad, capacitación).
        <a routerLink="/agenda/professionals" class="ml-1 font-semibold text-blue-700 underline">Ver profesionales</a>
      </li>
      <li>
        <span class="font-medium">Disponibilidad:</span> consulta los horarios libres por servicio, considerando horarios,
        ausencias, recursos y tus reglas de reserva.
        <a routerLink="/agenda/availability" class="ml-1 font-semibold text-blue-700 underline">Consultar</a>
      </li>
      <li>
        <span class="font-medium">Citas:</span> agenda desde la disponibilidad con cliente nuevo o existente, aparta con
        tiempo límite, confirma, registra llegada, cancela con motivo o reprograma; cada cambio queda en el historial.
        <a routerLink="/agenda/appointments" class="ml-1 font-semibold text-blue-700 underline">Ver citas</a>
      </li>
      <li>
        <span class="font-medium">Calendario:</span> día, semana y mes por profesional o por recurso; arrastra una cita
        para moverla, bloquea horarios (comida, juntas) y registra clientes sin cita (walk-in).
        <a routerLink="/agenda/calendar" class="ml-1 font-semibold text-blue-700 underline">Abrir calendario</a>
      </li>
      <li>
        <span class="font-medium">Clientes:</span> historial de citas, visitas, inasistencias, consumo y notas de cada
        cliente; busca citas por cliente o servicio, agenda citas recurrentes y exporta a tu calendario (.ics).
        <a routerLink="/agenda/clients" class="ml-1 font-semibold text-blue-700 underline">Ver clientes</a>
      </li>
    </ul>
  </div>

  <div class="card space-y-2">
    <h2 class="text-lg font-semibold text-slate-900">Próximamente</h2>
    <p class="text-sm text-slate-600">Avisos al cliente, reservaciones en línea y cobro de anticipos.
      Te avisaremos cuando cada módulo esté listo.</p>
  </div>

  <p class="text-sm text-slate-500">¿Necesitas volver a tus eventos? Usa el selector de aplicaciones arriba a la derecha o
    <a routerLink="/dashboard" class="font-semibold text-blue-700 underline">abre EasiAcc Events</a>.</p>
</section>
`,
})
export class AgendaHomeComponent {
  readonly auth = inject(AuthService);
}
