import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaProfessional } from '../../../services/agenda-catalog.service';
import { appointmentErrorMessage, saveBlob } from '../../../services/agenda-appointments.service';
import {
  AgendaDashboardService, AttendanceReport, ClientsReport, DashboardFilters, DemandCell, DemandReport, ExportFormat,
  ReportGroup, ReportKind, ReportOptions, RevenueReport,
} from '../../../services/agenda-dashboard.service';
import { money } from '../appointments/agenda-appointment-format';

type Preset = '7d' | '30d' | 'month' | 'last_month' | 'custom';

const TABS: { key: ReportKind; label: string }[] = [
  { key: 'attendance', label: 'Asistencia' },
  { key: 'clients', label: 'Clientes' },
  { key: 'demand', label: 'Demanda' },
  { key: 'revenue', label: 'Ingresos' },
];
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const REPORT_ERRORS: Record<string, string> = {
  invalid_group_by: 'Elige cómo agrupar el reporte.',
  invalid_number: 'Revisa los filtros (los días sin venir van de 30 a 365).',
};

/**
 * AGENDA-REPORTS-01: reportes avanzados de la agenda (asistencia, clientes, demanda e ingresos). El servidor calcula
 * tasas, minutos, ocupación, retención y montos; aquí solo se muestran y se piden los archivos CSV o Excel.
 */
