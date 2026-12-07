import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaServiceItem } from '../../../services/agenda-catalog.service';
import { AgendaAppointmentsService, STATUS_LABELS, saveBlob } from '../../../services/agenda-appointments.service';
import {
  AgendaCalendarService, BlockPayload, CalendarAppointment, CalendarBlock, CalendarView, HoursInterval, WalkInPayload,
  addDays, calendarErrorMessage, fromMinutes, toMinutes, weekday, zonedParts, zonedToUtcIso,
} from '../../../services/agenda-calendar.service';

type Mode = 'day' | 'week' | 'month';
type Group = 'professionals' | 'resources';

interface Column {
  key: string; label: string; sub: string; date: string; color: string | null;
  professionalId: number | null; resourceId: number | null; working: HoursInterval[];
}

interface Placed<T> { item: T; top: number; height: number; lane: number; lanes: number; }

interface MonthCell { date: string; day: number; inMonth: boolean; today: boolean; items: CalendarAppointment[]; }

const PX_PER_MIN = 1.6;
const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre'];

/**
 * AGENDA-CALENDAR-01: calendario de la sucursal (día, semana y mes; por profesional o por recurso).
 * Arrastrar una cita llama a la reprogramación del servidor, que vuelve a validar con bloqueo; bloqueos y walk-ins
 * también los valida el servidor. Las horas se muestran en la zona de la sucursal.
 */
