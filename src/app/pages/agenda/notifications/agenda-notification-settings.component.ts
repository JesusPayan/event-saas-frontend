import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, NotificationSettings, NotificationSettingsUpdate, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';

type Form = Pick<NotificationSettings, 'email_enabled' | 'remind_24h' | 'remind_2h' | 'whatsapp_enabled'> & {
  extra_message: string;
};

/**
 * AGENDA-NOTIF-01: avisos automáticos a los clientes (confirmación, cambios, cancelación y recordatorios). Los envía el
 * servidor; WhatsApp solo se puede activar cuando la plataforma lo ofrece y llega a clientes que lo aceptaron.
 */
@Component({
  selector: 'app-agenda-notification-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header>
    <h1 class="page-title">Avisos a clientes</h1>
    <p class="page-subtitle">Tus clientes reciben la confirmación de su cita, los cambios, las cancelaciones y un recordatorio.</p>
  </header>
  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (settings(); as s) {
    <form class="card space-y-5" (ngSubmit)="save()">
      <fieldset class="space-y-5" [disabled]="!canManage() || saving()">
        <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
          <legend class="px-1 text-sm font-semibold text-slate-900">Correo</legend>
          <label class="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="email" class="mt-1" [(ngModel)]="form.email_enabled" />
            <span><strong>Enviar avisos por correo</strong> a los clientes que tengan correo: confirmación de la reserva,
              confirmación del negocio, cambio de horario, cancelación y apartado vencido.</span>
          </label>
          @if (!s.email_available) {
            <p class="form-hint text-amber-700">El servidor de correo no está configurado: los avisos quedan en cola hasta que lo esté.</p>
          }
          <label class="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="r24" class="mt-1" [(ngModel)]="form.remind_24h" [disabled]="!form.email_enabled && !form.whatsapp_enabled" />
            <span><strong>Recordatorio 24 horas antes</strong> de la cita.</span>
          </label>
          <label class="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="r2" class="mt-1" [(ngModel)]="form.remind_2h" [disabled]="!form.email_enabled && !form.whatsapp_enabled" />
            <span><strong>Recordatorio 2 horas antes</strong> de la cita.</span>
          </label>
          <p class="form-hint">Las citas reservadas dentro de esas horas no reciben el recordatorio (ya recibieron su confirmación).
            Los avisos de citas en línea incluyen el enlace privado para consultar, cambiar o cancelar.</p>
        </fieldset>

        <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
          <legend class="px-1 text-sm font-semibold text-slate-900">WhatsApp</legend>
          <label class="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="wa" class="mt-1" [(ngModel)]="form.whatsapp_enabled"
              [disabled]="!s.whatsapp_available && !form.whatsapp_enabled" />
            <span><strong>Enviar avisos por WhatsApp</strong> a los clientes que lo acepten al reservar en línea.</span>
          </label>
          @if (!s.whatsapp_available) {
            <p class="form-hint">Todavía no disponible en EasiAcc Agenda. Mientras tanto, los avisos se envían por correo.</p>
          }
        </fieldset>

        <div>
          <label class="form-label" for="nt-extra">Mensaje adicional (opcional)</label>
          <textarea id="nt-extra" name="extra" class="form-control" rows="3" maxlength="300" [(ngModel)]="form.extra_message"
            placeholder="Por ejemplo: llega 5 minutos antes; hay estacionamiento en la esquina."></textarea>
          <p class="form-hint">Se agrega a confirmaciones y recordatorios. {{ form.extra_message.length }}/300</p>
        </div>
      </fieldset>
      @if (canManage()) {
        <div class="flex justify-end"><button type="submit" class="btn-primary" [disabled]="saving()">Guardar</button></div>
      }
    </form>
    <p class="text-xs text-slate-500">Los avisos los envía EasiAcc Agenda a nombre de tu negocio. Las respuestas llegan al correo de la
      sucursal (si lo capturaste). Los detalles de cada aviso están en la cita, en «Avisos al cliente».</p>
  } @else if (!error()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  }
</section>
`,
})
export class AgendaNotificationSettingsComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly auth = inject(AuthService);

  readonly settings = signal<NotificationSettings | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly saving = signal(false);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.settings.manage') && !this.auth.delegatedAccess());

  form: Form = { email_enabled: true, remind_24h: true, remind_2h: false, whatsapp_enabled: false, extra_message: '' };

  ngOnInit(): void {
    this.api.notificationSettings().subscribe({
      next: s => this.apply(s),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  save(): void {
    const s = this.settings();
    if (!s) return;
    const payload: NotificationSettingsUpdate = {
      email_enabled: this.form.email_enabled, remind_24h: this.form.remind_24h, remind_2h: this.form.remind_2h,
      extra_message: this.form.extra_message.trim() || null,
    };
    if (this.form.whatsapp_enabled !== s.whatsapp_enabled) payload.whatsapp_enabled = this.form.whatsapp_enabled;
    this.saving.set(true);
    this.message.set(null);
    this.error.set(null);
    this.api.updateNotificationSettings(payload).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: r => { this.apply(r); this.message.set('Avisos guardados.'); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  private apply(s: NotificationSettings): void {
    this.settings.set(s);
    this.form = { email_enabled: s.email_enabled, remind_24h: s.remind_24h, remind_2h: s.remind_2h,
      whatsapp_enabled: s.whatsapp_enabled, extra_message: s.extra_message ?? '' };
  }
}
