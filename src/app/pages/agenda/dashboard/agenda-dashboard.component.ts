import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaProfessional } from '../../../services/agenda-catalog.service';
import { STATUS_LABELS, AppointmentStatus, appointmentErrorMessage, saveBlob } from '../../../services/agenda-appointments.service';
import {
  AgendaDashboard, AgendaDashboardService, DashboardDay, ExportFormat, DashboardFilters, KpiKey, KpiValue,
} from '../../../services/agenda-dashboard.service';
import { money } from '../appointments/agenda-appointment-format';

type Preset = 'today' | '7d' | '30d' | 'month' | 'last_month' | 'custom';

interface Tile { key: KpiKey; label: string; hint: string; rate?: boolean; }

const TILES: Tile[] = [
  { key: 'appointments', label: 'Citas agendadas', hint: 'Sin canceladas ni apartados vencidos' },
  { key: 'completed', label: 'Atendidas', hint: 'Citas marcadas como atendidas' },
  { key: 'occupancy', label: 'Ocupación', hint: 'Tiempo reservado / horario de trabajo', rate: true },
  { key: 'no_show_rate', label: 'Inasistencia', hint: 'No asistió / (atendidas + no asistió)', rate: true },
  { key: 'cancel_rate', label: 'Cancelación', hint: 'Canceladas / todas las citas', rate: true },
  { key: 'online', label: 'Reservadas en línea', hint: 'Desde tu página de reservas' },
  { key: 'new_clients', label: 'Clientes nuevos', hint: 'Primera visita atendida en el periodo' },
  { key: 'recurring_clients', label: 'Clientes recurrentes', hint: 'Atendidos que ya habían venido' },
];

/**
 * AGENDA-DASH-01: tablero de la agenda. Indicadores, ocupación y cobrado los calcula el servidor (mismas definiciones
 * que Finanzas); aquí solo se muestran y se comparan contra el periodo anterior de igual duración.
 */
