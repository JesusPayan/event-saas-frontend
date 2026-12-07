import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaAvailabilityService, AvailabilitySlot, DAY_REASON_LABELS } from '../../../services/agenda-availability.service';
import {
  AgendaAppointmentsService, Appointment, AppointmentHistory, AppointmentStatus, HISTORY_EVENTS, STATUS_BADGES,
  STATUS_LABELS, TRANSITION_ACTIONS, appointmentErrorMessage, saveBlob,
} from '../../../services/agenda-appointments.service';
import { AgendaPublicService, PolicyVersion, noticeLabel, publicErrorMessage } from '../../../services/agenda-public.service';
import { dateTimeLabel, money } from './agenda-appointment-format';
import { AgendaAppointmentWaitlistComponent } from './agenda-appointment-waitlist.component';
import { AgendaAppointmentNotificationsComponent } from './agenda-appointment-notifications.component';
import { AgendaAppointmentPaymentsComponent } from './agenda-appointment-payments.component';

/**
 * AGENDA-BOOKING-02: detalle de cita. Las acciones visibles salen de `allowed_transitions` y `can_reschedule` del
 * servidor; los horarios para reprogramar salen del motor de disponibilidad. El servidor valida todo de nuevo.
 * AGENDA-PUBLIC-02: en reservas en línea muestra cuándo aceptó el cliente la política y el aviso, y el texto exacto.
 */