@Component({
  selector: 'app-agenda-calendar',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-7xl space-y-4">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div class="space-y-1">
      <h1 class="page-title">Calendario</h1>
      <p class="page-subtitle">{{ title() }}@if (view(); as v) { · {{ v.timezone }} }</p>
    </div>
    <div class="flex flex-wrap gap-2">
      @if (canWalkIn()) { <button type="button" class="btn-primary" (click)="openPanel('walkin')">Walk-in</button> }
      @if (canBlock()) { <button type="button" class="btn-secondary" (click)="openPanel('block')">Bloquear horario</button> }
      <a routerLink="/agenda/availability" class="btn-secondary">Agendar</a>
      <button type="button" class="btn-secondary" (click)="exportIcs()" [disabled]="!view()"
        title="Citas del periodo visible para Google Calendar, Outlook o Apple Calendar">Exportar .ics</button>
    </div>
  </header>

  <div class="card flex flex-wrap items-end gap-3">
    <div>
      <label class="form-label" for="c-branch">Sucursal</label>
      <select id="c-branch" class="form-control" [ngModel]="branchId()" (ngModelChange)="branchId.set($event); load()">
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div role="group" aria-label="Vista" class="inline-flex rounded-lg border border-slate-200 p-1">
      @for (m of modes; track m.value) {
        <button type="button" class="rounded-md px-3 py-1.5 text-sm font-medium" [attr.aria-pressed]="mode() === m.value"
          [class]="mode() === m.value ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'"
          (click)="setMode(m.value)">{{ m.label }}</button>
      }
    </div>
    @if (mode() === 'day') {
      <div>
        <label class="form-label" for="c-group">Columnas</label>
        <select id="c-group" class="form-control" [ngModel]="group()" (ngModelChange)="group.set($event)">
          <option value="professionals">Profesionales</option>
          <option value="resources">Recursos</option>
        </select>
      </div>
    }
    @if (mode() === 'week') {
      <div>
        <label class="form-label" for="c-pro">Profesional</label>
        <select id="c-pro" class="form-control" [ngModel]="proFilter()" (ngModelChange)="proFilter.set($event)">
          <option [ngValue]="null">Todos</option>
          @for (p of activePros(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
        </select>
      </div>
    }
    <div class="flex items-end gap-1">
      <button type="button" class="btn-secondary px-3" aria-label="Anterior" (click)="move(-1)">←</button>
      <button type="button" class="btn-secondary" (click)="goToday()">Hoy</button>
      <button type="button" class="btn-secondary px-3" aria-label="Siguiente" (click)="move(1)">→</button>
    </div>
    <div>
      <label class="form-label" for="c-date">Fecha</label>
      <input id="c-date" type="date" class="form-control" [ngModel]="date()" (ngModelChange)="pick($event)" />
    </div>
    <label class="inline-flex items-center gap-2 pb-2 text-sm text-slate-700">
      <input type="checkbox" [ngModel]="showCanceled()" (ngModelChange)="showCanceled.set($event); load()" /> Ver canceladas
    </label>
  </div>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @if (panel() === 'block') {
    <form class="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6" (ngSubmit)="saveBlock()">
      <h2 class="text-base font-semibold text-slate-900 sm:col-span-2 lg:col-span-6">Bloquear horario</h2>
      <div>
        <label class="form-label" for="b-kind">Bloquear a</label>
        <select id="b-kind" name="kind" class="form-control" [(ngModel)]="blockForm.kind">
          <option value="professional">Profesional</option><option value="resource">Recurso</option>
        </select>
      </div>
      <div>
        <label class="form-label" for="b-target">{{ blockForm.kind === 'professional' ? 'Profesional' : 'Recurso' }}</label>
        <select id="b-target" name="target" class="form-control" [(ngModel)]="blockForm.target">
          @if (blockForm.kind === 'professional') {
            @for (p of activePros(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
          } @else {
            @for (r of activeResources(); track r.id) { <option [ngValue]="r.id">{{ r.name }}</option> }
          }
        </select>
      </div>
      <div><label class="form-label" for="b-date">Fecha</label>
        <input id="b-date" name="bdate" type="date" class="form-control" [(ngModel)]="blockForm.date" /></div>
      <div><label class="form-label" for="b-from">Desde</label>
        <input id="b-from" name="bfrom" type="time" step="300" class="form-control" [(ngModel)]="blockForm.from" /></div>
      <div><label class="form-label" for="b-to">Hasta</label>
        <input id="b-to" name="bto" type="time" step="300" class="form-control" [(ngModel)]="blockForm.to" /></div>
      <div><label class="form-label" for="b-reason">Motivo</label>
        <input id="b-reason" name="breason" class="form-control" maxlength="200" placeholder="Comida, junta…" [(ngModel)]="blockForm.reason" /></div>
      <p class="form-hint sm:col-span-2 lg:col-span-4">Hora local de la sucursal. No se puede bloquear encima de citas.</p>
      <div class="flex justify-end gap-2 sm:col-span-2">
        <button type="button" class="btn-secondary" (click)="panel.set(null)">Cerrar</button>
        <button type="submit" class="btn-primary" [disabled]="busy()">Bloquear</button>
      </div>
    </form>
  }

  @if (panel() === 'walkin') {
    <form class="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4" (ngSubmit)="saveWalkIn()">
      <h2 class="text-base font-semibold text-slate-900 sm:col-span-2 lg:col-span-4">Walk-in: cliente sin cita, empieza ahora</h2>
      <div>
        <label class="form-label" for="w-service">Servicio *</label>
        <select id="w-service" name="wservice" class="form-control" [(ngModel)]="walkIn.serviceId">
          <option [ngValue]="null">Elige un servicio</option>
          @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
        </select>
      </div>
      <div>
        <label class="form-label" for="w-pro">Profesional</label>
        <select id="w-pro" name="wpro" class="form-control" [(ngModel)]="walkIn.professionalId">
          <option [ngValue]="null">El primero libre</option>
          @for (p of activePros(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
        </select>
      </div>
      <div>
        <label class="form-label" for="w-status">Estado</label>
        <select id="w-status" name="wstatus" class="form-control" [(ngModel)]="walkIn.status">
          <option value="checked_in">Cliente llegó</option><option value="in_progress">En curso</option>
        </select>
      </div>
      <div><label class="form-label" for="w-first">Nombre del cliente</label>
        <input id="w-first" name="wfirst" class="form-control" maxlength="100" [(ngModel)]="walkIn.firstName" /></div>
      <div><label class="form-label" for="w-phone">Teléfono</label>
        <input id="w-phone" name="wphone" type="tel" class="form-control" [(ngModel)]="walkIn.phone" /></div>
      <div class="sm:col-span-2"><label class="form-label" for="w-notes">Notas</label>
        <input id="w-notes" name="wnotes" class="form-control" maxlength="1000" [(ngModel)]="walkIn.notes" /></div>
      <p class="form-hint sm:col-span-2 lg:col-span-4">El cliente es opcional; si capturas el nombre, agrega teléfono para guardarlo en tus clientes.</p>
      <div class="flex justify-end gap-2 sm:col-span-2 lg:col-span-4">
        <button type="button" class="btn-secondary" (click)="panel.set(null)">Cerrar</button>
        <button type="submit" class="btn-primary" [disabled]="busy() || !walkIn.serviceId">Registrar walk-in</button>
      </div>
    </form>
  }

  @if (loading()) { <p class="text-sm text-slate-500">Cargando…</p> }

  @if (view(); as v) {
    @if (mode() === 'month') {
      <div class="card overflow-x-auto p-0">
        <div class="grid min-w-[700px] grid-cols-7 border-b border-slate-200 text-center text-xs font-semibold uppercase text-slate-500">
          @for (w of weekdays; track w) { <div class="py-2">{{ w }}</div> }
        </div>
        <div class="grid min-w-[700px] grid-cols-7">
          @for (c of monthCells(); track c.date) {
            <button type="button" class="min-h-28 border-b border-r border-slate-100 p-2 text-left align-top hover:bg-slate-50"
              [class.bg-slate-50]="!c.inMonth" (click)="openDay(c.date)" [attr.aria-label]="'Ver ' + c.date">
              <span class="text-sm font-semibold" [class]="c.today ? 'rounded-full bg-blue-600 px-2 text-white' : (c.inMonth ? 'text-slate-900' : 'text-slate-400')">{{ c.day }}</span>
              @for (a of c.items.slice(0, 3); track a.id) {
                <span class="mt-1 block truncate rounded px-1 text-xs text-white" [style.background-color]="a.professional.color">
                  {{ a.start_local }} {{ a.client?.name || a.service_name }}</span>
              }
              @if (c.items.length > 3) { <span class="mt-1 block text-xs text-slate-500">+{{ c.items.length - 3 }} más</span> }
            </button>
          }
        </div>
      </div>
    } @else {
      @if (!columns().length) {
        <p class="card text-sm text-slate-500">
          {{ group() === 'resources' && mode() === 'day' ? 'Esta sucursal no tiene recursos.' : 'No hay profesionales activos en esta sucursal.' }}</p>
      } @else {
        <div class="card overflow-x-auto p-0">
          <div class="flex min-w-max">
            <div class="w-14 shrink-0 border-r border-slate-200">
              <div class="h-12 border-b border-slate-200"></div>
              <div class="relative" [style.height.px]="gridHeight()">
                @for (h of hourLabels(); track h) {
                  <span class="absolute right-1 -translate-y-1/2 text-[11px] text-slate-400" [style.top.px]="(h - range().start) * ppm">{{ label(h) }}</span>
                }
              </div>
            </div>
            @for (col of columns(); track col.key) {
              <div class="w-44 shrink-0 border-r border-slate-100">
                <div class="flex h-12 flex-col justify-center border-b border-slate-200 px-2">
                  <span class="inline-flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                    @if (col.color) { <span class="inline-block h-2.5 w-2.5 rounded-full" [style.background-color]="col.color" aria-hidden="true"></span> }
                    {{ col.label }}</span>
                  <span class="truncate text-xs text-slate-500">{{ col.sub }}</span>
                </div>
                <div class="relative cursor-pointer bg-slate-100" [style.height.px]="gridHeight()"
                  (dragover)="allowDrop($event)" (drop)="drop($event, col)" (click)="clickColumn($event, col)">
                  @for (w of col.working; track w.opens_at) {
                    <div class="absolute inset-x-0 bg-white" [style.top.px]="(min(w.opens_at) - range().start) * ppm"
                      [style.height.px]="(min(w.closes_at) - min(w.opens_at)) * ppm"></div>
                  }
                  @for (h of hourMarks(); track h) {
                    <div class="pointer-events-none absolute inset-x-0 border-t border-slate-100" [style.top.px]="(h - range().start) * ppm"></div>
                  }
                  @for (b of placedBlocks(col); track b.item.id) {
                    <div class="absolute inset-x-1 overflow-hidden rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-600"
                      style="background: repeating-linear-gradient(45deg,#e2e8f0,#e2e8f0 6px,#f8fafc 6px,#f8fafc 12px)"
                      [style.top.px]="b.top" [style.height.px]="b.height" (click)="removeBlock($event, b.item)"
                      [attr.title]="'Bloqueo ' + b.item.start_local + '–' + b.item.end_local">
                      <strong>Bloqueado</strong> {{ b.item.start_local }}–{{ b.item.end_local }} @if (b.item.reason) { · {{ b.item.reason }} }
                    </div>
                  }
                  @for (p of placedAppointments(col); track p.item.id) {
                    <a class="absolute overflow-hidden rounded border-l-4 bg-white px-1.5 py-0.5 text-[11px] leading-tight text-slate-800 shadow-sm hover:no-underline hover:shadow"
                      [style.border-left-color]="p.item.professional.color" [style.top.px]="p.top" [style.height.px]="p.height"
                      [style.left]="'calc(' + (100 * p.lane / p.lanes) + '% + 2px)'" [style.width]="'calc(' + (100 / p.lanes) + '% - 4px)'"
                      [class.opacity-50]="p.item.status === 'canceled' || p.item.status === 'expired'"
                      [routerLink]="['/agenda/appointments', p.item.id]" (click)="$event.stopPropagation()"
                      [attr.draggable]="draggable(p.item)" (dragstart)="dragStart($event, p.item)"
                      [attr.title]="p.item.start_local + '–' + p.item.end_local + ' · ' + statusLabel(p.item)">
                      <strong>{{ p.item.start_local }}</strong> {{ p.item.client?.name || 'Sin cliente' }}
                      <span class="block truncate text-slate-500">{{ p.item.service_name }}@if (mode() === 'week' || group() === 'resources') { · {{ p.item.professional.display_name }} }</span>
                    </a>
                  }
                </div>
              </div>
            }
          </div>
        </div>
        <p class="text-xs text-slate-500">
          @if (canMove()) { Arrastra una cita para moverla (el servidor confirma que el horario esté libre). }
          @if (canBlock()) { Haz clic en un espacio vacío para bloquearlo; clic en un bloqueo para quitarlo. }
          Gris = fuera de horario.
        </p>
      }
    }
  }
</section>
`,
})
export class AgendaCalendarComponent implements OnInit {
  private readonly api = inject(AgendaCalendarService);
  private readonly appointments = inject(AgendaAppointmentsService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly ppm = PX_PER_MIN;
  readonly weekdays = WEEKDAY_SHORT;
  readonly modes: { value: Mode; label: string }[] = [
    { value: 'day', label: 'Día' }, { value: 'week', label: 'Semana' }, { value: 'month', label: 'Mes' },
  ];

  readonly branches = signal<AgendaBranch[]>([]);
  readonly services = signal<AgendaServiceItem[]>([]);
  readonly branchId = signal<number | null>(null);
  readonly mode = signal<Mode>('day');
  readonly group = signal<Group>('professionals');
  readonly proFilter = signal<number | null>(null);
  readonly date = signal<string>(new Date().toISOString().slice(0, 10));
  readonly showCanceled = signal(false);
  readonly view = signal<CalendarView | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly panel = signal<'block' | 'walkin' | null>(null);

  blockForm = { kind: 'professional' as 'professional' | 'resource', target: null as number | null, date: '', from: '', to: '', reason: '' };
  walkIn = { serviceId: null as number | null, professionalId: null as number | null,
    status: 'checked_in' as 'checked_in' | 'in_progress', firstName: '', phone: '', notes: '' };
  private walkInKey = crypto.randomUUID();
  private dragging: { id: number; grabMinutes: number } | null = null;
  private dateSetFromBranch = false;

  readonly canMove = () => this.auth.hasPermission('agenda.reschedule') && !this.auth.delegatedAccess();
  readonly canBlock = () => this.auth.hasPermission('agenda.update') && !this.auth.delegatedAccess();
  readonly canWalkIn = () => this.auth.hasPermission('agenda.create') && !this.auth.delegatedAccess();

  readonly activePros = computed(() => (this.view()?.professionals ?? []).filter(p => p.status === 'active'));
  readonly activeResources = computed(() => (this.view()?.resources ?? []).filter(r => r.status === 'active'));

  readonly columns = computed<Column[]>(() => {
    const v = this.view();
    if (!v || this.mode() === 'month') return [];
    const hours = v.hours;
    if (this.mode() === 'day') {
      const d = this.date();
      if (this.group() === 'resources') {
        return v.resources.map(r => ({
          key: `r${r.id}`, label: r.name, sub: `${r.resource_type}${r.status === 'active' ? '' : ' · inactivo'}`, date: d,
          color: null, professionalId: null, resourceId: r.id, working: hours?.branch[d] ?? [],
        }));
      }
      return this.activePros().map(p => ({
        key: `p${p.id}`, label: p.display_name, sub: '', date: d, color: p.color, professionalId: p.id, resourceId: null,
        working: hours?.professionals[String(p.id)]?.[d] ?? [],
      }));
    }
    const pro = this.proFilter();
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(v.from, i);
      return {
        key: d, label: `${WEEKDAY_SHORT[i]} ${Number(d.slice(8))}`, sub: d, date: d, color: null,
        professionalId: pro, resourceId: null,
        working: pro ? hours?.professionals[String(pro)]?.[d] ?? [] : hours?.branch[d] ?? [],
      };
    });
  });

  /** Rango visible (minutos locales): horario de la sucursal y citas del rango, redondeado a horas. */
  readonly range = computed(() => {
    const v = this.view();
    let start = 8 * 60, end = 20 * 60;
    if (v?.hours) {
      const all = Object.values(v.hours.branch).flat();
      if (all.length) {
        start = Math.min(...all.map(i => toMinutes(i.opens_at)));
        end = Math.max(...all.map(i => toMinutes(i.closes_at)));
      }
    }
    for (const col of this.columns()) {
      for (const a of this.appointmentsIn(col)) {
        const [s, e] = this.span(a.start_at, a.end_at, col.date);
        start = Math.min(start, s);
        end = Math.max(end, e);
      }
    }
    return { start: Math.floor(start / 60) * 60, end: Math.min(24 * 60, Math.ceil(end / 60) * 60) };
  });

  readonly gridHeight = computed(() => (this.range().end - this.range().start) * PX_PER_MIN);
  readonly hourMarks = computed(() => {
    const marks: number[] = [];
    for (let m = this.range().start; m <= this.range().end; m += 60) marks.push(m);
    return marks;
  });

  readonly hourLabels = computed(() => this.hourMarks().filter(h => h > this.range().start && h < this.range().end));

  readonly monthCells = computed<MonthCell[]>(() => {
    const v = this.view();
    if (!v || this.mode() !== 'month') return [];
    const month = this.date().slice(0, 7);
    const today = zonedParts(new Date().toISOString(), v.timezone).date;
    return Array.from({ length: 42 }, (_, i) => {
      const d = addDays(v.from, i);
      return { date: d, day: Number(d.slice(8)), inMonth: d.startsWith(month), today: d === today,
        items: v.appointments.filter(a => a.date_local === d) };
    });
  });

  readonly title = computed(() => {
    const d = this.date();
    const [y, m, day] = d.split('-').map(Number);
    if (this.mode() === 'month') return `${MONTHS[m - 1]} de ${y}`;
    if (this.mode() === 'week') {
      const start = this.weekStart(d);
      return `Semana del ${Number(start.slice(8))} de ${MONTHS[Number(start.slice(5, 7)) - 1]} de ${start.slice(0, 4)}`;
    }
    return `${WEEKDAY_SHORT[weekday(d)]} ${day} de ${MONTHS[m - 1]} de ${y}`;
  });

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({
      next: b => { this.branches.set(b); this.branchId.set(b[0]?.id ?? null); this.load(); },
      error: e => this.error.set(calendarErrorMessage(e)),
    });
  }

  load(): void {
    const branchId = this.branchId();
    if (!branchId) return;
    const [from, to] = this.bounds();
    this.loading.set(true);
    this.error.set(null);
    this.api.view(branchId, from, to, this.showCanceled()).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: v => {
        if (!this.dateSetFromBranch) {
          // Primera carga: «hoy» en la zona de la sucursal (no la del navegador).
          this.dateSetFromBranch = true;
          const today = zonedParts(new Date().toISOString(), v.timezone).date;
          if (today !== this.date()) { this.date.set(today); this.load(); return; }
        }
        this.view.set(v);
      },
      error: e => { this.view.set(null); this.error.set(calendarErrorMessage(e)); },
    });
    this.catalog.listServices({ branchId }).subscribe({ next: s => this.services.set(s), error: () => undefined });
  }

  private bounds(): [string, string] {
    const d = this.date();
    if (this.mode() === 'day') return [d, d];
    if (this.mode() === 'week') { const s = this.weekStart(d); return [s, addDays(s, 6)]; }
    const first = this.weekStart(`${d.slice(0, 7)}-01`);
    return [first, addDays(first, 41)];
  }

  private weekStart(d: string): string { return addDays(d, -weekday(d)); }

  setMode(m: Mode): void { this.mode.set(m); this.load(); }
  pick(d: string): void { if (d) { this.date.set(d); this.load(); } }
  openDay(d: string): void { this.date.set(d); this.mode.set('day'); this.load(); }

  goToday(): void {
    const tz = this.view()?.timezone;
    this.date.set(tz ? zonedParts(new Date().toISOString(), tz).date : new Date().toISOString().slice(0, 10));
    this.load();
  }

  move(step: number): void {
    const d = this.date();
    if (this.mode() === 'month') {
      const [y, m] = d.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 10);
      this.date.set(next);
    } else {
      this.date.set(addDays(d, step * (this.mode() === 'week' ? 7 : 1)));
    }
    this.load();
  }

  /** AGENDA-CALENDAR-02: descarga las citas del periodo visible (en semana, del profesional filtrado). */
  exportIcs(): void {
    const v = this.view();
    if (!v) return;
    const pro = this.mode() === 'week' ? this.proFilter() : null;
    this.appointments.calendarIcs(v.branch_id, v.from, v.to, pro).subscribe({
      next: blob => saveBlob(blob, `agenda-${v.from}-${v.to}.ics`),
      error: e => this.error.set(calendarErrorMessage(e)),
    });
  }

  // ------------------------------------------------------------------------------------------- dibujo

  private span(startIso: string, endIso: string, date: string): [number, number] {
    const tz = this.view()!.timezone;
    const s = zonedParts(startIso, tz), e = zonedParts(endIso, tz);
    return [s.date < date ? 0 : s.minutes, e.date > date ? 24 * 60 : e.minutes];
  }

  private appointmentsIn(col: Column): CalendarAppointment[] {
    const v = this.view();
    if (!v) return [];
    const tz = v.timezone;
    return v.appointments.filter(a => {
      const s = zonedParts(a.start_at, tz).date, e = zonedParts(a.end_at, tz).date;
      if (s > col.date || e < col.date) return false;
      if (col.resourceId !== null) return a.resource_ids.includes(col.resourceId);
      if (col.professionalId !== null) return a.professional.id === col.professionalId;
      return true;
    });
  }

  placedAppointments(col: Column): Placed<CalendarAppointment>[] {
    return this.place(this.appointmentsIn(col).map(a => ({ item: a, span: this.span(a.start_at, a.end_at, col.date) })));
  }

  placedBlocks(col: Column): Placed<CalendarBlock>[] {
    const v = this.view();
    if (!v) return [];
    const blocks = v.blocks.filter(b => {
      const s = zonedParts(b.starts_at, v.timezone).date, e = zonedParts(b.ends_at, v.timezone).date;
      if (s > col.date || e < col.date) return false;
      if (col.resourceId !== null) return b.resource_id === col.resourceId;
      if (col.professionalId !== null) return b.professional_id === col.professionalId;
      return this.mode() === 'week' ? b.professional_id !== null : false;
    });
    return this.place(blocks.map(b => ({ item: b, span: this.span(b.starts_at, b.ends_at, col.date) })));
  }

  /** Carriles para citas que se empalman en la misma columna (p. ej. semana con todos los profesionales). */
  private place<T>(rows: { item: T; span: [number, number] }[]): Placed<T>[] {
    const { start, end } = this.range();
    const sorted = [...rows].sort((a, b) => a.span[0] - b.span[0] || a.span[1] - b.span[1]);
    const out: Placed<T>[] = [];
    let group: Placed<T>[] = [], laneEnds: number[] = [], groupEnd = -1;
    const flush = () => { for (const p of group) p.lanes = laneEnds.length; group = []; laneEnds = []; };
    for (const r of sorted) {
      const [s, e] = [Math.max(r.span[0], start), Math.min(r.span[1], end)];
      if (s >= groupEnd) flush();
      let lane = laneEnds.findIndex(x => x <= s);
      if (lane < 0) { lane = laneEnds.length; laneEnds.push(e); } else { laneEnds[lane] = e; }
      groupEnd = Math.max(groupEnd, e);
      const placed = { item: r.item, top: (s - start) * PX_PER_MIN, height: Math.max(18, (e - s) * PX_PER_MIN - 2), lane, lanes: 1 };
      group.push(placed);
      out.push(placed);
    }
    flush();
    return out;
  }

  min(hhmm: string): number { return toMinutes(hhmm); }
  label(minutes: number): string { return fromMinutes(minutes); }
  statusLabel(a: CalendarAppointment): string { return a.hold_expired ? STATUS_LABELS.expired : STATUS_LABELS[a.status]; }

  // ------------------------------------------------------------------------------------------- arrastrar y soltar

  draggable(a: CalendarAppointment): boolean { return this.canMove() && a.can_move; }

  dragStart(event: DragEvent, a: CalendarAppointment): void {
    if (!this.draggable(a)) { event.preventDefault(); return; }
    const card = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.dragging = { id: a.id, grabMinutes: (event.clientY - card.top) / PX_PER_MIN };
    event.dataTransfer?.setData('text/plain', String(a.id));
  }

  allowDrop(event: DragEvent): void { if (this.dragging) event.preventDefault(); }

  drop(event: DragEvent, col: Column): void {
    event.preventDefault();
    const drag = this.dragging, v = this.view();
    this.dragging = null;
    if (!drag || !v) return;
    const a = v.appointments.find(x => x.id === drag.id);
    if (!a) return;
    const minutes = this.minutesAt(event, col, drag.grabMinutes);
    const startAt = zonedToUtcIso(col.date, minutes, v.timezone);
    const professionalId = col.professionalId ?? a.professional.id;
    const proName = v.professionals.find(p => p.id === professionalId)?.display_name ?? '';
    if (Date.parse(startAt) === Date.parse(a.start_at) && professionalId === a.professional.id) return;
    if (!confirm(`¿Mover la cita de ${a.client?.name || 'sin cliente'} al ${col.date} a las ${fromMinutes(minutes)} con ${proName}?`)) return;
    const payload: { start_at: string; professional_id?: number } = { start_at: startAt };
    if (professionalId !== a.professional.id) payload.professional_id = professionalId;
    this.busy.set(true);
    this.appointments.reschedule(a.id, payload).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.notice.set('Cita movida.'); this.error.set(null); this.load(); },
      error: e => { this.notice.set(null); this.error.set(calendarErrorMessage(e)); },
    });
  }

  /** Minutos locales en la posición del puntero, alineados al intervalo de la agenda desde medianoche. */
  private minutesAt(event: MouseEvent, col: Column, grab = 0): number {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const raw = this.range().start + (event.clientY - rect.top) / PX_PER_MIN - grab;
    const step = this.view()?.slot_interval_minutes ?? 15;
    return Math.max(0, Math.min(24 * 60 - step, Math.round(raw / step) * step));
  }

  // ------------------------------------------------------------------------------------------- bloqueos y walk-ins

  openPanel(kind: 'block' | 'walkin'): void {
    this.notice.set(null);
    if (kind === 'block') {
      this.blockForm = { kind: 'professional', target: this.activePros()[0]?.id ?? null, date: this.date(),
        from: '14:00', to: '15:00', reason: '' };
    } else {
      this.walkInKey = crypto.randomUUID();
    }
    this.panel.set(kind);
  }

  clickColumn(event: MouseEvent, col: Column): void {
    if (!this.canBlock()) return;
    const start = this.minutesAt(event, col);
    this.blockForm = {
      kind: col.resourceId !== null ? 'resource' : 'professional',
      target: col.resourceId ?? col.professionalId ?? this.activePros()[0]?.id ?? null,
      date: col.date, from: fromMinutes(start), to: fromMinutes(Math.min(start + 60, 24 * 60 - 5)), reason: '',
    };
    this.panel.set('block');
  }

  saveBlock(): void {
    const v = this.view(), f = this.blockForm;
    if (!v || !f.target || !f.date || !f.from || !f.to) { this.error.set('Completa el bloqueo: a quién, fecha y horas.'); return; }
    if (toMinutes(f.to) <= toMinutes(f.from)) { this.error.set('La hora final debe ser después de la inicial.'); return; }
    const payload: BlockPayload = {
      branch_id: v.branch_id, starts_at: zonedToUtcIso(f.date, toMinutes(f.from), v.timezone),
      ends_at: zonedToUtcIso(f.date, toMinutes(f.to), v.timezone),
    };
    if (f.kind === 'professional') payload.professional_id = f.target; else payload.resource_id = f.target;
    if (f.reason.trim()) payload.reason = f.reason.trim();
    this.busy.set(true);
    this.api.createBlock(payload).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.panel.set(null); this.error.set(null); this.notice.set('Horario bloqueado.'); this.load(); },
      error: e => this.error.set(calendarErrorMessage(e)),
    });
  }

  removeBlock(event: MouseEvent, b: CalendarBlock): void {
    event.stopPropagation();
    if (!this.canBlock()) return;
    if (!confirm(`¿Quitar el bloqueo de ${b.start_local} a ${b.end_local}${b.reason ? ` (${b.reason})` : ''}?`)) return;
    this.api.deleteBlock(b.id).subscribe({
      next: () => { this.notice.set('Bloqueo quitado.'); this.load(); },
      error: e => this.error.set(calendarErrorMessage(e)),
    });
  }

  saveWalkIn(): void {
    const v = this.view(), w = this.walkIn;
    if (!v || !w.serviceId) return;
    const payload: WalkInPayload = { branch_id: v.branch_id, service_id: w.serviceId, status: w.status };
    if (w.professionalId) payload.professional_id = w.professionalId;
    if (w.notes.trim()) payload.notes = w.notes.trim();
    if (w.firstName.trim()) {
      if (!w.phone.trim()) { this.error.set('Para guardar al cliente agrega su teléfono, o deja el nombre vacío.'); return; }
      payload.client = { first_name: w.firstName.trim(), phone: w.phone.trim() };
    }
    this.busy.set(true);
    this.api.walkIn(payload, this.walkInKey).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: a => {
        this.panel.set(null);
        this.walkIn = { serviceId: null, professionalId: null, status: 'checked_in', firstName: '', phone: '', notes: '' };
        this.router.navigate(['/agenda/appointments', a.id]);
      },
      error: e => {
        if (e?.error?.error !== 'idempotency_retry_required') this.walkInKey = crypto.randomUUID();
        this.error.set(e?.error?.error === 'slot_unavailable'
          ? 'No hay un profesional libre ahora mismo para ese servicio (horario, citas, bloqueos o recursos).'
          : calendarErrorMessage(e));
      },
    });
  }
}
