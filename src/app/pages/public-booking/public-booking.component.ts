import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { finalize } from 'rxjs';

import { PublicDepositComponent } from './public-deposit.component';
import {
  AgendaPublicService, PublicAvailability, PublicBookingResult, PublicBranch, PublicPage, PublicService,
  PUBLIC_STATUS_LABELS, addDays, dayLabel, priceLabel, publicDayReason, rangeLabel, publicErrorMessage, noticeLabel, renderTurnstile, todayIn,
} from '../../services/agenda-public.service';

type Slot = PublicAvailability['days'][number]['slots'][number];

/**
 * AGENDA-PUBLIC-01: portal público de reservas (sin sesión). Sucursal → servicio → profesional → horario → datos.
 * Los horarios, precios y el estado de la cita los decide el servidor con el mismo motor del panel.
 */
@Component({
  selector: 'app-public-booking',
  standalone: true,
  imports: [FormsModule, PublicDepositComponent],
  template: `
<main class="min-h-screen bg-slate-50 px-4 py-8">
  <div class="mx-auto w-full max-w-2xl space-y-5">
    @if (fatal()) {
      <section class="card space-y-2 p-8 text-center">
        <h1 class="text-xl font-semibold text-slate-900">Página no disponible</h1>
        <p class="text-sm text-slate-600">{{ fatal() }}</p>
      </section>
    } @else if (page(); as p) {
      <header class="space-y-1 text-center">
        <p class="text-sm font-semibold uppercase tracking-wide text-slate-500">{{ p.business_name }}</p>
        <h1 class="text-2xl font-bold text-slate-900">{{ p.headline || 'Reserva tu cita' }}</h1>
        @if (p.welcome_text) { <p class="whitespace-pre-line text-sm text-slate-600">{{ p.welcome_text }}</p> }
      </header>
      @if (!result() && p.branches.length) {
        <ol class="flex justify-center gap-2 text-xs font-semibold" aria-label="Pasos">
          @for (st of steps; track st.n) {
            <li class="flex items-center gap-1 rounded-full px-3 py-1"
              [class]="step() >= st.n ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'"
              [attr.aria-current]="step() === st.n ? 'step' : null">{{ st.n }}. {{ st.label }}</li>
          }
        </ol>
      }

      @if (result(); as r) {
        <section class="card space-y-3 p-6" role="status">
          <h2 class="text-lg font-semibold text-slate-900">
            {{ r.booking.status === 'confirmed' ? '¡Tu cita está confirmada!' : (r.booking.status === 'pending_payment' ? 'Tu horario está apartado' : '¡Recibimos tu reserva!') }}</h2>
          @if (r.booking.status === 'pending_confirmation') {
            <p class="text-sm text-slate-600">{{ p.business_name }} la confirmará pronto.</p>
          }
          <dl class="grid gap-1 text-sm text-slate-700">
            <div><dt class="inline font-semibold">Cuándo:</dt> <dd class="ml-1 inline">{{ label(r.booking.date_local) }}, {{ r.booking.start_local }}–{{ r.booking.end_local }}</dd></div>
            <div><dt class="inline font-semibold">Servicio:</dt> <dd class="ml-1 inline">{{ r.booking.service_name }}@if (r.booking.variant_name) { · {{ r.booking.variant_name }} }</dd></div>
            <div><dt class="inline font-semibold">Con:</dt> <dd class="ml-1 inline">{{ r.booking.professional.display_name }}</dd></div>
            <div><dt class="inline font-semibold">Dónde:</dt> <dd class="ml-1 inline">{{ r.booking.branch.name }}@if (r.booking.branch.address) { · {{ r.booking.branch.address }} }</dd></div>
            <div><dt class="inline font-semibold">Estado:</dt> <dd class="ml-1 inline">{{ statusLabel(r.booking.status) }}</dd></div>
          </dl>
          @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
          <app-public-deposit [payment]="r.booking.payment" [businessName]="p.business_name" [timezone]="r.booking.timezone"
            [busy]="paying()" (pay)="payDeposit()" (refresh)="refreshBooking()" />
          <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p class="font-semibold">Guarda este enlace privado para ver, cancelar o cambiar tu cita:</p>
            <p class="mt-1 break-all"><a class="underline" [href]="r.manage_url">{{ r.manage_url }}</a></p>
            <p class="mt-1 text-xs">No lo compartas: cualquiera con el enlace puede cancelar la cita.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-secondary" (click)="copy(r.manage_url)">Copiar enlace</button>
            <button type="button" class="btn-secondary" (click)="restart()">Hacer otra reserva</button>
          </div>
        </section>
      } @else {
        @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

        @if (!p.branches.length) {
          <section class="card p-6 text-sm text-slate-600">Por ahora no hay servicios disponibles para reservar en línea.</section>
        } @else {
          <section class="card space-y-4">
            @if (p.branches.length > 1) {
              <div>
                <label class="form-label" for="pb-branch">Sucursal</label>
                <select id="pb-branch" name="branch" class="form-control" [ngModel]="branchId()" (ngModelChange)="pickBranch($event)">
                  @for (b of p.branches; track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
                </select>
              </div>
            }
            @if (branch(); as b) {
              @if (b.address || b.phone) { <p class="text-xs text-slate-500">{{ b.address }}@if (b.address && b.phone) { · } {{ b.phone }}</p> }
              <div>
                <p class="form-label">Servicio</p>
                <div class="grid gap-2">
                  @for (s of b.services; track s.id) {
                    <button type="button" class="rounded-lg border px-3 py-2 text-left text-sm"
                      [class]="s.id === serviceId() ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'"
                      [attr.aria-pressed]="s.id === serviceId()" (click)="pickService(s)">
                      <span class="flex justify-between gap-2"><strong>{{ s.name }}</strong>
                        <span class="text-slate-600">{{ s.duration_minutes }} min @if (s.price !== undefined) { · {{ range(s.price, s.price_max, s.currency) }} }</span></span>
                      @if (s.description) { <span class="block text-xs text-slate-500">{{ s.description }}</span> }
                      @if (s.deposit_amount && s.deposit_amount_max !== '0.00') { <span class="block text-xs text-slate-500">Anticipo: {{ range(s.deposit_amount, s.deposit_amount_max, s.currency) }}</span> }
                    </button>
                  }
                </div>
              </div>
              @if (service(); as s) {
                @if (s.variants.length) {
                  <div>
                    <label class="form-label" for="pb-variant">Opción</label>
                    <select id="pb-variant" name="variant" class="form-control" [ngModel]="variantId()" (ngModelChange)="pickVariant($event)">
                      <option [ngValue]="null">Estándar</option>
                      @for (v of s.variants; track v.id) {
                        <option [ngValue]="v.id">{{ v.name }} · {{ v.duration_minutes }} min @if (v.price !== undefined) { · {{ price(v.price, s.currency) }} }</option>
                      }
                    </select>
                  </div>
                }
                <div>
                  <label class="form-label" for="pb-pro">Profesional</label>
                  <select id="pb-pro" name="pro" class="form-control" [ngModel]="professionalId()" (ngModelChange)="pickProfessional($event)">
                    <option [ngValue]="null">Cualquiera disponible</option>
                    @for (pr of s.professionals; track pr.id) { <option [ngValue]="pr.id">{{ pr.display_name }}</option> }
                  </select>
                </div>
              }
            }
          </section>

          @if (service()) {
            <section class="card space-y-3">
              <div class="flex items-center justify-between gap-2">
                <button type="button" class="btn-secondary" [disabled]="from() <= today()" (click)="shift(-1)" aria-label="Semana anterior">←</button>
                <h2 class="text-base font-semibold text-slate-900">Elige tu horario</h2>
                <button type="button" class="btn-secondary" [disabled]="!canGoForward()" (click)="shift(1)" aria-label="Semana siguiente">→</button>
              </div>
              @if (loadingSlots()) {
                <p class="text-sm text-slate-500" aria-busy="true">Buscando horarios…</p>
              } @else if (availability(); as a) {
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
                          [attr.aria-pressed]="sl.start_at === slot()?.start_at" (click)="pickSlot(sl, d.date)">{{ sl.start_local }}</button>
                      }
                    </div>
                  } @else {
                    <p class="text-sm text-slate-500" role="tabpanel">{{ reason(d.reason) }}</p>
                  }
                }
                <p class="text-xs text-slate-500">Horarios en hora local de la sucursal ({{ a.timezone }}).</p>
              }
            </section>
          }

          @if (slot(); as sl) {
            <form #details class="card scroll-mt-4 space-y-3" (ngSubmit)="submit()">
              <h2 class="text-base font-semibold text-slate-900">Tus datos</h2>
              <p class="text-sm text-slate-600">{{ label(selectedDate()) }} a las {{ sl.start_local }}
                @if (sl.professionals.length === 1 || professionalId()) { con {{ chosenProfessional(sl) }} }
                @if (chosenPrice(sl); as cp) { · {{ cp }} }</p>
              <div class="grid gap-3 sm:grid-cols-2">
                <div><label class="form-label" for="pb-first">Nombre *</label>
                  <input id="pb-first" name="first" class="form-control" maxlength="100" autocomplete="given-name" required [(ngModel)]="form.first_name" /></div>
                <div><label class="form-label" for="pb-last">Apellidos</label>
                  <input id="pb-last" name="last" class="form-control" maxlength="150" autocomplete="family-name" [(ngModel)]="form.last_name" /></div>
                <div><label class="form-label" for="pb-phone">Teléfono *</label>
                  <input id="pb-phone" name="phone" type="tel" class="form-control" maxlength="30" autocomplete="tel" required [(ngModel)]="form.phone" /></div>
                <div><label class="form-label" for="pb-email">Correo *</label>
                  <input id="pb-email" name="email" type="email" class="form-control" maxlength="180" autocomplete="email" required [(ngModel)]="form.email" /></div>
                <div class="sm:col-span-2"><label class="form-label" for="pb-notes">Comentarios</label>
                  <textarea id="pb-notes" name="notes" rows="2" maxlength="500" class="form-control" [(ngModel)]="form.notes"></textarea></div>
              </div>
              <!-- Campo trampa para bots: las personas no lo ven. -->
              <div class="hidden" aria-hidden="true"><label for="pb-company">Empresa</label>
                <input id="pb-company" name="company_url" tabindex="-1" autocomplete="off" [(ngModel)]="form.company_url" /></div>
              <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <p><strong>Cancelaciones y cambios:</strong> puedes cancelar o cambiar tu cita en línea hasta
                  {{ noticeLabel(p.policy.cancel_notice_minutes) }}@if (p.policy.max_online_reschedules > 0) {; cambios en línea permitidos:
                  {{ p.policy.max_online_reschedules }}} @else {; los cambios de horario se hacen con el negocio}.</p>
                @if (p.policy.text) {
                  <details><summary class="cursor-pointer font-semibold text-blue-700">Política de {{ p.business_name }}</summary>
                    <p class="mt-1 whitespace-pre-line">{{ p.policy.text }}</p></details>
                }
                @if (p.privacy.text) {
                  <details><summary class="cursor-pointer font-semibold text-blue-700">Aviso de privacidad de {{ p.business_name }}</summary>
                    <p class="mt-1 max-h-64 overflow-y-auto whitespace-pre-line">{{ p.privacy.text }}</p></details>
                }
                <label class="flex items-start gap-2">
                  <input id="pb-terms" type="checkbox" name="accept_terms" class="mt-1 h-5 w-5 shrink-0" [(ngModel)]="form.accept_terms" />
                  <span>Acepto la política de cancelación y el
                    @if (p.privacy.url) { <a class="font-semibold text-blue-700 underline" [href]="p.privacy.url" target="_blank" rel="noopener noreferrer">aviso de privacidad</a> }
                    @else { aviso de privacidad } de {{ p.business_name }}, responsable de mis datos. *</span>
                </label>
                @if (p.notifications?.whatsapp) {
                  <label class="flex items-start gap-2">
                    <input id="pb-whatsapp" type="checkbox" name="whatsapp_opt_in" class="mt-1 h-5 w-5 shrink-0" [(ngModel)]="form.whatsapp_opt_in" />
                    <span>Quiero recibir la confirmación y recordatorios de esta cita por WhatsApp (opcional).</span>
                  </label>
                }
                @if (p.notifications?.mail) {
                  <p class="text-xs text-slate-500">Te enviaremos la confirmación y un recordatorio a tu correo.</p>
                }
              </div>
              <div #turnstile></div>
              <div class="sticky bottom-0 -mx-4 -mb-4 flex justify-end border-t border-slate-200 bg-white/95 px-4 py-3 sm:static sm:m-0 sm:border-0 sm:bg-transparent sm:p-0">
                <button type="submit" class="btn-primary w-full sm:w-auto" [disabled]="sending() || !formReady()">{{ sending() ? 'Reservando…' : 'Reservar' }}</button>
              </div>
            </form>
          }
        }
      }
      <p class="text-center text-xs text-slate-400">Reservas con EasiAcc Agenda</p>
    } @else {
      <p class="text-center text-sm text-slate-500" aria-busy="true">Cargando…</p>
    }
  </div>
</main>
`,
})
export class PublicBookingComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AgendaPublicService);
  private readonly turnstileEl = viewChild<ElementRef<HTMLElement>>('turnstile');
  private readonly detailsEl = viewChild<ElementRef<HTMLElement>>('details');
  private readonly title = inject(Title);
  readonly steps = [{ n: 1, label: 'Servicio' }, { n: 2, label: 'Horario' }, { n: 3, label: 'Tus datos' }];
  readonly dayShown = signal('');

  readonly page = signal<PublicPage | null>(null);
  readonly fatal = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly branchId = signal<number | null>(null);
  readonly serviceId = signal<number | null>(null);
  readonly variantId = signal<number | null>(null);
  readonly professionalId = signal<number | null>(null);
  readonly from = signal('');
  readonly availability = signal<PublicAvailability | null>(null);
  readonly loadingSlots = signal(false);
  readonly slot = signal<Slot | null>(null);
  readonly selectedDate = signal('');
  readonly sending = signal(false);
  readonly result = signal<PublicBookingResult | null>(null);
  readonly paying = signal(false);
  readonly turnstileToken = signal('');
  form = { first_name: '', last_name: '', phone: '', email: '', notes: '', company_url: '', accept_terms: false,
    whatsapp_opt_in: false };
  private slug = '';
  private idemKey = crypto.randomUUID();
  private turnstileDrawn = false;

  readonly branch = computed<PublicBranch | null>(() =>
    this.page()?.branches.find(b => b.id === this.branchId()) ?? null);
  readonly service = computed<PublicService | null>(() =>
    this.branch()?.services.find(s => s.id === this.serviceId()) ?? null);
  readonly today = computed(() => todayIn(this.branch()?.timezone ?? 'America/Mexico_City'));
  readonly days = computed(() => this.page()?.max_days_per_query ?? 7);
  readonly step = computed(() => this.slot() ? 3 : this.service() ? 2 : 1);
  readonly shownDay = computed(() => this.availability()?.days.find(d => d.date === this.dayShown()) ?? null);

  ngOnInit(): void {
    this.slug = this.route.snapshot.paramMap.get('slug') ?? '';
    this.api.page(this.slug).subscribe({
      next: p => {
        this.page.set(p);
        this.title.setTitle(`Reservar · ${p.business_name}`);
        if (p.branches.length) this.pickBranch(p.branches[0].id);
      },
      error: e => this.fatal.set(publicErrorMessage(e)),
    });
  }

  pickBranch(id: number): void {
    this.branchId.set(id);
    this.from.set(this.today());
    const services = this.branch()?.services ?? [];
    if (services.length === 1) this.pickService(services[0]); else this.resetService();
  }

  private resetService(): void {
    this.serviceId.set(null);
    this.variantId.set(null);
    this.professionalId.set(null);
    this.availability.set(null);
    this.slot.set(null);
  }

  pickService(s: PublicService): void {
    this.serviceId.set(s.id);
    this.variantId.set(null);
    this.professionalId.set(s.professionals.length === 1 ? s.professionals[0].id : null);
    this.load();
  }

  pickVariant(id: number | null): void { this.variantId.set(id); this.load(); }
  pickProfessional(id: number | null): void { this.professionalId.set(id); this.load(); }

  shift(direction: number): void {
    const next = addDays(this.from(), direction * this.days());
    this.from.set(next < this.today() ? this.today() : next);
    this.load();
  }

  canGoForward(): boolean {
    const max = addDays(this.today(), this.page()?.max_advance_days ?? 60);
    return addDays(this.from(), this.days()) <= max;
  }

  private load(): void {
    const branchId = this.branchId(), serviceId = this.serviceId();
    if (!branchId || !serviceId) return;
    this.slot.set(null);
    this.error.set(null);
    this.loadingSlots.set(true);
    this.api.availability(this.slug, { branchId, serviceId, variantId: this.variantId(),
      professionalId: this.professionalId(), from: this.from(), days: this.days() })
      .pipe(finalize(() => this.loadingSlots.set(false))).subscribe({
        next: a => {
          this.availability.set(a);
          this.dayShown.set((a.days.find(d => d.slots.length) ?? a.days[0])?.date ?? '');
        },
        error: e => { this.availability.set(null); this.error.set(publicErrorMessage(e)); },
      });
  }

  pickSlot(sl: Slot, date: string): void {
    this.slot.set(sl);
    this.selectedDate.set(date);
    setTimeout(() => this.detailsEl()?.nativeElement.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
    const key = this.page()?.turnstile_site_key;
    if (key && !this.turnstileDrawn) {
      this.turnstileDrawn = true;
      setTimeout(() => {
        const el = this.turnstileEl()?.nativeElement;
        if (el) renderTurnstile(el, key, t => this.turnstileToken.set(t));
      });
    }
  }

  formReady(): boolean {
    const f = this.form;
    const captcha = !this.page()?.turnstile_site_key || !!this.turnstileToken();
    return !!f.first_name.trim() && !!f.phone.trim() && !!f.email.trim() && f.accept_terms && captcha;
  }

  submit(): void {
    const p = this.page(), sl = this.slot();
    if (!p || !sl || !this.formReady()) return;
    const f = this.form;
    this.sending.set(true);
    this.error.set(null);
    this.api.book(this.slug, {
      branch_id: this.branchId()!, service_id: this.serviceId()!, start_at: sl.start_at,
      ...(this.variantId() ? { variant_id: this.variantId()! } : {}),
      ...(this.professionalId() ? { professional_id: this.professionalId()! } : {}),
      client: { first_name: f.first_name.trim(), phone: f.phone.trim(), email: f.email.trim(),
        ...(f.last_name.trim() ? { last_name: f.last_name.trim() } : {}) },
      ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      form_token: p.form_token, accept_terms: true,
      ...(f.whatsapp_opt_in && p.notifications?.whatsapp ? { whatsapp_opt_in: true } : {}),
      ...(this.turnstileToken() ? { turnstile_token: this.turnstileToken() } : {}),
      ...(f.company_url ? { company_url: f.company_url } : {}),
    }, this.idemKey).pipe(finalize(() => this.sending.set(false))).subscribe({
      next: r => { this.result.set(r); window.scrollTo?.({ top: 0 }); },
      error: e => {
        this.error.set(publicErrorMessage(e));
        if (e?.error?.error === 'slot_unavailable') { this.idemKey = crypto.randomUUID(); this.load(); }
      },
    });
  }

  restart(): void {
    this.result.set(null);
    this.idemKey = crypto.randomUUID();
    this.form = { ...this.form, notes: '' };
    this.load();
  }

  /** AGENDA-PAYMENTS-01: pide el enlace del anticipo (si no llegó con la reserva) y lo abre en otra pestaña. */
  payDeposit(): void {
    const r = this.result();
    if (!r) return;
    const tab = window.open('', '_blank');  // se abre en el clic para que el navegador no la bloquee
    this.paying.set(true);
    this.error.set(null);
    this.api.pay(r.manage_token).pipe(finalize(() => this.paying.set(false))).subscribe({
      next: b => {
        this.result.set({ ...r, booking: b });
        if (b.payment?.checkout_url && tab) { tab.opener = null; tab.location.href = b.payment.checkout_url; } else tab?.close();
      },
      error: e => { tab?.close(); this.error.set(publicErrorMessage(e)); },
    });
  }

  refreshBooking(): void {
    const r = this.result();
    if (!r) return;
    this.paying.set(true);
    this.api.view(r.manage_token).pipe(finalize(() => this.paying.set(false))).subscribe({
      next: b => this.result.set({ ...r, booking: b }),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  copy(url: string): void { navigator.clipboard?.writeText(url).catch(() => undefined); }

  chosenProfessional(sl: Slot): string {
    const id = this.professionalId();
    return (id ? sl.professionals.find(p => p.id === id) : sl.professionals[0])?.display_name ?? '';
  }

  chosenPrice(sl: Slot): string {
    const id = this.professionalId();
    const pro = id ? sl.professionals.find(p => p.id === id) : sl.professionals[0];
    return priceLabel(pro?.price, this.availability()?.currency);
  }

  label(date: string): string { return date ? dayLabel(date) : ''; }
  noticeLabel(minutes: number): string { return noticeLabel(minutes); }
  price(amount: string | undefined, currency: string): string { return priceLabel(amount, currency); }
  range(min: string | undefined, max: string | undefined, currency: string): string { return rangeLabel(min, max, currency); }
  reason(code: string | null): string { return publicDayReason(code); }
  statusLabel(status: string): string { return PUBLIC_STATUS_LABELS[status] ?? status; }
}
