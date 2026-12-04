import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService, WEEKDAYS } from '../../../services/agenda-branches.service';
import {
  AgendaCatalogService, AgendaProfessional, AgendaServiceItem, ServiceVariant, formatMinutes,
} from '../../../services/agenda-catalog.service';
import {
  AgendaAvailabilityService, Availability, AvailabilityDay, AvailabilitySlot, DAY_REASON_LABELS,
  availabilityErrorMessage,
} from '../../../services/agenda-availability.service';

/**
 * AGENDA-BOOKING-01: consulta de espacios libres. Solo muestra lo que calcula el servidor.
 * AGENDA-BOOKING-02: «Agendar» lleva al formulario de reserva con el horario elegido (la reserva la valida el servidor).
 */
@Component({
  selector: 'app-agenda-availability',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="space-y-1">
    <h1 class="page-title">Disponibilidad</h1>
    <p class="page-subtitle">Espacios libres por servicio, considerando horarios, ausencias, citas, apartados y recursos.</p>
  </header>

  @if (canBook()) {
    <p class="text-sm text-slate-600">Elige un horario y pulsa «Agendar» junto al profesional. El servidor vuelve a
      comprobar el horario al reservar.</p>
  }

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  <form class="card grid gap-4 sm:grid-cols-2 lg:grid-cols-3" (ngSubmit)="search()">
    <div>
      <label class="form-label" for="a-branch">Sucursal *</label>
      <select id="a-branch" name="branch" class="form-control" [(ngModel)]="branchId" (ngModelChange)="onBranch()">
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="a-service">Servicio *</label>
      <select id="a-service" name="service" class="form-control" [(ngModel)]="serviceId" (ngModelChange)="onService()">
        <option [ngValue]="null">Elige un servicio</option>
        @for (s of branchServices(); track s.id) { <option [ngValue]="s.id">{{ s.name }} ({{ minutes(s.duration_minutes) }})</option> }
      </select>
    </div>
    @if (variants().length) {
      <div>
        <label class="form-label" for="a-variant">Variante</label>
        <select id="a-variant" name="variant" class="form-control" [(ngModel)]="variantId">
          <option [ngValue]="null">Servicio base</option>
          @for (v of variants(); track v.id) { <option [ngValue]="v.id">{{ v.name }} ({{ minutes(v.duration_minutes) }})</option> }
        </select>
      </div>
    }
    <div>
      <label class="form-label" for="a-pro">Profesional</label>
      <select id="a-pro" name="pro" class="form-control" [(ngModel)]="professionalId">
        <option [ngValue]="null">Cualquiera</option>
        @for (p of serviceProfessionals(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="a-from">Desde</label>
      <input id="a-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
      <p class="form-hint">Vacío = hoy en la sucursal.</p>
    </div>
    <div>
      <label class="form-label" for="a-days">Días</label>
      <select id="a-days" name="days" class="form-control" [(ngModel)]="days">
        <option [ngValue]="1">1 día</option><option [ngValue]="3">3 días</option><option [ngValue]="7">7 días</option>
        <option [ngValue]="14">14 días</option>
      </select>
    </div>
    <label class="inline-flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
      <input type="checkbox" name="policy" [(ngModel)]="applyPolicy" />
      Aplicar las <a routerLink="/agenda/settings/booking" class="font-semibold text-blue-700 underline">reglas de reserva</a>
      (anticipación mínima y días máximos)
    </label>
    <div class="flex items-end justify-end">
      <button type="submit" class="btn-primary" [disabled]="loading() || !branchId || !serviceId">
        {{ loading() ? 'Buscando…' : 'Ver disponibilidad' }}
      </button>
    </div>
  </form>

  @if (result(); as r) {
    <p class="text-sm text-slate-500">
      Horas locales de la sucursal ({{ r.timezone }}). Casillas cada {{ r.slot_interval_minutes }} min
      @if (r.buffer_before_minutes || r.buffer_after_minutes) {
        · se reservan {{ r.buffer_before_minutes }} min de preparación y {{ r.buffer_after_minutes }} min de limpieza
      }
      · {{ r.eligible_professionals }} profesional(es) elegible(s).
    </p>
    @for (d of r.days; track d.date) {
      <div class="card space-y-3">
        <h2 class="text-base font-semibold text-slate-900">{{ dayLabel(d) }}
          <span class="text-sm font-normal text-slate-500">· {{ d.slots.length }} horario(s)</span></h2>
        @if (d.slots.length) {
          <ul class="flex flex-wrap gap-2">
            @for (s of d.slots; track s.start_at) {
              <li>
                <button type="button" class="rounded-lg border px-3 py-1.5 text-sm font-medium"
                  [class]="isSelected(s) ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-blue-400'"
                  [attr.aria-pressed]="isSelected(s)" (click)="select(s)">
                  {{ s.start_local }}
                </button>
              </li>
            }
          </ul>
          @if (selectedIn(d); as s) {
            <div class="rounded-lg border border-slate-200 p-3">
              <p class="mb-2 text-sm font-medium text-slate-900">{{ s.start_local }} — quién está libre:</p>
              <ul class="divide-y divide-slate-100 text-sm">
                @for (p of s.professionals; track p.id) {
                  <li class="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span class="inline-flex items-center gap-2">
                      <span class="inline-block h-3 w-3 rounded-full" [style.background-color]="p.color" aria-hidden="true"></span>
                      {{ p.display_name }} · {{ s.start_local }}–{{ p.end_local }}
                    </span>
                    <span class="text-slate-600">{{ money(p.price, r.currency) }}
                      @if (p.deposit_amount !== '0.00') { · anticipo {{ money(p.deposit_amount, r.currency) }} }
                      @if (p.spots_left > 1) { · {{ p.spots_left }} lugares }
                      @if (canBook()) {
                        <a class="btn-primary ml-2 px-3 py-1 text-xs" [routerLink]="['/agenda/appointments/new']"
                          [queryParams]="bookParams(r, s, p.id)">Agendar</a>
                      }</span>
                  </li>
                }
              </ul>
            </div>
          }
        } @else {
          <p class="text-sm text-slate-500">{{ reasonLabel(d.reason) }}</p>
        }
      </div>
    }
  }
</section>
`,
})
export class AgendaAvailabilityComponent implements OnInit {
  private readonly api = inject(AgendaAvailabilityService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly branchesApi = inject(AgendaBranchesService);
  readonly auth = inject(AuthService);

  readonly branches = signal<AgendaBranch[]>([]);
  readonly branchServices = signal<AgendaServiceItem[]>([]);
  readonly serviceProfessionals = signal<AgendaProfessional[]>([]);
  readonly variants = signal<ServiceVariant[]>([]);
  readonly result = signal<Availability | null>(null);
  readonly selected = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly canBook = () => this.auth.hasPermission('agenda.create') && !this.auth.delegatedAccess();

  branchId: number | null = null;
  serviceId: number | null = null;
  variantId: number | null = null;
  professionalId: number | null = null;
  from = '';
  days = 7;
  applyPolicy = true;

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({
      next: b => { this.branches.set(b); this.branchId = b[0]?.id ?? null; this.onBranch(); },
      error: e => this.error.set(availabilityErrorMessage(e)),
    });
  }

  onBranch(): void {
    this.serviceId = null;
    this.resetService();
    if (!this.branchId) { this.branchServices.set([]); return; }
    this.catalog.listServices({ branchId: this.branchId }).subscribe({
      next: s => this.branchServices.set(s), error: e => this.error.set(availabilityErrorMessage(e)),
    });
  }

  onService(): void {
    this.resetService();
    if (!this.serviceId || !this.branchId) return;
    this.catalog.getService(this.serviceId).subscribe({
      next: s => this.variants.set((s.variants ?? []).filter(v => v.status === 'active')), error: () => undefined,
    });
    this.catalog.listProfessionals({ branchId: this.branchId, serviceId: this.serviceId }).subscribe({
      next: p => this.serviceProfessionals.set(p), error: () => undefined,
    });
  }

  search(): void {
    if (!this.branchId || !this.serviceId) return;
    this.loading.set(true);
    this.error.set(null);
    this.selected.set(null);
    this.api.availability({
      branchId: this.branchId, serviceId: this.serviceId, variantId: this.variantId, professionalId: this.professionalId,
      from: this.from || null, days: this.days, applyPolicy: this.applyPolicy,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: r => this.result.set(r),
      error: e => { this.result.set(null); this.error.set(availabilityErrorMessage(e)); },
    });
  }

  bookParams(r: Availability, s: AvailabilitySlot, professionalId: number): Record<string, string | number> {
    const params: Record<string, string | number> = {
      branch_id: r.branch_id, service_id: r.service_id, professional_id: professionalId, start_at: s.start_at,
    };
    if (r.variant_id) params['variant_id'] = r.variant_id;
    return params;
  }

  select(s: AvailabilitySlot): void { this.selected.set(this.selected() === s.start_at ? null : s.start_at); }
  isSelected(s: AvailabilitySlot): boolean { return this.selected() === s.start_at; }
  selectedIn(d: AvailabilityDay): AvailabilitySlot | undefined { return d.slots.find(s => s.start_at === this.selected()); }
  reasonLabel(reason: string | null): string { return (reason && DAY_REASON_LABELS[reason]) || 'Sin horarios libres.'; }
  minutes(value: number): string { return formatMinutes(value); }
  money(value: string, currency: string): string { return Number(value).toLocaleString('es-MX', { style: 'currency', currency }); }

  dayLabel(d: AvailabilityDay): string {
    const [y, m, day] = d.date.split('-');
    return `${WEEKDAYS[d.weekday]} ${day}/${m}/${y}`;
  }

  private resetService(): void {
    this.variantId = null;
    this.professionalId = null;
    this.variants.set([]);
    this.serviceProfessionals.set([]);
    this.result.set(null);
  }
}