@Component({
  selector: 'app-agenda-appointment-detail',
  standalone: true,
  imports: [FormsModule, RouterLink, AgendaAppointmentPaymentsComponent, AgendaAppointmentNotificationsComponent,
    AgendaAppointmentWaitlistComponent],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <a routerLink="/agenda/appointments" class="text-sm font-semibold text-blue-700 underline">← Citas</a>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @if (appt(); as a) {
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div class="space-y-1">
        <h1 class="page-title">{{ a.service_name }}@if (a.variant_name) { · {{ a.variant_name }} }</h1>
        <p class="page-subtitle">{{ a.date_local }}, {{ a.start_local }}–{{ a.end_local }} ({{ a.timezone }})</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn-secondary" (click)="downloadIcs(a)" title="Para Google Calendar, Outlook o Apple Calendar">Descargar .ics</button>
        <span class="rounded-full px-3 py-1 text-sm font-semibold" [class]="badge(a)">{{ label(a) }}</span>
      </div>
    </header>

    @if (a.series_id) {
      <p class="text-sm text-slate-700">↻ Esta cita es parte de una serie recurrente.
        <a [routerLink]="['/agenda/series', a.series_id]" class="font-semibold text-blue-700 underline">Ver la serie</a></p>
    }

    @if (a.status === 'pending_payment' && a.hold_expires_at) {
      <div role="note" class="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        @if (a.hold_expired) { El apartado venció ({{ when(a.hold_expires_at, a.timezone) }}); el horario ya está libre. }
        @else { Apartado hasta: {{ when(a.hold_expires_at, a.timezone) }}. Si no se confirma, el horario se libera. }
      </div>
    }

    <div class="card grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
      <div><p class="form-label">Cliente</p>
        @if (a.client && canSeeClients()) {
          <p><a [routerLink]="['/agenda/clients', a.client.id]" class="font-semibold text-blue-700 underline">{{ a.client.name }}</a></p>
        } @else { <p>{{ a.client?.name || 'Sin cliente' }}</p> }
        @if (a.client?.phone) { <p class="text-slate-500">{{ a.client?.phone }}</p> }
        @if (a.client?.email) { <p class="text-slate-500">{{ a.client?.email }}</p> }</div>
      <div><p class="form-label">Profesional</p>
        <p class="inline-flex items-center gap-2"><span class="inline-block h-3 w-3 rounded-full" [style.background-color]="a.professional.color" aria-hidden="true"></span>
          {{ a.professional.display_name }}</p></div>
      <div><p class="form-label">Precio (fijado al reservar)</p>
        <p>{{ fmt(a.price, a) }}@if (a.deposit_amount && a.deposit_amount !== '0.00') { · anticipo {{ fmt(a.deposit_amount, a) }} }</p>
        <p class="text-slate-500">{{ a.duration_minutes }} min</p></div>
      <div><p class="form-label">Recursos</p>
        <p>@for (r of a.resources ?? []; track r.id) { {{ r.name }}@if (!$last) {, } } @empty { Ninguno }</p></div>
      @if (a.notes) { <div class="sm:col-span-2"><p class="form-label">Notas</p><p class="whitespace-pre-line">{{ a.notes }}</p></div> }
      @if (a.cancel_reason) { <div class="sm:col-span-2"><p class="form-label">Motivo de cancelación</p><p>{{ a.cancel_reason }}</p></div> }
      @if (a.consent; as c) {
        <div class="sm:col-span-2"><p class="form-label">Consentimiento</p>
          <p>Aceptó la política y el aviso de privacidad el {{ when(c.accepted_at, a.timezone) }}
            @if (!policy()) { <button type="button" class="font-semibold text-blue-700 underline" (click)="loadPolicy(c.policy_version_id)">Ver lo que aceptó</button> }</p>
          @if (policy(); as v) {
            <div class="mt-2 space-y-2 rounded-md bg-slate-50 p-3 text-slate-700">
              <p>Cambios y cancelaciones en línea hasta {{ noticeText(v.cancel_notice_minutes) }}; cambios de horario en línea: {{ v.max_online_reschedules }}.</p>
              @if (v.policy_text) { <p class="form-label">Política</p><p class="whitespace-pre-line">{{ v.policy_text }}</p> }
              @if (v.privacy_url) { <p>Aviso de privacidad: <a class="break-all text-blue-700 underline" [href]="v.privacy_url" target="_blank" rel="noopener noreferrer">{{ v.privacy_url }}</a></p> }
              @if (v.privacy_text) {
                <details><summary class="cursor-pointer font-medium">Aviso de privacidad</summary>
                  <p class="mt-1 whitespace-pre-line">{{ v.privacy_text }}</p></details>
              }
              <p class="text-xs text-slate-500">Versión #{{ v.id }} · huella {{ v.content_hash.slice(0, 12) }}…</p>
            </div>
          }
        </div>
      }
    </div>

    @if (statusActions(a).length || canCancel(a) || canReschedule(a)) {
      <div class="card space-y-3">
        <h2 class="text-base font-semibold text-slate-900">Acciones</h2>
        <div class="flex flex-wrap gap-2">
          @for (t of statusActions(a); track t) {
            <button type="button" class="btn-primary" [disabled]="busy()" (click)="setStatus(a, t)">{{ actionLabel(t) }}</button>
          }
          @if (canReschedule(a)) {
            <button type="button" class="btn-secondary" [disabled]="busy()" (click)="openReschedule(a)">Reprogramar</button>
          }
          @if (canCancel(a)) {
            <button type="button" class="btn-secondary text-rose-700" [disabled]="busy()" (click)="panel.set('cancel')">Cancelar cita</button>
          }
        </div>

        @if (panel() === 'cancel') {
          <form class="space-y-2 border-t border-slate-100 pt-3" (ngSubmit)="cancel(a)">
            <label class="form-label" for="x-reason">Motivo de cancelación *</label>
            <input id="x-reason" name="reason" class="form-control" maxlength="300" [(ngModel)]="cancelReason" />
            <div class="flex justify-end gap-2">
              <button type="button" class="btn-secondary" (click)="panel.set(null)">Volver</button>
              <button type="submit" class="btn-primary" [disabled]="busy() || cancelReason.trim().length < 3">Confirmar cancelación</button>
            </div>
          </form>
        }

        @if (panel() === 'reschedule') {
          <div class="space-y-3 border-t border-slate-100 pt-3">
            <div class="grid gap-3 sm:grid-cols-3">
              <div>
                <label class="form-label" for="r-date">Nueva fecha</label>
                <input id="r-date" name="rdate" type="date" class="form-control" [(ngModel)]="rDate" (ngModelChange)="loadSlots(a)" />
              </div>
              <label class="inline-flex items-center gap-2 self-end text-sm text-slate-700 sm:col-span-2">
                <input type="checkbox" name="anypro" [(ngModel)]="rAnyPro" (ngModelChange)="loadSlots(a)" />
                Permitir otro profesional
              </label>
            </div>
            @if (rLoading()) { <p class="text-sm text-slate-500">Buscando horarios…</p> }
            @else if (rSlots().length) {
              <ul class="flex flex-wrap gap-2">
                @for (s of rSlots(); track s.start_at) {
                  @for (p of s.professionals; track p.id) {
                    <li><button type="button" class="rounded-lg border px-3 py-1.5 text-sm"
                      [class]="isPicked(s, p.id) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-blue-400'"
                      [attr.aria-pressed]="isPicked(s, p.id)" (click)="pick(s, p.id)">
                      {{ s.start_local }}@if (rAnyPro) { · {{ p.display_name }} }</button></li>
                  }
                }
              </ul>
            } @else if (rReason()) { <p class="text-sm text-slate-500">{{ rReason() }}</p> }
            <div>
              <label class="form-label" for="r-reason">Motivo (opcional)</label>
              <input id="r-reason" name="rreason" class="form-control" maxlength="300" [(ngModel)]="rNote" />
            </div>
            <p class="form-hint">Se conservan el precio y el anticipo de la cita. Los horarios que se traslapan con la
              cita actual no aparecen aquí.</p>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn-secondary" (click)="panel.set(null)">Volver</button>
              <button type="button" class="btn-primary" [disabled]="busy() || !picked()" (click)="reschedule(a)">Reprogramar</button>
            </div>
          </div>
        }
      </div>
    }

    <app-agenda-appointment-waitlist [appointmentId]="a.id" [startAt]="a.start_at" [professionalId]="a.professional.id"
      [version]="a.status + a.start_at" />

    <app-agenda-appointment-payments [appointmentId]="a.id" [timezone]="a.timezone" (changed)="reload()" />

    <app-agenda-appointment-notifications [appointmentId]="a.id" [timezone]="a.timezone" [version]="a.status + a.start_at"
      [active]="isActive(a)" />

    <div class="card space-y-2">
      <h2 class="text-base font-semibold text-slate-900">Historial</h2>
      <ol class="space-y-2 text-sm text-slate-700">
        @for (h of a.history ?? []; track $index) {
          <li class="border-l-2 border-slate-200 pl-3">
            <p><strong>{{ historyLabel(h) }}</strong>
              @if (h.event === 'rescheduled') { · {{ movedLabel(h, a.timezone) }} }
              @else { · @if (h.from_status) { {{ statusName(h.from_status) }} → } {{ statusName(h.to_status) }} }</p>
            <p class="text-slate-500">{{ when(h.created_at, a.timezone) }} · {{ h.changed_by ? 'Usuario #' + h.changed_by : 'Sistema' }}
              @if (h.reason) { · «{{ h.reason }}» }</p>
          </li>
        }
      </ol>
    </div>
  } @else if (!error()) {
    <p class="text-sm text-slate-500">Cargando…</p>
  }
</section>
`,
})
export class AgendaAppointmentDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AgendaAppointmentsService);
  private readonly availabilityApi = inject(AgendaAvailabilityService);
  private readonly publicApi = inject(AgendaPublicService);
  readonly auth = inject(AuthService);

  readonly appt = signal<Appointment | null>(null);
  readonly policy = signal<PolicyVersion | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly panel = signal<'cancel' | 'reschedule' | null>(null);
  readonly rSlots = signal<AvailabilitySlot[]>([]);
  readonly rReason = signal<string | null>(null);
  readonly rLoading = signal(false);
  readonly picked = signal<{ start_at: string; professional_id: number } | null>(null);

  cancelReason = '';
  rDate = '';
  rAnyPro = false;
  rNote = '';

  readonly canSeeClients = () => this.auth.hasPermission('agenda.customers.read');

  downloadIcs(a: Appointment): void {
    this.api.appointmentIcs(a.id).subscribe({
      next: blob => saveBlob(blob, `cita-${a.id}.ics`),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  ngOnInit(): void {
    // La ruta reutiliza el componente al ir de una cita a otra (p. ej. agendar desde la lista de espera):
    // hay que volver a cargar con el nuevo id, no solo leerlo una vez.
    this.route.paramMap.subscribe(() => {
      this.appt.set(null);
      this.error.set(null);
      this.notice.set(null);
      this.panel.set(null);
      this.reload();
    });
  }

  /** Recarga la cita (p. ej. un anticipo pagado en línea la confirma). */
  reload(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.get(id).subscribe({ next: a => this.appt.set(a), error: e => this.error.set(appointmentErrorMessage(e)) });
  }

  private writable(perm: string): boolean { return this.auth.hasPermission(perm) && !this.auth.delegatedAccess(); }

  statusActions(a: Appointment): AppointmentStatus[] {
    if (!this.writable('agenda.update')) return [];
    return (a.allowed_transitions ?? []).filter(t => t !== 'canceled');
  }
  canCancel(a: Appointment): boolean {
    return this.writable('agenda.cancel') && (a.allowed_transitions ?? []).includes('canceled');
  }
  canReschedule(a: Appointment): boolean { return this.writable('agenda.reschedule') && !!a.can_reschedule; }

  setStatus(a: Appointment, status: AppointmentStatus): void {
    this.run(this.api.changeStatus(a.id, status), `Estado actualizado: ${STATUS_LABELS[status]}.`);
  }

  cancel(a: Appointment): void {
    if (this.cancelReason.trim().length < 3) return;
    this.run(this.api.cancel(a.id, this.cancelReason.trim()), 'Cita cancelada; el horario quedó libre.');
  }

  openReschedule(a: Appointment): void {
    this.panel.set('reschedule');
    this.rDate = a.date_local;
    this.rAnyPro = false;
    this.rNote = '';
    this.loadSlots(a);
  }

  loadSlots(a: Appointment): void {
    this.picked.set(null);
    this.rSlots.set([]);
    this.rReason.set(null);
    if (!this.rDate) return;
    this.rLoading.set(true);
    // La cita actual sigue ocupando su horario en esta consulta; el servidor la ignora al reprogramar.
    this.availabilityApi.availability({
      branchId: a.branch_id, serviceId: a.service_id, variantId: a.variant_id,
      professionalId: this.rAnyPro ? null : a.professional.id, from: this.rDate, days: 1, applyPolicy: false,
    }).pipe(finalize(() => this.rLoading.set(false))).subscribe({
      next: r => {
        const day = r.days[0];
        this.rSlots.set(day?.slots ?? []);
        this.rReason.set(day && !day.slots.length ? (day.reason && DAY_REASON_LABELS[day.reason]) || 'Sin horarios libres.' : null);
      },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  /** AGENDA-NOTIF-01: los datos solo se reenvían en citas vigentes y futuras (el servidor lo valida). */
  isActive(a: Appointment): boolean {
    return ['pending_payment', 'pending_confirmation', 'confirmed'].includes(a.status) && new Date(a.start_at) > new Date();
  }

  pick(s: AvailabilitySlot, professionalId: number): void { this.picked.set({ start_at: s.start_at, professional_id: professionalId }); }
  isPicked(s: AvailabilitySlot, professionalId: number): boolean {
    const p = this.picked();
    return !!p && p.start_at === s.start_at && p.professional_id === professionalId;
  }

  reschedule(a: Appointment): void {
    const p = this.picked();
    if (!p) return;
    const payload: { start_at: string; professional_id?: number; reason?: string } = { start_at: p.start_at };
    if (p.professional_id !== a.professional.id) payload.professional_id = p.professional_id;
    if (this.rNote.trim()) payload.reason = this.rNote.trim();
    this.run(this.api.reschedule(a.id, payload), 'Cita reprogramada.');
  }

  private run(obs: ReturnType<AgendaAppointmentsService['get']>, message: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    obs.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: a => { this.appt.set(a); this.panel.set(null); this.cancelReason = ''; this.notice.set(message); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  label(a: Appointment): string { return a.hold_expired ? STATUS_LABELS.expired : STATUS_LABELS[a.status]; }
  badge(a: Appointment): string { return a.hold_expired ? STATUS_BADGES.expired : STATUS_BADGES[a.status]; }
  actionLabel(t: AppointmentStatus): string { return TRANSITION_ACTIONS[t] ?? STATUS_LABELS[t]; }
  statusName(s: string): string { return STATUS_LABELS[s as AppointmentStatus] ?? s; }
  /** «antes → después» de una reprogramación, con las horas guardadas en el historial por el servidor. */
  movedLabel(h: AppointmentHistory, tz: string): string {
    const d = h.details as { before?: { start_at?: string }; after?: { start_at?: string } } | null;
    const before = d?.before?.start_at, after = d?.after?.start_at;
    return before && after ? `${dateTimeLabel(before, tz)} → ${dateTimeLabel(after, tz)}` : 'nuevo horario';
  }
  historyLabel(h: AppointmentHistory): string { return HISTORY_EVENTS[h.event] ?? h.event; }
  fmt(value: string | null, a: Appointment): string { return money(value, a.currency); }
  when(iso: string, tz: string): string { return dateTimeLabel(iso, tz); }
  noticeText(minutes: number): string { return noticeLabel(minutes); }

  loadPolicy(id: number): void {
    this.publicApi.policyVersion(id).subscribe({
      next: v => this.policy.set(v),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }
}
