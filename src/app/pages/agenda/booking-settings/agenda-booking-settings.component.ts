import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAvailabilityService, BookingSettings, availabilityErrorMessage,
} from '../../../services/agenda-availability.service';

/** AGENDA-BOOKING-01: reglas de reserva por empresa (intervalo de casillas, anticipación mínima, días máximos). */
@Component({
  selector: 'app-agenda-booking-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header>
    <h1 class="page-title">Reglas de reserva</h1>
    <p class="page-subtitle">Cómo se ofrecen los horarios disponibles. Aplican a toda la empresa.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else {
    <form class="card space-y-5" (ngSubmit)="save()">
      <fieldset class="space-y-5" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Reglas de reserva</legend>
        <div>
          <label class="form-label" for="r-interval">Intervalo entre horarios</label>
          <select id="r-interval" name="interval" class="form-control max-w-xs" [(ngModel)]="form.slot_interval_minutes">
            @for (m of intervals; track m) { <option [ngValue]="m">Cada {{ m }} minutos</option> }
          </select>
          <p class="form-hint">Por ejemplo, cada 15 minutos ofrece 10:00, 10:15, 10:30…</p>
        </div>
        <div>
          <label class="form-label" for="r-min">Anticipación mínima (minutos)</label>
          <input id="r-min" name="min" type="number" min="0" max="43200" class="form-control max-w-xs" [(ngModel)]="form.min_advance_minutes" />
          <p class="form-hint">Tiempo mínimo entre ahora y el inicio de una cita (0 a 43,200 = 30 días).</p>
        </div>
        <div>
          <label class="form-label" for="r-max">Días máximos por adelantado</label>
          <input id="r-max" name="max" type="number" min="1" max="365" class="form-control max-w-xs" [(ngModel)]="form.max_advance_days" />
          <p class="form-hint">Hasta cuántos días en el futuro se ofrecen horarios (1 a 365).</p>
        </div>
      </fieldset>
      <p class="text-sm text-slate-500">En el panel, tu equipo puede consultar horarios sin estas reglas; nunca se ofrecen horas pasadas.</p>
      @if (canManage()) {
        <div class="flex justify-end"><button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar' }}</button></div>
      }
    </form>
  }
</section>
`,
})
export class AgendaBookingSettingsComponent implements OnInit {
  private readonly api = inject(AgendaAvailabilityService);
  private readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.settings.manage') && !this.auth.delegatedAccess());
  readonly intervals = [5, 10, 15, 20, 30, 45, 60, 90, 120];
  form: BookingSettings = { slot_interval_minutes: 15, min_advance_minutes: 60, max_advance_days: 60 };

  ngOnInit(): void {
    this.api.getBookingSettings().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: s => { this.form = { ...s }; },
      error: e => this.error.set(availabilityErrorMessage(e)),
    });
  }

  save(): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    this.api.saveBookingSettings({
      slot_interval_minutes: Number(this.form.slot_interval_minutes),
      min_advance_minutes: Number(this.form.min_advance_minutes),
      max_advance_days: Number(this.form.max_advance_days),
    }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: s => { this.form = { ...s }; this.message.set('Reglas guardadas.'); },
      error: e => this.error.set(availabilityErrorMessage(e)),
    });
  }
}
