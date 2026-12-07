import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, AppointmentNotification, AppointmentNotifications, NOTIFICATION_EVENT_LABELS,
  NOTIFICATION_SKIP_LABELS, NOTIFICATION_STATUS_LABELS, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { dateTimeLabel } from './agenda-appointment-format';

/**
 * AGENDA-NOTIF-01: avisos enviados al cliente de una cita (correo y WhatsApp). Los envía el servidor (cron); aquí solo
 * se consultan y se puede pedir que se reenvíen los datos vigentes de la cita.
 */
@Component({
  selector: 'app-agenda-appointment-notifications',
  host: { class: 'block' },
  standalone: true,
  imports: [RouterLink],
  template: `
<div class="card space-y-3" aria-labelledby="ap-notif-title">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 id="ap-notif-title" class="text-base font-semibold text-slate-900">Avisos al cliente</h2>
    @if (canResend() && active()) {
      <button type="button" class="btn-secondary" [disabled]="busy()" (click)="resend()">Reenviar datos de la cita</button>
    }
  </div>
  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }
  @if (data(); as d) {
    @if (!d.settings.email_enabled && !d.settings.whatsapp_enabled) {
      <p class="text-sm text-slate-600">Los avisos a clientes están apagados.
        <a routerLink="/agenda/settings/notifications" class="font-semibold text-blue-700 underline">Configurar avisos</a></p>
    }
    @if (d.notifications.length) {
      <ul class="divide-y divide-slate-100 text-sm">
        @for (n of d.notifications; track n.id) {
          <li class="flex flex-wrap items-start justify-between gap-2 py-2">
            <div>
              <p><span class="font-semibold">{{ eventLabel(n) }}</span> · {{ n.channel === 'email' ? 'Correo' : 'WhatsApp' }}
                @if (n.recipient) { <span class="text-slate-500">· {{ n.recipient }}</span> }</p>
              <p class="text-xs text-slate-500">{{ when(n.sent_at || n.created_at) }}@if (n.skip_reason) { · {{ skipLabel(n) }} }</p>
            </div>
            <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="badge(n)">{{ statusLabel(n) }}</span>
          </li>
        }
      </ul>
    } @else {
      <p class="text-sm text-slate-500">Todavía no hay avisos para esta cita.</p>
    }
    @if (d.whatsapp_opt_in) { <p class="text-xs text-slate-500">El cliente aceptó recibir avisos por WhatsApp.</p> }
  } @else if (!error()) {
    <p class="text-sm text-slate-500" aria-busy="true">Cargando…</p>
  }
</div>
`,
})
export class AgendaAppointmentNotificationsComponent {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly auth = inject(AuthService);

  readonly appointmentId = input.required<number>();
  readonly timezone = input('America/Mexico_City');
  /** Estado y horario de la cita: al cambiar (cancelar, reprogramar…) se recargan los avisos. */
  readonly version = input('');
  readonly active = input(true);

  readonly data = signal<AppointmentNotifications | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly busy = signal(false);

  constructor() {
    effect(() => {
      this.version();
      this.load(this.appointmentId());
    });
  }

  canResend(): boolean { return this.auth.hasPermission('agenda.update'); }

  load(id = this.appointmentId()): void {
    this.api.notifications(id).subscribe({
      next: d => { this.data.set(d); this.error.set(null); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  resend(): void {
    this.busy.set(true);
    this.message.set(null);
    this.error.set(null);
    this.api.resendNotification(this.appointmentId()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.message.set('Listo: se enviarán los datos de la cita en unos minutos.'); this.load(); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  eventLabel(n: AppointmentNotification): string { return NOTIFICATION_EVENT_LABELS[n.event] ?? n.event; }
  statusLabel(n: AppointmentNotification): string { return NOTIFICATION_STATUS_LABELS[n.status] ?? n.status; }
  skipLabel(n: AppointmentNotification): string {
    return n.skip_reason ? (NOTIFICATION_SKIP_LABELS[n.skip_reason] ?? n.skip_reason) : '';
  }
  when(iso: string): string { return dateTimeLabel(iso, this.timezone()); }
  badge(n: AppointmentNotification): string {
    if (n.status === 'sent') return 'bg-emerald-100 text-emerald-800';
    if (n.status === 'failed') return 'bg-red-100 text-red-800';
    if (n.status === 'skipped') return 'bg-slate-100 text-slate-700';
    return 'bg-blue-100 text-blue-800';
  }
}