@Component({
  selector: 'app-agenda-dashboard',
  host: { class: 'block' },
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<div class="space-y-6">
  <form class="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6" (ngSubmit)="load()" aria-label="Filtros del tablero">
    <div class="lg:col-span-2">
      <label class="form-label" for="db-preset">Periodo</label>
      <select id="db-preset" name="preset" class="form-control" [(ngModel)]="preset" (ngModelChange)="applyPreset()">
        <option value="today">Hoy</option>
        <option value="7d">Últimos 7 días</option>
        <option value="30d">Últimos 30 días</option>
        <option value="month">Este mes</option>
        <option value="last_month">Mes anterior</option>
        <option value="custom">Otro periodo</option>
      </select>
    </div>
    @if (preset === 'custom') {
      <div>
        <label class="form-label" for="db-from">Desde</label>
        <input id="db-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
      </div>
      <div>
        <label class="form-label" for="db-to">Hasta</label>
        <input id="db-to" name="to" type="date" class="form-control" [(ngModel)]="to" />
      </div>
    }
    <div>
      <label class="form-label" for="db-branch">Sucursal</label>
      <select id="db-branch" name="branch" class="form-control" [(ngModel)]="branchId">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="db-pro">Profesional</label>
      <select id="db-pro" name="pro" class="form-control" [(ngModel)]="professionalId">
        <option [ngValue]="null">Todos</option>
        @for (p of professionals(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
      </select>
    </div>
    <div class="flex items-end"><button type="submit" class="btn-primary w-full" [disabled]="loading()">Consultar</button></div>
  </form>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  @if (data(); as d) {
    <div class="card space-y-3" aria-labelledby="db-today">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="db-today" class="text-base font-semibold text-slate-900">Hoy</h2>
        <a routerLink="/agenda/calendar" class="text-sm font-semibold text-blue-700 underline">Abrir calendario</a>
      </div>
      <dl class="grid grid-cols-3 gap-3 text-sm">
        <div><dt class="form-label">Citas</dt><dd class="text-2xl font-bold text-slate-900">{{ d.today.appointments }}</dd></div>
        <div><dt class="form-label">Por confirmar (próximas)</dt>
          <dd class="text-2xl font-bold text-slate-900">{{ d.today.pending_confirmation }}</dd></div>
        <div><dt class="form-label">Cobros por revisar</dt>
          <dd class="text-2xl font-bold text-slate-900">
            @if (d.today.payments_to_review) { <a routerLink="/agenda/payments" class="underline">{{ d.today.payments_to_review }}</a> }
            @else { 0 }
          </dd></div>
      </dl>
      @if (d.today.next.length) {
        <ul class="divide-y divide-slate-100 text-sm">
          @for (n of d.today.next; track n.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><span class="font-semibold">{{ time(n.start_at, d.timezone) }}</span> ·
                <a [routerLink]="['/agenda/appointments', n.id]" class="font-semibold text-blue-700 underline">{{ n.client_name || 'Sin cliente' }}</a>
                <span class="text-slate-500"> · {{ n.service_name }} · {{ n.professional }}</span></span>
              <span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{{ statusLabel(n.status) }}</span>
            </li>
          }
        </ul>
      } @else {
        <p class="text-sm text-slate-500">No quedan citas por atender hoy.</p>
      }
    </div>

    <div>
      <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="text-base font-semibold text-slate-900">Del {{ dateLabel(d.from) }} al {{ dateLabel(d.to) }}</h2>
        <p class="text-xs text-slate-500">Comparado con el {{ dateLabel(d.previous.from) }} al {{ dateLabel(d.previous.to) }}</p>
      </div>
      <ul class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        @for (tile of tiles; track tile.key) {
          <li class="card space-y-1 p-4" [attr.data-kpi]="tile.key">
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500" [title]="tile.hint">{{ tile.label }}</p>
            <p class="text-2xl font-bold text-slate-900">{{ kpiText(d.kpis[tile.key], tile) }}</p>
            <p class="text-xs text-slate-500">{{ changeText(d.kpis[tile.key], tile) }}</p>
          </li>
        }
      </ul>
    </div>

    <div class="grid gap-3 lg:grid-cols-2">
      <div class="card space-y-2">
        <h2 class="text-base font-semibold text-slate-900">Cobrado neto</h2>
        @for (cur of keys(d.collected.current); track cur) {
          <p class="text-2xl font-bold text-slate-900">{{ fmt(d.collected.current[cur].net, cur) }}</p>
          <p class="text-xs text-slate-500">Recibido {{ fmt(d.collected.current[cur].received, cur) }} · reembolsado
            {{ fmt(d.collected.current[cur].refunded, cur) }} · antes {{ previousNet(d, cur) }}</p>
        } @empty {
          <p class="text-sm text-slate-500">Sin cobros registrados en el periodo.</p>
        }
        <p class="text-xs text-slate-500">Por fecha de pago, menos reembolsos. Detalle en
          <a routerLink="/agenda/payments" class="font-semibold text-blue-700 underline">Cobros</a>.</p>
      </div>
      <div class="card space-y-2">
        <h2 class="text-base font-semibold text-slate-900">Valor promedio por cita atendida</h2>
        @for (cur of keys(d.average_value.current); track cur) {
          <p class="text-2xl font-bold text-slate-900">{{ fmt(d.average_value.current[cur], cur) }}</p>
          <p class="text-xs text-slate-500">Antes {{ d.average_value.previous[cur] ? fmt(d.average_value.previous[cur], cur) : '—' }}</p>
        } @empty {
          <p class="text-sm text-slate-500">Todavía no hay citas atendidas en el periodo.</p>
        }
        <p class="text-xs text-slate-500">Precio de la cita al agendarla (no es lo cobrado).</p>
      </div>
    </div>

    <figure class="card space-y-3" aria-labelledby="db-chart-title">
      <figcaption id="db-chart-title" class="text-base font-semibold text-slate-900">Citas agendadas por día</figcaption>
      @if (maxDay(d) > 0) {
        <div class="flex h-40 items-end gap-0.5 border-b border-slate-200" role="img"
          [attr.aria-label]="'Citas por día del ' + d.from + ' al ' + d.to + '; máximo ' + maxDay(d) + ' en un día'">
          @for (day of d.series; track day.date) {
            <div class="group relative flex h-full flex-1 items-end" tabindex="0" [attr.aria-label]="dayTip(day)">
              <div class="w-full rounded-t bg-blue-600 group-hover:bg-blue-700" [style.height.%]="barHeight(day, d)"></div>
              <span role="tooltip" class="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white group-hover:block group-focus:block">{{ dayTip(day) }}</span>
            </div>
          }
        </div>
        <div class="flex justify-between text-xs text-slate-500"><span>{{ dateLabel(d.from) }}</span><span>{{ dateLabel(d.to) }}</span></div>
      } @else {
        <p class="text-sm text-slate-500">Sin citas en el periodo.</p>
      }
      <details class="text-sm">
        <summary class="cursor-pointer font-semibold text-blue-700">Ver como tabla</summary>
        <table class="mt-2 min-w-full text-sm">
          <thead class="text-left text-xs uppercase text-slate-500">
            <tr><th class="py-1 pr-3">Fecha</th><th class="py-1 pr-3 text-right">Agendadas</th><th class="py-1 pr-3 text-right">Atendidas</th><th class="py-1 text-right">Cobrado neto</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            @for (day of d.series; track day.date) {
              <tr><td class="py-1 pr-3">{{ dateLabel(day.date) }}</td><td class="py-1 pr-3 text-right">{{ day.appointments }}</td>
                <td class="py-1 pr-3 text-right">{{ day.completed }}</td><td class="py-1 text-right">{{ dayCollected(day) }}</td></tr>
            }
          </tbody>
        </table>
      </details>
    </figure>

    <div class="grid gap-3 lg:grid-cols-2">
      <div class="card space-y-2 overflow-x-auto">
        <h2 class="text-base font-semibold text-slate-900">Servicios más agendados</h2>
        @if (d.top_services.length) {
          <table class="min-w-full text-sm">
            <thead class="text-left text-xs uppercase text-slate-500">
              <tr><th class="py-1 pr-3">Servicio</th><th class="py-1 pr-3 text-right">Agendadas</th><th class="py-1 pr-3 text-right">Atendidas</th><th class="py-1 text-right">Valor atendido</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (s of d.top_services; track s.service_id + s.currency) {
                <tr><td class="py-1 pr-3">{{ s.name }}</td><td class="py-1 pr-3 text-right">{{ s.appointments }}</td>
                  <td class="py-1 pr-3 text-right">{{ s.completed }}</td><td class="py-1 text-right">{{ fmt(s.value, s.currency) }}</td></tr>
              }
            </tbody>
          </table>
        } @else { <p class="text-sm text-slate-500">Sin citas en el periodo.</p> }
      </div>
      <div class="card space-y-2 overflow-x-auto">
        <h2 class="text-base font-semibold text-slate-900">Profesionales</h2>
        @if (d.professionals.length) {
          <table class="min-w-full text-sm">
            <thead class="text-left text-xs uppercase text-slate-500">
              <tr><th class="py-1 pr-3">Nombre</th><th class="py-1 pr-3 text-right">Agendadas</th><th class="py-1 pr-3 text-right">Atendidas</th>
                <th class="py-1 pr-3 text-right">No asistió</th><th class="py-1 text-right">Ocupación</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (p of d.professionals; track p.professional_id) {
                <tr><td class="py-1 pr-3">{{ p.name }}</td><td class="py-1 pr-3 text-right">{{ p.appointments }}</td>
                  <td class="py-1 pr-3 text-right">{{ p.completed }}</td><td class="py-1 pr-3 text-right">{{ p.no_show }}</td>
                  <td class="py-1 text-right">{{ pct(p.occupancy) }}</td></tr>
              }
            </tbody>
          </table>
        } @else { <p class="text-sm text-slate-500">Sin profesionales activos.</p> }
      </div>
    </div>

    <div class="card space-y-2">
      <h2 class="text-base font-semibold text-slate-900">Origen de las citas</h2>
      <ul class="flex flex-wrap gap-2 text-sm">
        <li class="rounded-full bg-slate-100 px-3 py-1">Panel: <strong>{{ d.sources.panel }}</strong></li>
        <li class="rounded-full bg-slate-100 px-3 py-1">En línea: <strong>{{ d.sources.portal }}</strong></li>
        <li class="rounded-full bg-slate-100 px-3 py-1">Sin cita (walk-in): <strong>{{ d.sources.walk_in }}</strong></li>
      </ul>
      @if (d.branches.length > 1) {
        <ul class="flex flex-wrap gap-2 text-sm">
          @for (b of d.branches; track b.branch_id) {
            <li class="rounded-full bg-slate-100 px-3 py-1">{{ b.name }}: <strong>{{ b.appointments }}</strong></li>
          }
        </ul>
      }
    </div>

    @if (canExport()) {
      <div class="card space-y-2">
        <h2 class="text-base font-semibold text-slate-900">Exportar</h2>
        <p class="text-sm text-slate-600">Citas y cobros del periodo y filtros elegidos, en CSV o en Excel (en Excel los importes se pueden sumar).</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('appointments')">Citas (CSV)</button>
          <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('appointments', 'xlsx')">Citas (Excel)</button>
          <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('payments')">Cobros (CSV)</button>
          <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('payments', 'xlsx')">Cobros (Excel)</button>
        </div>
      </div>
    }
    <p class="text-xs text-slate-500">Horas en {{ d.timezone }}. La ocupación compara el tiempo de servicio reservado (incluye
      inasistencias) con el horario de trabajo de los profesionales activos, sin ausencias ni bloqueos. Los cobros también
      aparecen en Finanzas.</p>
  } @else if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  }
</div>
`,
})
export class AgendaDashboardComponent implements OnInit {
  private readonly api = inject(AgendaDashboardService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly auth = inject(AuthService);

  readonly tiles = TILES;
  readonly data = signal<AgendaDashboard | null>(null);
  readonly branches = signal<AgendaBranch[]>([]);
  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly error = signal<string | null>(null);
  readonly canExport = computed(() => this.auth.hasPermission('agenda.reports.export'));

  preset: Preset = '30d';
  from = '';
  to = '';
  branchId: number | null = null;
  professionalId: number | null = null;

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.catalog.listProfessionals().subscribe({ next: p => this.professionals.set(p), error: () => undefined });
    this.applyPreset();
  }

  /** Fechas del navegador; el servidor las interpreta en la zona de la empresa o sucursal. */
  applyPreset(): void {
    if (this.preset === 'custom') {
      if (!this.from || !this.to) { this.from = this.from || this.iso(this.shift(new Date(), -29)); this.to = this.to || this.iso(new Date()); }
      return;
    }
    const today = new Date();
    let first = today;
    let last = today;
    if (this.preset === '7d') first = this.shift(today, -6);
    if (this.preset === '30d') first = this.shift(today, -29);
    if (this.preset === 'month') first = new Date(today.getFullYear(), today.getMonth(), 1);
    if (this.preset === 'last_month') {
      first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      last = new Date(today.getFullYear(), today.getMonth(), 0);
    }
    this.from = this.iso(first);
    this.to = this.iso(last);
    this.load();
  }

  filters(): DashboardFilters {
    return { from: this.from, to: this.to || this.from, branchId: this.branchId, professionalId: this.professionalId };
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.dashboard(this.filters()).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: d => this.data.set(d),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  export(kind: 'appointments' | 'payments', format: ExportFormat = 'csv'): void {
    const f = this.filters();
    this.exporting.set(true);
    this.error.set(null);
    const request = kind === 'appointments' ? this.api.exportAppointments(f, format) : this.api.exportPayments(f, format);
    request.pipe(finalize(() => this.exporting.set(false))).subscribe({
      next: blob => saveBlob(blob, `${kind === 'appointments' ? 'citas' : 'cobros_citas'}_${f.from}_${f.to}.${format}`),
      error: e => this.error.set(this.blobError(e)),
    });
  }

  kpiText(k: KpiValue, tile: Tile): string {
    if (k.value === null) return '—';
    return tile.rate ? this.pct(k.value) : k.value.toLocaleString('es-MX');
  }

  changeText(k: KpiValue, tile: Tile): string {
    if (tile.rate) return k.previous === null ? 'Antes: —' : `Antes: ${this.pct(k.previous)}`;
    if (k.change_pct === null) return `Antes: ${k.previous ?? 0}`;
    const arrow = k.change_pct > 0 ? '▲' : k.change_pct < 0 ? '▼' : '=';
    return `${arrow} ${Math.abs(k.change_pct).toLocaleString('es-MX')} % (antes ${k.previous})`;
  }

  pct(value: number | null): string { return value === null ? '—' : `${value.toLocaleString('es-MX')} %`; }
  fmt(value: string, currency: string): string { return money(value, currency); }
  keys(obj: Record<string, unknown>): string[] { return Object.keys(obj); }
  previousNet(d: AgendaDashboard, cur: string): string {
    const p = d.collected.previous[cur];
    return p ? this.fmt(p.net, cur) : '—';
  }
  statusLabel(status: string): string { return STATUS_LABELS[status as AppointmentStatus] ?? status; }
  time(iso: string, timeZone: string): string {
    return new Intl.DateTimeFormat('es-MX', { timeStyle: 'short', timeZone }).format(new Date(iso));
  }
  dateLabel(date: string): string {
    return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  }
  maxDay(d: AgendaDashboard): number { return Math.max(0, ...d.series.map(s => s.appointments)); }
  barHeight(day: DashboardDay, d: AgendaDashboard): number {
    const max = this.maxDay(d);
    return max ? Math.max(day.appointments / max * 100, day.appointments ? 2 : 0) : 0;
  }
  dayTip(day: DashboardDay): string {
    return `${this.dateLabel(day.date)}: ${day.appointments} agendadas, ${day.completed} atendidas`;
  }
  dayCollected(day: DashboardDay): string {
    const entries = Object.entries(day.collected);
    return entries.length ? entries.map(([cur, v]) => this.fmt(v, cur)).join(' · ') : '—';
  }

  private blobError(e: { error?: unknown }): string {
    // Los errores de una descarga llegan como Blob; el código no se puede leer sin esperar el texto.
    return e?.error instanceof Blob ? 'No se pudo exportar; revisa el periodo (máximo 62 días) y los filtros.'
      : appointmentErrorMessage(e as { error?: { error?: string } });
  }
  private shift(d: Date, days: number): Date { const x = new Date(d); x.setDate(x.getDate() + days); return x; }
  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
