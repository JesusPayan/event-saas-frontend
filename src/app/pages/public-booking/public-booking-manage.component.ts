import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { PublicDepositComponent } from './public-deposit.component';
import {
  AgendaPublicService, PublicAvailability, PublicBooking, PUBLIC_STATUS_LABELS, addDays, dayLabel, noticeLabel,
  priceLabel, publicDayReason, publicErrorMessage, todayIn,
} from '../../services/agenda-public.service';

type Slot = PublicAvailability['days'][number]['slots'][number];
const DAYS = 7;

/**
 * AGENDA-PUBLIC-01: «Mi cita» por enlace privado (sin sesión). El token viaja en el #fragmento (no llega al servidor
 * web ni al encabezado Referer) y se envía en el cuerpo de cada petición. El servidor decide si se puede cancelar o
 * reprogramar (`can_cancel`, `can_reschedule`). AGENDA-PUBLIC-02: muestra la política que el cliente aceptó (la que
 * rige su cita aunque el negocio la cambie después) y los cambios en línea que le quedan; la página no se indexa.
 */
@Component({
  selector: 'app-public-booking-manage',
  standalone: true,
  imports: [FormsModule, RouterLink, PublicDepositComponent],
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
          <p class="text-xs text-slate-500">Puedes {{ b.can_reschedule ? 'cancelar o cambiar' : 'cancelar' }} tu cita en línea hasta el {{ until(b) }}</p>
        } @else if (b.status !== 'canceled') {
          <p class="text-xs text-slate-500">Para cambios, comunícate con {{ b.business_name }}.</p>
        }
        @if (b.can_cancel && !b.can_reschedule && b.policy) {
          <p class="text-xs text-amber-700">{{ b.policy.max_online_reschedules ? 'Ya usaste los cambios de horario en línea que permite el negocio.' : 'Este negocio no permite cambiar el horario en línea.' }} Para otro cambio, comunícate con {{ b.business_name }}.</p>
        }
      </section>

      <app-public-deposit [payment]="b.payment" [businessName]="b.business_name" [timezone]="b.timezone" [busy]="busy()"
        (pay)="payDeposit()" (refresh)="refresh()" />

      @if (b.notifications?.whatsapp_available || b.notifications?.whatsapp_opt_in) {
        <section class="card space-y-2 text-sm text-slate-700" aria-labelledby="pm-notices">
          <h2 id="pm-notices" class="text-base font-semibold text-slate-900">Avisos por WhatsApp</h2>
          @if (b.notifications?.whatsapp_opt_in) {
            <p>Recibes la confirmación y los recordatorios de esta cita por WhatsApp.</p>
            <button type="button" class="btn-secondary min-h-11 w-full sm:w-auto" [disabled]="busy()" (click)="setWhatsapp(false)">Ya no quiero avisos por WhatsApp</button>
          } @else {
            <p>¿Quieres recibir los recordatorios de esta cita por WhatsApp?</p>
            <button type="button" class="btn-secondary min-h-11 w-full sm:w-auto" [disabled]="busy()" (click)="setWhatsapp(true)">Sí, avisarme por WhatsApp</button>
          }
        </section>
      }

      @if (b.policy; as pol) {
        <section class="card space-y-2 text-sm text-slate-700" aria-labelledby="pm-policy">
          <h2 id="pm-policy" class="text-base font-semibold text-slate-900">Política de tu cita</h2>
          <ul class="list-disc space-y-1 pl-5 text-sm">
            <li>Cambios y cancelaciones en línea hasta {{ noticeText(pol.cancel_notice_minutes) }}.</li>
            <li>{{ pol.max_online_reschedules ? 'Cambios de horario en línea: ' + pol.max_online_reschedules + ' (te quedan ' + b.reschedules_left + ').' : 'Sin cambios de horario en línea.' }}</li>
          </ul>
          @if (pol.text) {
            <details>
              <summary class="cursor-pointer py-1 font-medium text-slate-800">Política del negocio</summary>
              <p class="mt-1 whitespace-pre-line text-slate-600">{{ pol.text }}</p>
            </details>
          }
          @if (pol.privacy_url) {
            <p><a class="text-blue-700 underline" [href]="pol.privacy_url" target="_blank" rel="noopener noreferrer">Aviso de privacidad de {{ b.business_name }}</a></p>
          }
          @if (pol.accepted_at) { <p class="text-xs text-slate-500">La aceptaste el {{ when(pol.accepted_at, b.timezone) }} y rige tu cita aunque el negocio la cambie después.</p> }
        </section>
      }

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
            <div class="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Días">
              @for (d of a.days; track d.date) {
                <button type="button" role="tab" class="min-w-[4.5rem] shrink-0 snap-start rounded-lg border px-2 py-2 text-center text-sm"
                  [class]="d.date === dayShown() ? 'border-blue-600 bg-blue-600 text-white' : (d.slots.length ? 'border-slate-300 bg-white' : 'border-slate-200 bg-slate-100 text-slate-400')"
                  [attr.aria-selected]="d.date === dayShown()" (click)="dayShown.set(d.date)">
                  <span class="block font-semibold">{{ label(d.date) }}</span>
                  <span class="block text-xs">{{ d.slots.length ? d.slots.length + ' horarios' : 'Sin lugar' }}</span>
                </button>
              }
            </div>
            @if (shownDay(); as d) {
              @if (d.slots.length) {
                <div class="grid grid-cols-3 gap-2 sm:grid-cols-5" role="tabpanel">
                  @for (sl of d.slots; track sl.start_at) {
                    <button type="button" class="min-h-11 rounded-md border text-sm font-medium"
                      [class]="sl.start_at === slot()?.start_at ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'"
                      [attr.aria-pressed]="sl.start_at === slot()?.start_at" (click)="slot.set(sl)">{{ sl.start_local }}</button>
                  }
                </div>
              } @else { <p class="text-sm text-slate-500" role="tabpanel">{{ reason(d.reason) }}</p> }
            }
            @if (slot(); as sl) {
              <div class="flex justify-end">
                <button type="button" class="btn-primary min-h-11 w-full sm:w-auto" [disabled]="busy()" (click)="reschedule(sl)">Cambiar a las {{ sl.start_local }}</button>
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
            <button type="button" class="btn-secondary min-h-11 w-full sm:w-auto" [disabled]="busy()" (click)="cancel()">Cancelar mi cita</button>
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
export class PublicBookingManageComponent implements OnInit, OnDestroy {
  private readonly api = inject(AgendaPublicService);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  readonly booking = signal<PublicBooking | null>(null);
  readonly fatal = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly availability = signal<PublicAvailability | null>(null);
  readonly slot = signal<Slot | null>(null);
  readonly from = signal('');
  readonly dayShown = signal('');
  readonly shownDay = computed(() => this.availability()?.days.find(d => d.date === this.dayShown()) ?? null);
  reason_ = '';
  private token = '';

  ngOnInit(): void {
    // Enlace privado: que los buscadores no lo indexen (el servidor ya responde con X-Robots-Tag: noindex).
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.title.setTitle('Mi cita');
    this.token = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (!this.token) { this.fatal.set('El enlace está incompleto. Ábrelo tal como lo recibiste.'); return; }
    this.api.view(this.token).subscribe({
      next: b => { this.booking.set(b); this.from.set(this.today()); this.title.setTitle(`Mi cita · ${b.business_name}`); },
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
      next: a => {
        this.availability.set(a);
        this.dayShown.set((a.days.find(d => d.slots.length) ?? a.days[0])?.date ?? '');
      },
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  reschedule(sl: Slot): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.reschedule(this.token, sl.start_at).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => { this.booking.set(b); this.availability.set(null); this.slot.set(null); this.notice.set('Tu cita se cambió.'); },
      error: e => {
        this.error.set(publicErrorMessage(e));
        const code = e?.error?.error;
        if (code === 'slot_unavailable') this.load();
        if (code === 'reschedule_limit_reached' || code === 'self_service_closed') {
          this.availability.set(null);
          this.api.view(this.token).subscribe({ next: b => this.booking.set(b) });
        }
      },
    });
  }

  /** AGENDA-PAYMENTS-01: abre el pago del anticipo en otra pestaña (este enlace privado sigue abierto). */
  payDeposit(): void {
    const tab = window.open('', '_blank');  // se abre en el clic para que el navegador no la bloquee
    this.busy.set(true);
    this.error.set(null);
    this.api.pay(this.token).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => {
        this.booking.set(b);
        if (b.payment?.checkout_url && tab) { tab.opener = null; tab.location.href = b.payment.checkout_url; } else tab?.close();
      },
      error: e => { tab?.close(); this.error.set(publicErrorMessage(e)); },
    });
  }

  refresh(): void {
    this.busy.set(true);
    this.api.view(this.token).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => { this.booking.set(b); if (b.payment?.status === 'paid') this.notice.set('Recibimos tu anticipo.'); },
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  /** AGENDA-NOTIF-01: aceptar o retirar los avisos de esta cita por WhatsApp. */
  setWhatsapp(value: boolean): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.setWhatsapp(this.token, value).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: b => {
        this.booking.set(b);
        this.notice.set(value ? 'Listo: te avisaremos por WhatsApp.' : 'Listo: ya no te enviaremos avisos por WhatsApp.');
      },
      error: e => this.error.set(publicErrorMessage(e)),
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

  ngOnDestroy(): void { this.meta.removeTag("name='robots'"); }

  until(b: PublicBooking): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: b.timezone })
      .format(new Date(b.self_service_until));
  }

  when(iso: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(new Date(iso));
  }

  noticeText(minutes: number): string { return noticeLabel(minutes); }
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
