import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaCatalogService, AgendaProfessional, AgendaServiceItem } from '../../../services/agenda-catalog.service';
import {
  AgendaCommissionsService, CommissionCurrency, CommissionList, CommissionRateType, CommissionRule,
  CommissionSettlement, CommissionTotal, commissionErrorMessage,
} from '../../../services/agenda-commissions.service';
import { money } from '../appointments/agenda-appointment-format';

type Tab = 'pending' | 'rules' | 'settlements';

function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function firstOfMonth(): string {
  return `${isoToday().slice(0, 8)}01`;
}

/**
 * AGENDA-COMMISSIONS-01: comisiones de profesionales. Reglas (porcentaje o monto fijo por profesional y/o servicio),
 * comisiones pendientes (generadas y congeladas por el servidor al completar la cita) y liquidaciones (pagos al
 * profesional, anulables con motivo). El frontend nunca calcula montos.
 */
@Component({
  selector: 'app-agenda-commissions',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header>
    <h1 class="page-title">Comisiones</h1>
    <p class="page-subtitle">Lo que gana cada profesional por cita completada y sus pagos. Se calcula sobre el precio fijado al reservar.</p>
  </header>

  <div role="tablist" aria-label="Secciones de comisiones" class="flex flex-wrap gap-2">
    @for (t of tabs; track t.key) {
      <button type="button" role="tab" [attr.aria-selected]="tab() === t.key"
              [class]="tab() === t.key ? 'btn-primary' : 'btn-secondary'" (click)="select(t.key)">{{ t.label }}</button>
    }
  </div>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @switch (tab()) {
    @case ('pending') {
      <form class="card grid gap-3 sm:grid-cols-4" (ngSubmit)="loadPending()">
        <div>
          <label class="form-label" for="cm-pro">Profesional</label>
          <select id="cm-pro" name="pro" class="form-control" [(ngModel)]="proId">
            <option [ngValue]="null">Todos</option>
            @for (p of pros(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="cm-from">Desde</label>
          <input id="cm-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
        </div>
        <div>
          <label class="form-label" for="cm-to">Hasta</label>
          <input id="cm-to" name="to" type="date" class="form-control" [(ngModel)]="to" />
        </div>
        <div class="flex items-end"><button type="submit" class="btn-primary w-full" [disabled]="busy()">Consultar</button></div>
      </form>

      @if (pending(); as l) {
        <div class="card space-y-3">
          <h2 class="text-base font-semibold text-slate-900">Pendientes de pago</h2>
          @if (l.totals.length) {
            <ul class="divide-y divide-slate-100 text-sm">
              @for (t of l.totals; track t.professional.id + t.currency) {
                <li class="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><strong>{{ t.professional.name }}</strong> · {{ t.count }} {{ t.count === 1 ? 'cita' : 'citas' }}</span>
                  <span class="flex items-center gap-3">
                    <strong class="text-base">{{ fmt(t.amount, t.currency) }}</strong>
                    @if (canWrite()) {
                      <button type="button" class="btn-secondary" [disabled]="busy()" (click)="settle(t)">Liquidar hasta {{ to || today }}</button>
                    }
                  </span>
                </li>
              }
            </ul>
          } @else {
            <p class="text-sm text-slate-500">Sin comisiones pendientes en el periodo.</p>
          }
          @if (canWrite()) {
            <p class="text-xs text-slate-500">
              Las comisiones se generan al completar una cita. Si creaste una regla después,
              <button type="button" class="font-semibold text-blue-700 underline" [disabled]="busy()" (click)="sync()">genera las que falten del periodo</button>.
            </p>
          }
        </div>

        @if (l.items.length) {
          <div class="card overflow-x-auto p-0">
            <table class="min-w-full text-sm">
              <caption class="sr-only">Comisiones pendientes</caption>
              <thead class="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr><th class="px-4 py-2">Fecha</th><th class="px-4 py-2">Profesional</th><th class="px-4 py-2">Servicio</th>
                  <th class="px-4 py-2">Tasa</th><th class="px-4 py-2 text-right">Precio</th><th class="px-4 py-2 text-right">Comisión</th></tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (c of l.items; track c.id) {
                  <tr>
                    <td class="px-4 py-2"><a class="text-blue-700 underline" [routerLink]="['/agenda/appointments', c.appointment_id]">{{ c.service_date }}</a></td>
                    <td class="px-4 py-2">{{ c.professional.name }}</td>
                    <td class="px-4 py-2">{{ c.service_name }}</td>
                    <td class="px-4 py-2">{{ rateLabel(c.rate_type, c.rate_value, c.currency) }}</td>
                    <td class="px-4 py-2 text-right">{{ fmt(c.base_amount, c.currency) }}</td>
                    <td class="px-4 py-2 text-right font-semibold">{{ fmt(c.amount, c.currency) }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (l.more) { <p class="px-4 py-2 text-xs text-slate-500">Se muestran las 500 más recientes; los totales sí incluyen todas.</p> }
          </div>
        }
      }
    }

    @case ('rules') {
      @if (canWrite()) {
        <form class="card grid gap-3 sm:grid-cols-6" (ngSubmit)="saveRule()" aria-labelledby="cm-rule-title">
          <h2 id="cm-rule-title" class="text-base font-semibold text-slate-900 sm:col-span-6">{{ editing() ? 'Editar regla' : 'Nueva regla' }}</h2>
          <div class="sm:col-span-2">
            <label class="form-label" for="r-pro">Profesional</label>
            <select id="r-pro" name="rpro" class="form-control" [(ngModel)]="rPro" [disabled]="!!editing()">
              <option [ngValue]="null">Todos</option>
              @for (p of pros(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="form-label" for="r-svc">Servicio</label>
            <select id="r-svc" name="rsvc" class="form-control" [(ngModel)]="rSvc" [disabled]="!!editing()">
              <option [ngValue]="null">Todos</option>
              @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
            </select>
          </div>
          <div>
            <label class="form-label" for="r-type">Tipo</label>
            <select id="r-type" name="rtype" class="form-control" [(ngModel)]="rType">
              <option value="percent">Porcentaje</option>
              <option value="fixed">Monto fijo</option>
            </select>
          </div>
          <div>
            <label class="form-label" for="r-val">{{ rType === 'percent' ? '%' : 'Monto' }}</label>
            <input id="r-val" name="rval" class="form-control" inputmode="decimal" required [(ngModel)]="rValue" />
          </div>
          @if (rType === 'fixed') {
            <div>
              <label class="form-label" for="r-cur">Moneda</label>
              <select id="r-cur" name="rcur" class="form-control" [(ngModel)]="rCurrency">
                <option value="MXN">MXN</option>
                <option value="USD">USD</option>
              </select>
            </div>
          }
          <div class="flex items-end gap-2 sm:col-span-6">
            <button type="submit" class="btn-primary" [disabled]="busy() || !rValue">{{ editing() ? 'Guardar cambios' : 'Agregar regla' }}</button>
            @if (editing()) { <button type="button" class="btn-secondary" (click)="resetRule()">Cancelar</button> }
          </div>
          <p class="text-xs text-slate-500 sm:col-span-6">
            Se usa la regla más específica: profesional y servicio → profesional → servicio → general. Cambiar una regla
            no modifica comisiones ya generadas.
          </p>
        </form>
      }
      <div class="card">
        <ul class="divide-y divide-slate-100 text-sm">
          @for (r of rules(); track r.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2" [class.opacity-60]="r.status === 'inactive'">
              <span>
                <strong>{{ r.professional?.name || 'Todos los profesionales' }}</strong> ·
                {{ r.service?.name || 'todos los servicios' }} ·
                {{ rateLabel(r.rate_type, r.rate_value, r.currency) }}
                @if (r.status === 'inactive') { <span class="ml-1 rounded-full bg-slate-100 px-2 text-xs">Inactiva</span> }
              </span>
              @if (canWrite()) {
                <span class="flex gap-2">
                  <button type="button" class="btn-secondary" (click)="editRule(r)">Editar</button>
                  <button type="button" class="btn-secondary" [disabled]="busy()" (click)="toggleRule(r)">{{ r.status === 'active' ? 'Desactivar' : 'Activar' }}</button>
                </span>
              }
            </li>
          } @empty {
            <li class="py-2 text-slate-500">Sin reglas: no se generan comisiones.</li>
          }
        </ul>
      </div>
    }

    @case ('settlements') {
      <div class="card">
        <ul class="divide-y divide-slate-100 text-sm">
          @for (s of settlements(); track s.id) {
            <li class="space-y-2 py-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{{ s.professional.name }}</strong> · hasta {{ s.date_to }} · {{ s.items_count }} {{ s.items_count === 1 ? 'cita' : 'citas' }}
                  · <strong>{{ fmt(s.total, s.currency) }}</strong>
                  <span class="ml-1 rounded-full px-2 text-xs" [class]="s.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-slate-100'">{{ s.status === 'paid' ? 'Pagada' : 'Anulada' }}</span>
                </span>
                <span class="flex gap-2">
                  <button type="button" class="btn-secondary" (click)="toggleDetail(s)">{{ detail()?.id === s.id ? 'Ocultar' : 'Ver detalle' }}</button>
                  @if (canWrite() && s.status === 'paid') {
                    <button type="button" class="btn-secondary" [disabled]="busy()" (click)="voidSettlement(s)">Anular</button>
                  }
                </span>
              </div>
              <p class="text-xs text-slate-500">{{ s.created_at.slice(0, 10) }}@if (s.notes) { · {{ s.notes }} }@if (s.void_reason) { · Motivo de anulación: {{ s.void_reason }} }</p>
              @if (detail()?.id === s.id && detail()?.items; as items) {
                <ul class="rounded border border-slate-100 px-3 text-xs">
                  @for (c of items; track c.id) {
                    <li class="flex justify-between py-1"><span>{{ c.service_date }} · {{ c.service_name }}</span><span>{{ fmt(c.amount, c.currency) }}</span></li>
                  } @empty {
                    <li class="py-1 text-slate-500">Al anularla, sus comisiones regresaron a pendientes.</li>
                  }
                </ul>
              }
            </li>
          } @empty {
            <li class="py-2 text-slate-500">Aún no hay liquidaciones.</li>
          }
        </ul>
      </div>
    }
  }
</section>
`,
})
export class AgendaCommissionsComponent implements OnInit {
  private readonly api = inject(AgendaCommissionsService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly auth = inject(AuthService);

  readonly tabs: { key: Tab; label: string }[] = [
    { key: 'pending', label: 'Pendientes' }, { key: 'rules', label: 'Reglas' }, { key: 'settlements', label: 'Liquidaciones' },
  ];
  readonly tab = signal<Tab>('pending');
  readonly pros = signal<AgendaProfessional[]>([]);
  readonly services = signal<AgendaServiceItem[]>([]);
  readonly rules = signal<CommissionRule[]>([]);
  readonly pending = signal<CommissionList | null>(null);
  readonly settlements = signal<CommissionSettlement[]>([]);
  readonly detail = signal<CommissionSettlement | null>(null);
  readonly editing = signal<CommissionRule | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly busy = signal(false);
  readonly today = isoToday();

  proId: number | null = null;
  from = firstOfMonth();
  to = isoToday();
  rPro: number | null = null;
  rSvc: number | null = null;
  rType: CommissionRateType = 'percent';
  rValue = '';
  rCurrency: CommissionCurrency = 'MXN';

  /** Escribir requiere el permiso y no se ofrece con acceso delegado (solo lectura). */
  canWrite(): boolean {
    return this.auth.hasPermission('agenda.commissions.manage') && !this.auth.delegatedAccess();
  }

  ngOnInit(): void {
    this.catalog.listProfessionals({ includeInactive: true }).subscribe({ next: p => this.pros.set(p) });
    this.catalog.listServices({ includeInactive: true }).subscribe({ next: s => this.services.set(s) });
    this.loadPending();
  }

  select(tab: Tab): void {
    this.tab.set(tab);
    this.error.set(null);
    this.notice.set(null);
    if (tab === 'pending') this.loadPending();
    if (tab === 'rules') this.loadRules();
    if (tab === 'settlements') this.loadSettlements();
  }

  fmt(value: string, currency: string): string { return money(value, currency); }

  rateLabel(type: CommissionRateType, value: string, currency: string | null): string {
    return type === 'percent' ? `${Number(value)} %` : `${money(value, currency)} fijo`;
  }

  loadPending(): void {
    this.error.set(null);
    this.api.commissions({ status: 'pending', professionalId: this.proId, from: this.from, to: this.to })
      .subscribe({ next: l => this.pending.set(l), error: e => this.error.set(commissionErrorMessage(e)) });
  }

  loadRules(): void {
    this.api.rules().subscribe({ next: r => this.rules.set(r.items), error: e => this.error.set(commissionErrorMessage(e)) });
  }

  loadSettlements(): void {
    this.api.settlements().subscribe({ next: r => this.settlements.set(r.items), error: e => this.error.set(commissionErrorMessage(e)) });
  }

  private run<T>(obs: Observable<T>, ok: (r: T) => string, after: () => void): void {
    this.error.set(null);
    this.notice.set(null);
    this.busy.set(true);
    obs.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: r => { this.notice.set(ok(r)); after(); },
      error: e => this.error.set(commissionErrorMessage(e)),
    });
  }

  settle(t: CommissionTotal): void {
    const dateTo = this.to || this.today;
    if (!confirm(`¿Registrar el pago a ${t.professional.name} de sus comisiones pendientes en ${t.currency} hasta el ${dateTo}?`)) return;
    const notes = prompt('Nota del pago (opcional):') ?? '';
    this.run(this.api.settle({ professional_id: t.professional.id, currency: t.currency, date_to: dateTo, notes: notes.trim() || null }),
      s => `Liquidación registrada: ${money(s.total, s.currency)} a ${s.professional.name}.`, () => this.loadPending());
  }

  sync(): void {
    if (!this.from || !this.to) { this.error.set('Elige el periodo (desde y hasta).'); return; }
    this.run(this.api.sync(this.from, this.to),
      r => r.created ? `Se generaron ${r.created} comisiones.` : 'No faltaba ninguna comisión en el periodo.', () => this.loadPending());
  }

  editRule(r: CommissionRule): void {
    this.editing.set(r);
    this.rPro = r.professional?.id ?? null;
    this.rSvc = r.service?.id ?? null;
    this.rType = r.rate_type;
    this.rValue = r.rate_value;
    this.rCurrency = r.currency ?? 'MXN';
  }

  resetRule(): void {
    this.editing.set(null);
    this.rPro = null;
    this.rSvc = null;
    this.rType = 'percent';
    this.rValue = '';
    this.rCurrency = 'MXN';
  }

  saveRule(): void {
    const value = this.rValue.trim();
    const currency = this.rType === 'fixed' ? this.rCurrency : undefined;
    const current = this.editing();
    const obs = current
      ? this.api.updateRule(current.id, { rate_type: this.rType, rate_value: value, currency: currency ?? null })
      : this.api.createRule({ professional_id: this.rPro, service_id: this.rSvc, rate_type: this.rType, rate_value: value, ...(currency ? { currency } : {}) });
    this.run<CommissionRule>(obs, () => (current ? 'Regla actualizada.' : 'Regla agregada.'), () => { this.resetRule(); this.loadRules(); });
  }

  toggleRule(r: CommissionRule): void {
    const status = r.status === 'active' ? 'inactive' : 'active';
    this.run(this.api.updateRule(r.id, { status }), () => (status === 'active' ? 'Regla activada.' : 'Regla desactivada.'), () => this.loadRules());
  }

  toggleDetail(s: CommissionSettlement): void {
    if (this.detail()?.id === s.id) { this.detail.set(null); return; }
    this.api.settlement(s.id).subscribe({ next: d => this.detail.set(d), error: e => this.error.set(commissionErrorMessage(e)) });
  }

  voidSettlement(s: CommissionSettlement): void {
    const reason = prompt('Motivo de la anulación (las comisiones regresan a pendientes):');
    if (reason === null) return;
    this.run(this.api.voidSettlement(s.id, reason.trim()), () => 'Liquidación anulada.', () => { this.detail.set(null); this.loadSettlements(); });
  }
}
