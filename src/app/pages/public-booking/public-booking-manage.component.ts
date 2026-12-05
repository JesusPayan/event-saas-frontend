import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import {
  AgendaPublicService, PublicAvailability, PublicBooking, PUBLIC_STATUS_LABELS, addDays, dayLabel, priceLabel,
  publicDayReason, publicErrorMessage, todayIn,
} from '../../services/agenda-public.service';

type Slot = PublicAvailability['days'][number]['slots'][number];
const DAYS = 7;

/**
 * AGENDA-PUBLIC-01: «Mi cita» por enlace privado (sin sesión). El token viaja en el #fragmento (no llega al servidor
 * web ni al encabezado Referer) y se envía en el cuerpo de cada petición. El servidor decide si se puede cancelar o
 * reprogramar (`can_cancel`, `can_reschedule`).
 */
@Component({
  selector: 'app-public-booking-manage',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<main class="min-h-screen bg-slate-50 px-4 py-8">
  <div class="mx-auto w-full max-w-xl space-y-5">
    @if (fatal()) {
      <section class="card space-y-2 p-8 text-center">
        <h1 class="text-xl font-semibold text-slate-900">Cita no encontrada</h1>
        <p class="text-sm text-slate-600">{{ fatal() }}</p>
      </section>
    } @else if (booking(); as b) {
      <header class="space-y-1 text-center">
        <p class="text-sm font-semibold uppercase tracking-wide text-slate-500">{{ b.business_name }}</p>
        <h1 class="text-2xl font-bold text-slate-900">{{ b.client_first_name ? 'Hola, ' + b.client_first_name : 'Tu cita' }}</h1>
      </header>

      @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
      @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

      <section class="card space-y-2 text-sm text-slate-700">
        <p><span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="badge(b.status)">{{ statusLabel(b.status) }}</span></p>
        <p><strong>{{ label(b.date_local) }}</strong>, {{ b.start_local }}–{{ b.end_local }} <span class="text-xs text-slate-500">({{ b.timezone }})</span></p>
        <p>{{ b.service_name }}@if (b.variant_name) { · {{ b.variant_name }} } · {{ b.duration_minutes }} min</p>
        <p>Con {{ b.professional.display_name }}</p>
        <p>{{ b.branch.name }}@if (b.branch.address) { · {{ b.branch.address }} }</p>
        @if (b.branch.phone) { <p>Teléfono: <a class="underline" [href]="'tel:' + b.branch.phone">{{ b.branch.phone }}</a></p> }
        @if (b.price) { <p>Precio: {{ money(b.price, b.currency) }}@if (b.deposit_amount && b.deposit_amount !== '0.00') { · Anticipo {{ money(b.deposit_amount, b.currency) }} }</p> }
        @if (b.can_cancel) {
          <p class="text-xs text-slate-500">Puedes cancelar o cambiar tu cita en línea hasta el {{ until(b) }}</p>
        } @else if (b.status !== 'canceled') {
          <p class="text-xs text-slate-500">Para cambios, comunícate con {{ b.business_name }}.</p>
        }
      </section>

      @if (b.can_reschedule) {
        <section class="card space-y-3">
          <div class="flex items-center justify-between gap-2">
            <button type="button" class="btn-secondary" [disabled]="from() <= today()" (click)="shift(-1)" aria-label="Semana anterior">←</button>
            <h2 class="text-base font-semibold text-slate-900">Cambiar horario</h2>
            <button type="button" class="btn-secondary" (click)="shift(1)" aria-label="Semana siguiente">→</button>
          </div>
          @if (!availability() && !loading()) {
            <button type="button" class="btn-secondary w-full" (click)="load()">Ver horarios disponibles</button>
          }
          @if (loading()) { <p class="text-sm text-slate-500" aria-busy="true">Buscando horarios…</p> }
          @if (availability(); as a) {
            @for (d of a.days; track d.date) {
              <div>
                <p class="text-sm font-semibold text-slate-800">{{ label(d.date) }}</p>
                @if (d.slots.length) {
                  <div class="mt-1 flex flex-wrap gap-2">
                    @for (sl of d.slots; track sl.start_at) {
                      <button type="button" class="rounded-md border px-3 py-1 text-sm"
                        [class]="sl.start_at === slot()?.start_at ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'"
                        [attr.aria-pressed]="sl.start_at === slot()?.start_at" (click)="slot.set(sl)">{{ sl.start_local }}</button>
                    }
                  </div>
                } @else { <p class="text-xs text-slate-500">{{ reason(d.reason) }}</p> }
              </div>
            }
            @if (slot(); as sl) {
              <div class="flex justify-end">
                <button type="button" class="btn-primary" [disabled]="busy()" (click)="reschedule(sl)">Cambiar a las {{ sl.start_local }}</button>
              </div>
            }
          }
        </section>
      }

      @if (b.can_cancel) {
        <section class="card space-y-3">
          <h2 class="text-base font-semibold text-slate-900">Cancelar la cita</h2>
          <div>
            <label class="form-label" for="pm-reason">Motivo (opcional)</label>
            <input id="pm-reason" name="reason" class="form-control" maxlength="300" [(ngModel)]="reason_" />
          </div>
          <div class="flex justify-end">
            <button type="button" class="btn-secondary" [disabled]="busy()" (click)="cancel()">Cancelar mi cita</button>
          </div>
        </section>
      }

      @if (b.booking_page_slug) {
        <p class="text-center text-sm"><a class="font-semibold text-blue-700 underline" [routerLink]="['/reservar', b.booking_page_slug]">Hacer otra reserva</a></p>
      }
      <p class="text-center text-xs text-slate-400">Reservas con EasiAcc Agenda</p>
    } @else {
      <p class="text-center text-sm text-slate-500" aria-busy="true">Cargando…</p>
    }
  </div>
</main>
`,
})
export class PublicBookingManageComponent implements OnInit {
  private readonly api = inject(AgendaPublicService);

  readonly booking = signal<PublicBooking | null>(null);
  readonly fatal = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly availability = signal<PublicAvailability | null>(null);
  readonly slot = signal<Slot | null>(null);
  readonly from = signal('');
  reason_ = '';
  private token = '';

  ngOnInit(): void {
    this.token = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (!this.token) { this.fatal.set('El enlace está incompleto. Ábrelo tal como lo recibiste.'); return; }
    this.api.view(this.token).subscribe({
      next: b => { this.booking.set(b); this.from.set(this.today()); },
      error: e => this.fatal.set(publicErrorMessage(e)),
    });
  }

  today(): string { return todayIn(this.booking()?.timezone ?? 'America/Mexico_City'); }

  shift(direction: number): void {
    const next = addDays(this.from(), direction * DAYS);
    this.from.set(next < this.today() ? this.today() : next);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.slot.set(null);
    this.error.set(null);
    this.api.manageAvailability(this.token, this.from(), DAYS).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: a => this.availability.set(a),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  reschedule(sl: Slot): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.reschedule(this.token, sl.start_at).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => { this.booking.set(b); this.availability.set(null); this.slot.set(null); this.notice.set('Tu cita se cambió.'); },
      error: e => { this.error.set(publicErrorMessage(e)); if (e?.error?.error === 'slot_unavailable') this.load(); },
    });
  }

  cancel(): void {
    if (!confirm('¿Cancelar tu cita?')) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.cancel(this.token, this.reason_.trim() || undefined).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => { this.booking.set(b); this.availability.set(null); this.notice.set('Tu cita se canceló.'); },
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  until(b: PublicBooking): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: b.timezone })
      .format(new Date(b.self_service_until));
  }

  label(date: string): string { return dayLabel(date); }
  money(amount: string | undefined, currency: string | undefined): string { return priceLabel(amount, currency); }
  reason(code: string | null): string { return publicDayReason(code); }
  statusLabel(status: string): string { return PUBLIC_STATUS_LABELS[status] ?? status; }
  badge(status: string): string {
    if (status === 'confirmed') return 'bg-emerald-100 text-emerald-800';
    if (status === 'canceled' || status === 'expired') return 'bg-rose-100 text-rose-800';
    return 'bg-amber-100 text-amber-800';
  }
}
