import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, Appointment, AppointmentSeries, FREQUENCY_LABELS, STATUS_BADGES, STATUS_LABELS,
  SeriesOccurrence, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { money } from './agenda-appointment-format';

/**
 * AGENDA-CALENDAR-02: serie de citas recurrentes. Cada cita se maneja como cualquier otra (detalle, estados,
 * reprogramar); aquí se ven juntas y se cancelan las futuras de una vez (el servidor decide cuáles se pueden).
 */
@Component({
  selector: 'app-agenda-series',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <a routerLink="/agenda/appointments" class="text-sm font-semibold text-blue-700 underline">← Citas</a>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @if (series(); as s) {
    <header class="space-y-1">
      <h1 class="page-title">Cita recurrente</h1>
      <p class="page-subtitle">{{ frequencyLabel(s) }} a las {{ s.local_time }} · {{ s.appointments.length }} de {{ s.occurrences }} citas
        @if (s.appointments[0]; as first) { · {{ first.service_name }} · {{ first.client?.name || 'Sin cliente' }} }</p>
    </header>

    @if (s.skipped?.length) {
      <div role="note" class="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        No se agendaron {{ s.skipped!.length }} fecha(s) porque no estaban libres:
        @for (o of s.skipped!; track o.start_at) { {{ o.date_local }} {{ o.start_local }}@if (!$last) {, } }.
      </div>
    }

    <div class="card">
      <ul class="divide-y divide-slate-100 text-sm">
        @for (a of s.appointments; track a.id) {
          <li>
            <a [routerLink]="['/agenda/appointments', a.id]" class="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-slate-50">
              <span><strong>{{ a.date_local }}</strong> {{ a.start_local }}–{{ a.end_local }} · {{ a.professional.display_name }}</span>
              <span class="inline-flex items-center gap-2">
                <span class="text-slate-600">{{ fmt(a) }}</span>
                <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="badge(a)">{{ label(a) }}</span>
              </span>
            </a>
          </li>
        }
      </ul>
    </div>

    @if (canCancel()) {
      <form class="card space-y-3" (ngSubmit)="cancel(s)">
        <h2 class="text-base font-semibold text-slate-900">Cancelar las citas futuras</h2>
        <p class="text-sm text-slate-600">Se cancelan las citas que todavía no empiezan y se pueden cancelar; las pasadas y
          las atendidas no cambian. Cada cita guarda el motivo en su historial.</p>
        <div>
          <label class="form-label" for="s-reason">Motivo *</label>
          <input id="s-reason" name="reason" class="form-control" maxlength="300" [(ngModel)]="reason" />
        </div>
        <div class="flex justify-end">
          <button type="submit" class="btn-secondary" [disabled]="busy() || reason.trim().length < 3">Cancelar citas futuras</button>
        </div>
      </form>
    }
  } @else if (!error()) {
    <p class="text-sm text-slate-500">Cargando…</p>
  }
</section>
`,
})
export class AgendaSeriesComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AgendaAppointmentsService);
  readonly auth = inject(AuthService);

  readonly series = signal<AppointmentSeries | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly canCancel = () => this.auth.hasPermission('agenda.cancel') && !this.auth.delegatedAccess();
  reason = '';

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    // Fechas omitidas al crear (solo vienen en la respuesta de creación; se pasan al navegar).
    const skipped = (history.state?.skipped ?? []) as SeriesOccurrence[];
    this.api.getSeries(id).subscribe({
      next: s => this.series.set(skipped.length ? { ...s, skipped } : s),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  cancel(s: AppointmentSeries): void {
    if (!confirm('¿Cancelar todas las citas futuras de esta serie?')) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.cancelSeries(s.id, this.reason.trim()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: r => {
        this.series.set(r);
        this.reason = '';
        this.notice.set(`Se cancelaron ${r.canceled_ids?.length ?? 0} cita(s).`);
      },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  frequencyLabel(s: AppointmentSeries): string { return FREQUENCY_LABELS[s.frequency]; }
  label(a: Appointment): string { return a.hold_expired ? STATUS_LABELS.expired : STATUS_LABELS[a.status]; }
  badge(a: Appointment): string { return a.hold_expired ? STATUS_BADGES.expired : STATUS_BADGES[a.status]; }
  fmt(a: Appointment): string { return money(a.price, a.currency); }
}