@Component({
  selector: 'app-agenda-reports',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-6xl space-y-6">
  <header>
    <h1 class="page-title">Reportes</h1>
    <p class="page-subtitle">Asistencia, clientes, demanda por horario e ingresos del periodo elegido (máximo 62 días).</p>
  </header>

  <form class="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6" (ngSubmit)="load()">
    <div>
      <label class="form-label" for="rp-preset">Periodo</label>
      <select id="rp-preset" name="preset" class="form-control" [(ngModel)]="preset" (ngModelChange)="applyPreset()">
        <option value="7d">Últimos 7 días</option>
        <option value="30d">Últimos 30 días</option>
        <option value="month">Este mes</option>
        <option value="last_month">Mes anterior</option>
        <option value="custom">Otro periodo</option>
      </select>
    </div>
    @if (preset === 'custom') {
      <div>
        <label class="form-label" for="rp-from">Desde</label>
        <input id="rp-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
      </div>
      <div>
        <label class="form-label" for="rp-to">Hasta</label>
        <input id="rp-to" name="to" type="date" class="form-control" [(ngModel)]="to" />
      </div>
    }
    <div>
      <label class="form-label" for="rp-branch">Sucursal</label>
      <select id="rp-branch" name="branch" class="form-control" [(ngModel)]="branchId">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="rp-pro">Profesional</label>
      <select id="rp-pro" name="pro" class="form-control" [(ngModel)]="professionalId">
        <option [ngValue]="null">Todos</option>
        @for (p of professionals(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
      </select>
    </div>
    <div class="flex items-end"><button type="submit" class="btn-primary w-full" [disabled]="loading()">Consultar</button></div>
  </form>

  <div role="tablist" aria-label="Reportes" class="flex flex-wrap gap-2">
    @for (t of tabs; track t.key) {
      <button type="button" role="tab" [attr.aria-selected]="tab() === t.key"
              [class]="tab() === t.key ? 'btn-primary' : 'btn-secondary'" (click)="select(t.key)">{{ t.label }}</button>
    }
  </div>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (loading()) { <p class="text-sm text-slate-500" role="status">Cargando…</p> }

  @switch (tab()) {
    @case ('attendance') {
      @if (attendance(); as a) {
        <div class="card space-y-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-slate-900">Inasistencias y cancelaciones</h2>
              <p class="text-xs text-slate-500">Comparado con {{ a.previous_period.from }} – {{ a.previous_period.to }}. Inasistencia = no asistió / (atendidas + no asistió).</p>
            </div>
            <div>
              <label class="form-label" for="rp-group">Agrupar por</label>
              <select id="rp-group" name="group" class="form-control min-w-[11rem]" [(ngModel)]="attendanceGroup" (ngModelChange)="load()">
                <option value="professional">Profesional</option>
                <option value="service">Servicio</option>
                <option value="branch">Sucursal</option>
              </select>
            </div>
          </div>
          @if (a.rows.length) {
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead class="text-left text-xs uppercase text-slate-500">
                  <tr><th class="py-2">Nombre</th><th class="text-right">Agendadas</th><th class="text-right">Atendidas</th>
                    <th class="text-right">No asistió</th><th class="text-right">Canceladas</th>
                    <th class="text-right">Inasistencia</th><th class="text-right">Cancelación</th></tr>
                </thead>
                <tbody>
                  @for (r of a.rows; track r.id) {
                    <tr class="border-t border-slate-100">
                      <td class="py-2">{{ r.name || '—' }}</td><td class="text-right">{{ r.booked }}</td>
                      <td class="text-right">{{ r.completed }}</td><td class="text-right">{{ r.no_show }}</td>
                      <td class="text-right">{{ r.canceled }}</td>
                      <td class="text-right">{{ pct(r.no_show_rate) }} <span class="text-xs text-slate-500">{{ pts(r.no_show_change_pts) }}</span></td>
                      <td class="text-right">{{ pct(r.cancel_rate) }} <span class="text-xs text-slate-500">{{ pts(r.cancel_change_pts) }}</span></td>
                    </tr>
                  }
                  <tr class="border-t-2 border-slate-200 font-semibold">
                    <td class="py-2">Total</td><td class="text-right">{{ a.total.booked }}</td>
                    <td class="text-right">{{ a.total.completed }}</td><td class="text-right">{{ a.total.no_show }}</td>
                    <td class="text-right">{{ a.total.canceled }}</td>
                    <td class="text-right">{{ pct(a.total.no_show_rate) }} <span class="text-xs text-slate-500">{{ pts(a.total.no_show_change_pts) }}</span></td>
                    <td class="text-right">{{ pct(a.total.cancel_rate) }} <span class="text-xs text-slate-500">{{ pts(a.total.cancel_change_pts) }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          } @else { <p class="text-sm text-slate-500">Sin citas en el periodo.</p> }
        </div>
      }
    }
    @case ('clients') {
      @if (clients(); as c) {
        <div class="grid gap-3 sm:grid-cols-4">
          <div class="card"><p class="text-xs text-slate-500">Clientes atendidos</p><p class="text-2xl font-bold text-slate-900">{{ c.attended }}</p></div>
          <div class="card"><p class="text-xs text-slate-500">Nuevos</p><p class="text-2xl font-bold text-slate-900">{{ c.new }}</p></div>
          <div class="card"><p class="text-xs text-slate-500">Recurrentes</p><p class="text-2xl font-bold text-slate-900">{{ c.recurring }}</p></div>
          <div class="card"><p class="text-xs text-slate-500">Visitas por cliente</p><p class="text-2xl font-bold text-slate-900">{{ num(c.visits_per_client) }}</p></div>
        </div>
        <div class="card space-y-2">
          <h2 class="text-base font-semibold text-slate-900">Retención</h2>
          <p class="text-xs text-slate-500">De los clientes atendidos en el periodo, cuántos volvieron a una cita atendida después de su primera visita. Solo cuentan los que ya cumplieron la ventana completa.</p>
          <table class="w-full text-sm">
            <thead class="text-left text-xs uppercase text-slate-500"><tr><th class="py-2">Ventana</th><th class="text-right">Clientes</th><th class="text-right">Volvieron</th><th class="text-right">Retención</th></tr></thead>
            <tbody>
              @for (r of c.retention; track r.days) {
                <tr class="border-t border-slate-100"><td class="py-2">{{ r.days }} días</td><td class="text-right">{{ r.eligible }}</td>
                  <td class="text-right">{{ r.returned }}</td><td class="text-right">{{ pct(r.rate) }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <div class="card space-y-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-slate-900">Dejaron de venir</h2>
              <p class="text-xs text-slate-500">Sin cita atendida en {{ c.inactive_days }} días y sin cita próxima, sin importar el periodo (máximo 200).</p>
            </div>
            <div>
              <label class="form-label" for="rp-inactive">Días sin venir</label>
              <select id="rp-inactive" name="inactive" class="form-control min-w-[11rem]" [(ngModel)]="inactiveDays" (ngModelChange)="load()">
                @for (d of inactiveOptions; track d) { <option [ngValue]="d">{{ d }} días</option> }
              </select>
            </div>
          </div>
          @if (c.lost.length) {
            <table class="w-full text-sm">
              <thead class="text-left text-xs uppercase text-slate-500"><tr><th class="py-2">Cliente</th><th>Última visita</th><th class="text-right">Días sin venir</th><th class="text-right">Visitas</th></tr></thead>
              <tbody>
                @for (l of c.lost; track l.client_id) {
                  <tr class="border-t border-slate-100">
                    <td class="py-2">
                      @if (canSeeClients()) { <a class="text-blue-700 underline" [routerLink]="['/agenda/clients', l.client_id]">{{ l.name }}</a> } @else { {{ l.name }} }
                    </td>
                    <td>{{ l.last_visit }}</td><td class="text-right">{{ l.days_since }}</td><td class="text-right">{{ l.visits }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (c.lost_more) { <p class="text-xs text-slate-500">Hay más clientes; exporta el archivo o ajusta los filtros.</p> }
          } @else { <p class="text-sm text-slate-500">Ningún cliente cumple la condición.</p> }
        </div>
      }
    }
    @case ('demand') {
      @if (demand(); as d) {
        <div class="card space-y-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-slate-900">Demanda por día y hora</h2>
              <p class="text-xs text-slate-500">Hora local ({{ d.timezone }}). Ocupación = minutos reservados / minutos de trabajo disponibles.</p>
            </div>
            <div>
              <label class="form-label" for="rp-metric">Mostrar</label>
              <select id="rp-metric" name="metric" class="form-control min-w-[11rem]" [(ngModel)]="metric">
                <option value="appointments">Citas agendadas</option>
                <option value="occupancy">Ocupación</option>
              </select>
            </div>
          </div>
          @if (d.hours) {
            <div class="overflow-x-auto">
              <table class="w-full border-separate border-spacing-1 text-center text-xs" aria-label="Mapa de calor de demanda">
                <thead><tr><th class="w-16"></th>@for (w of weekdays; track $index) { <th class="font-semibold text-slate-600">{{ w }}</th> }</tr></thead>
                <tbody>
                  @for (h of hourRange(d); track h) {
                    <tr>
                      <th class="pr-2 text-right font-normal text-slate-500">{{ hourLabel(h) }}</th>
                      @for (w of weekdays; track $index) {
                        <td class="rounded px-1 py-2" [class]="cellClass($index, h)" [attr.title]="cellTip($index, h)">{{ cellText($index, h) }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <h3 class="text-sm font-semibold text-slate-900">Horas con más citas</h3>
                <ul class="mt-1 text-sm text-slate-700">
                  @for (p of d.peaks; track p.weekday + '-' + p.hour) {
                    <li>{{ weekdays[p.weekday] }} {{ hourLabel(p.hour) }}: {{ citas(p.appointments) }} · ocupación {{ pct(p.occupancy) }}</li>
                  }
                </ul>
              </div>
              <div>
                <h3 class="text-sm font-semibold text-slate-900">Por día de la semana</h3>
                <ul class="mt-1 text-sm text-slate-700">
                  @for (w of d.by_weekday; track w.weekday) {
                    <li>{{ weekdays[w.weekday] }}: {{ citas(w.appointments) }} · ocupación {{ pct(w.occupancy) }}</li>
                  }
                </ul>
              </div>
            </div>
          } @else { <p class="text-sm text-slate-500">Sin horarios de trabajo ni citas en el periodo.</p> }
        </div>
      }
    }
    @case ('revenue') {
      @if (revenue(); as r) {
        <div class="card space-y-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-slate-900">Ingresos</h2>
              <p class="text-xs text-slate-500">Valor atendido = precio fijado al reservar de las citas atendidas. Cobrado neto por fecha de pago (igual que Finanzas). Sin conversión de moneda.</p>
            </div>
            <div>
              <label class="form-label" for="rp-rgroup">Agrupar por</label>
              <select id="rp-rgroup" name="rgroup" class="form-control min-w-[11rem]" [(ngModel)]="revenueGroup" (ngModelChange)="load()">
                <option value="professional">Profesional</option>
                <option value="service">Servicio</option>
              </select>
            </div>
          </div>
          @if (r.rows.length) {
            <div class="overflow-x-auto">
              <table class="w-full text-sm">
                <thead class="text-left text-xs uppercase text-slate-500">
                  <tr><th class="py-2">Nombre</th><th class="text-right">Atendidas</th><th class="text-right">Valor atendido</th>
                    <th class="text-right">Ticket promedio</th><th class="text-right">Cobrado neto</th><th class="text-right">Comisiones</th>
                    <th class="text-right">% del valor</th></tr>
                </thead>
                <tbody>
                  @for (row of r.rows; track row.id + row.currency) {
                    <tr class="border-t border-slate-100">
                      <td class="py-2">{{ row.name || '—' }}</td><td class="text-right">{{ row.completed }}</td>
                      <td class="text-right">{{ fmt(row.attended_value, row.currency) }}</td>
                      <td class="text-right">{{ fmt(row.average_ticket, row.currency) }}</td>
                      <td class="text-right">{{ fmt(row.collected_net, row.currency) }}</td>
                      <td class="text-right">{{ fmt(row.commissions, row.currency) }}</td>
                      <td class="text-right">{{ pct(row.share_pct) }}</td>
                    </tr>
                  }
                  @for (cur of keys(r.totals); track cur) {
                    <tr class="border-t-2 border-slate-200 font-semibold">
                      <td class="py-2">Total {{ cur }}</td><td class="text-right">{{ r.totals[cur].completed }}</td>
                      <td class="text-right">{{ fmt(r.totals[cur].attended_value, cur) }}</td>
                      <td class="text-right">{{ fmt(r.totals[cur].average_ticket, cur) }}</td>
                      <td class="text-right">{{ fmt(r.totals[cur].collected_net, cur) }}</td>
                      <td class="text-right">{{ fmt(r.totals[cur].commissions, cur) }}</td><td></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else { <p class="text-sm text-slate-500">Sin citas atendidas ni cobros en el periodo.</p> }
        </div>
      }
    }
  }

  @if (canExport()) {
    <div class="card flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-slate-600">Exportar la tabla de «{{ tabLabel() }}» con los mismos filtros.</p>
      <div class="flex gap-2">
        <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('csv')">CSV</button>
        <button type="button" class="btn-secondary" [disabled]="exporting()" (click)="export('xlsx')">Excel</button>
      </div>
    </div>
  }
</section>
  `,
})
export class AgendaReportsComponent implements OnInit {
  private readonly api = inject(AgendaDashboardService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly auth = inject(AuthService);

  readonly tabs = TABS;
  readonly weekdays = WEEKDAYS;
  readonly inactiveOptions = [30, 60, 90, 180, 365];
  readonly tab = signal<ReportKind>('attendance');
  readonly branches = signal<AgendaBranch[]>([]);
  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly attendance = signal<AttendanceReport | null>(null);
  readonly clients = signal<ClientsReport | null>(null);
  readonly demand = signal<DemandReport | null>(null);
  readonly revenue = signal<RevenueReport | null>(null);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly error = signal<string | null>(null);
  readonly canExport = computed(() => this.auth.hasPermission('agenda.reports.export'));
  readonly canSeeClients = computed(() => this.auth.hasPermission('agenda.customers.read'));
  /** Celdas del mapa de calor indexadas por «día-hora» (valores del servidor, sin recalcular). */
  readonly cells = computed(() => new Map((this.demand()?.cells ?? []).map(c => [`${c.weekday}-${c.hour}`, c] as const)));
  readonly maxAppointments = computed(() => Math.max(0, ...(this.demand()?.cells ?? []).map(c => c.appointments)));

  preset: Preset = '30d';
  from = '';
  to = '';
  branchId: number | null = null;
  professionalId: number | null = null;
  attendanceGroup: ReportGroup = 'professional';
  revenueGroup: 'professional' | 'service' = 'professional';
  inactiveDays = 60;
  metric: 'appointments' | 'occupancy' = 'appointments';

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.catalog.listProfessionals().subscribe({ next: p => this.professionals.set(p), error: () => undefined });
    this.applyPreset();
  }

  select(tab: ReportKind): void {
    this.tab.set(tab);
    this.load();
  }

  tabLabel(): string { return TABS.find(t => t.key === this.tab())?.label ?? ''; }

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

  options(): ReportOptions {
    const kind = this.tab();
    if (kind === 'attendance') return { groupBy: this.attendanceGroup };
    if (kind === 'revenue') return { groupBy: this.revenueGroup };
    if (kind === 'clients') return { inactiveDays: this.inactiveDays };
    return {};
  }

  load(): void {
    const f = this.filters();
    const o = this.options();
    this.loading.set(true);
    this.error.set(null);
    const stop = () => this.loading.set(false);
    const onError = (e: { error?: { error?: string } }) => this.error.set(this.errorText(e));
    switch (this.tab()) {
      case 'attendance':
        this.api.attendance(f, o).pipe(finalize(stop)).subscribe({ next: r => this.attendance.set(r), error: onError });
        break;
      case 'clients':
        this.api.clients(f, o).pipe(finalize(stop)).subscribe({ next: r => this.clients.set(r), error: onError });
        break;
      case 'demand':
        this.api.demand(f).pipe(finalize(stop)).subscribe({ next: r => this.demand.set(r), error: onError });
        break;
      case 'revenue':
        this.api.revenue(f, o).pipe(finalize(stop)).subscribe({ next: r => this.revenue.set(r), error: onError });
        break;
    }
  }

  export(format: ExportFormat): void {
    const kind = this.tab();
    const f = this.filters();
    this.exporting.set(true);
    this.error.set(null);
    const request: Observable<Blob> = this.api.exportReport(kind, format, f, this.options());
    request.pipe(finalize(() => this.exporting.set(false))).subscribe({
      next: blob => saveBlob(blob, `${this.fileBase(kind)}.${format}`),
      error: e => this.error.set(e?.error instanceof Blob
        ? 'No se pudo exportar; revisa el periodo (máximo 62 días) y los filtros.' : this.errorText(e)),
    });
  }

  // ---------------------------------------------------------------- formato (solo presentación)
  pct(value: number | null): string { return value === null ? '—' : `${value.toLocaleString('es-MX')} %`; }
  pts(value: number | null): string {
    if (value === null) return '';
    const sign = value > 0 ? '+' : '';
    return `(${sign}${value.toLocaleString('es-MX')} pts)`;
  }
  citas(n: number): string { return `${n} ${n === 1 ? 'cita' : 'citas'}`; }
  num(value: number | null): string { return value === null ? '—' : value.toLocaleString('es-MX'); }
  fmt(value: string | null, currency: string): string { return value === null ? '—' : money(value, currency); }
  keys(obj: Record<string, unknown>): string[] { return Object.keys(obj); }
  hourLabel(h: number): string { return `${String(h).padStart(2, '0')}:00`; }
  hourRange(d: DemandReport): number[] {
    if (!d.hours) return [];
    return Array.from({ length: d.hours.max - d.hours.min + 1 }, (_, i) => d.hours!.min + i);
  }
  cell(weekday: number, hour: number): DemandCell | undefined { return this.cells().get(`${weekday}-${hour}`); }
  cellText(weekday: number, hour: number): string {
    const c = this.cell(weekday, hour);
    if (!c) return '';
    return this.metric === 'occupancy' ? (c.occupancy === null ? '—' : `${Math.round(c.occupancy)}%`) : String(c.appointments);
  }
  cellTip(weekday: number, hour: number): string {
    const c = this.cell(weekday, hour);
    if (!c) return 'Sin horario ni citas';
    return `${WEEKDAYS[weekday]} ${this.hourLabel(hour)}: ${this.citas(c.appointments)}, ${c.booked_minutes} de ${c.available_minutes} min (${this.pct(c.occupancy)})`;
  }
  /** Intensidad del color: ocupación del servidor o citas respecto de la celda con más citas. */
  cellClass(weekday: number, hour: number): string {
    const c = this.cell(weekday, hour);
    if (!c) return 'bg-slate-50 text-slate-300';
    const level = this.metric === 'occupancy' ? (c.occupancy ?? 0) / 100
      : (this.maxAppointments() ? c.appointments / this.maxAppointments() : 0);
    if (level >= 0.75) return 'bg-blue-700 text-white';
    if (level >= 0.5) return 'bg-blue-500 text-white';
    if (level >= 0.25) return 'bg-blue-200 text-slate-900';
    if (level > 0) return 'bg-blue-100 text-slate-900';
    return 'bg-slate-100 text-slate-500';
  }

  private fileBase(kind: ReportKind): string {
    const names: Record<ReportKind, string> = { attendance: 'asistencia', clients: 'clientes_sin_volver', demand: 'demanda', revenue: 'ingresos' };
    return kind === 'clients' ? `${names[kind]}_${this.inactiveDays}d` : `${names[kind]}_${this.from}_${this.to || this.from}`;
  }
  private errorText(e: { error?: { error?: string } }): string {
    const code = e?.error?.error;
    return (code && REPORT_ERRORS[code]) || appointmentErrorMessage(e);
  }
  private shift(d: Date, days: number): Date { const x = new Date(d); x.setDate(x.getDate() + days); return x; }
  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
