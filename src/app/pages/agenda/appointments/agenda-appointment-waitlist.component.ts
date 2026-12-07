import { Component, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, WaitlistCandidates, WaitlistEntry, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';

/**
 * AGENDA-WAITLIST-01: en el detalle de una cita que ya no ocupa su horario (cancelada, no asistió, apartado vencido),
 * muestra qué clientes de la lista de espera encajan y permite agendar a uno en ese mismo horario. El servidor decide
 * quién encaja y vuelve a comprobar el horario al agendar. Si no hay candidatos, no se muestra nada.
 */
@Component({
  selector: 'app-agenda-appointment-waitlist',
  host: { class: 'block' },
  standalone: true,
  imports: [RouterLink],
  template: `
@if (data(); as d) {
  @if (d.slot_free && d.items.length) {
    <div class="card space-y-3" aria-labelledby="ap-wl-title">
      <h2 id="ap-wl-title" class="text-base font-semibold text-slate-900">Lista de espera para este horario</h2>
      @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
      <ul class="divide-y divide-slate-100 text-sm">
        @for (e of d.items; track e.id) {
          <li class="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <p class="font-semibold">{{ e.client?.name }} <span class="font-normal text-slate-500">{{ e.client?.phone || e.client?.email || '' }}</span></p>
              <p class="text-xs text-slate-500">En espera desde {{ e.created_at.slice(0, 10) }}@if (e.contacted_at) { · contactado }</p>
            </div>
            @if (canCreate()) {
              <button type="button" class="btn-secondary" [disabled]="busy()" (click)="book(e)">Agendar en este horario</button>
            }
          </li>
        }
      </ul>
      <a routerLink="/agenda/waitlist" class="text-sm font-semibold text-blue-700 underline">Ver toda la lista de espera</a>
    </div>
  }
}
`,
})
export class AgendaAppointmentWaitlistComponent {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly appointmentId = input.required<number>();
  readonly startAt = input.required<string>();
  readonly professionalId = input.required<number>();
  /** Estado y horario de la cita: al cambiar (cancelar…) se vuelve a consultar. */
  readonly version = input('');
  readonly data = signal<WaitlistCandidates | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly canCreate = () => this.auth.hasPermission('agenda.create') && !this.auth.delegatedAccess();
  private idempotencyKey = crypto.randomUUID();

  constructor() {
    effect(() => {
      this.version();
      this.load(this.appointmentId());
    });
  }

  private load(id: number): void {
    this.api.waitlistCandidates(id).subscribe({ next: d => this.data.set(d), error: () => this.data.set(null) });
  }

  book(e: WaitlistEntry): void {
    if (!confirm(`¿Agendar a ${e.client?.name ?? 'este cliente'} en este horario?`)) return;
    this.error.set(null);
    this.busy.set(true);
    const professionalId = e.professional?.id ?? this.professionalId();
    this.api.bookFromWaitlist(e.id, { start_at: this.startAt(), professional_id: professionalId }, this.idempotencyKey)
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: r => this.router.navigate(['/agenda/appointments', r.appointment.id]),
        error: err => {
          if (err?.error?.error !== 'idempotency_retry_required') this.idempotencyKey = crypto.randomUUID();
          this.error.set(appointmentErrorMessage(err));
          this.load(this.appointmentId());
        },
      });
  }
}
