import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService, WEEKDAYS } from '../../../services/agenda-branches.service';
import {
  AgendaCatalogService, AgendaProfessional, AgendaProfessionalInput, AgendaServiceItem, HOURS_REASON_LABELS,
  ProfessionalHoursDay, ProfessionalInterval, TIME_OFF_LABELS, TimeOff, TimeOffKind, catalogErrorMessage,
} from '../../../services/agenda-catalog.service';

interface ServiceRow { service: AgendaServiceItem; selected: boolean; custom_price: string; custom_duration: number | null; }
interface DayRow { weekday: number; label: string; intervals: { branch_id: number | null; opens_at: string; closes_at: string }[]; }
interface ProForm { display_name: string; user_id: number | null; email: string; phone: string; bio: string; color: string; online_booking: boolean; }

const EMPTY: ProForm = { display_name: '', user_id: null, email: '', phone: '', bio: '', color: '#2563EB', online_booking: true };

/** AGENDA-CATALOG-01: alta y edición de profesional, servicios, sucursales, horario semanal, ausencias y disponibilidad. */
@Component({
  selector: 'app-agenda-professional-detail',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <header class="space-y-1">
    <a routerLink="/agenda/professionals" class="text-sm font-semibold text-blue-700 underline">← Profesionales</a>
    <h1 class="page-title">{{ pro() ? pro()!.display_name : 'Nuevo profesional' }}</h1>
    @if (pro()?.status === 'inactive') {
      <p class="text-sm font-medium text-amber-700">Este profesional está desactivado: no tiene disponibilidad.</p>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else {
    <form class="space-y-6" (ngSubmit)="save()">
      <fieldset class="card grid gap-4 sm:grid-cols-2" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Datos del profesional</legend>
        <h2 class="text-lg font-semibold text-slate-900 sm:col-span-2">Datos generales</h2>
        <div>
          <label class="form-label" for="p-name">Nombre a mostrar *</label>
          <input id="p-name" name="name" class="form-control" maxlength="120" required [(ngModel)]="form.display_name" />
        </div>
        <div>
          <label class="form-label" for="p-user">Cuenta de EasiAcc</label>
          <select id="p-user" name="user" class="form-control" [(ngModel)]="form.user_id">
            <option [ngValue]="null">Sin cuenta</option>
            @for (m of members(); track m.user_id) { <option [ngValue]="m.user_id">{{ m.email }}</option> }
          </select>
          <p class="form-hint">Opcional: vincúlalo a un miembro de tu equipo.</p>
        </div>
        <div>
          <label class="form-label" for="p-email">Correo</label>
          <input id="p-email" name="email" type="email" class="form-control" maxlength="160" [(ngModel)]="form.email" />
        </div>
        <div>
          <label class="form-label" for="p-phone">Teléfono</label>
          <input id="p-phone" name="phone" class="form-control" maxlength="30" [(ngModel)]="form.phone" />
        </div>
        <div>
          <label class="form-label" for="p-color">Color en el calendario</label>
          <input id="p-color" name="color" type="color" class="h-10 w-20 rounded border border-slate-300" [(ngModel)]="form.color" />
        </div>
        <label class="inline-flex items-center gap-2 self-end text-sm text-slate-700">
          <input type="checkbox" name="online" [(ngModel)]="form.online_booking" /> Acepta reservas en línea
        </label>
        <div class="sm:col-span-2">
          <label class="form-label" for="p-bio">Presentación</label>
          <textarea id="p-bio" name="bio" class="form-control" rows="2" maxlength="1000" [(ngModel)]="form.bio"></textarea>
        </div>
      </fieldset>

      <fieldset class="card space-y-3" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Sucursales y servicios</legend>
        <h2 class="text-lg font-semibold text-slate-900">Sucursales</h2>
        <div class="flex flex-wrap gap-4">
          @for (b of branches(); track b.id) {
            <label class="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" [name]="'b-' + b.id" [checked]="branchIds.has(b.id)" (change)="toggleBranch(b.id)" /> {{ b.name }}
            </label>
          } @empty { <p class="text-sm text-slate-500">Registra una sucursal primero.</p> }
        </div>
        <h2 class="pt-2 text-lg font-semibold text-slate-900">Servicios que realiza</h2>
        <p class="text-sm text-slate-500">Deja vacíos precio y duración para usar los del servicio.</p>
        <div class="divide-y divide-slate-100">
          @for (row of serviceRows; track row.service.id; let i = $index) {
            <div class="grid gap-2 py-2 sm:grid-cols-[2fr_1fr_1fr] sm:items-center">
              <label class="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" [name]="'s-' + i" [(ngModel)]="row.selected" />
                {{ row.service.name }} <span class="text-xs text-slate-500">({{ row.service.duration_minutes }} min · {{ row.service.price }} {{ row.service.currency }})</span>
              </label>
              @if (row.selected) {
                <div>
                  <label class="sr-only" [for]="'sp-' + i">Precio especial de {{ row.service.name }}</label>
                  <input class="form-control" inputmode="decimal" placeholder="Precio especial" [id]="'sp-' + i" [name]="'sp-' + i" [(ngModel)]="row.custom_price" />
                </div>
                <div>
                  <label class="sr-only" [for]="'sd-' + i">Duración especial de {{ row.service.name }}</label>
                  <input class="form-control" type="number" min="5" max="720" step="5" placeholder="Duración (min)" [id]="'sd-' + i" [name]="'sd-' + i" [(ngModel)]="row.custom_duration" />
                </div>
              }
            </div>
          } @empty { <p class="py-2 text-sm text-slate-500">No hay servicios activos.</p> }
        </div>
      </fieldset>

      @if (canManage()) {
        <div class="flex flex-wrap justify-end gap-2">
          @if (pro()) {
            <button type="button" class="btn-secondary" (click)="toggleStatus()" [disabled]="saving()">{{ pro()!.status === 'active' ? 'Desactivar' : 'Reactivar' }}</button>
          }
          <button type="submit" class="btn-primary" [disabled]="saving() || !form.display_name.trim()">
            {{ saving() ? 'Guardando…' : (pro() ? 'Guardar cambios' : 'Crear profesional') }}
          </button>
        </div>
      }
    </form>

    @if (pro()) {
      <form class="card space-y-4" (ngSubmit)="saveSchedule()">
        <h2 class="text-lg font-semibold text-slate-900">Horario semanal</h2>
        <p class="text-sm text-slate-500">Hora local de cada sucursal. No puede estar en dos sucursales a la misma hora.</p>
        @if (!assignedBranches().length) {
          <p class="text-sm text-amber-700">Asigna al menos una sucursal y guarda para definir su horario.</p>
        } @else {
          <div class="divide-y divide-slate-100">
            @for (day of days(); track day.weekday) {
              <div class="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
                <p class="w-28 shrink-0 text-sm font-medium text-slate-900">{{ day.label }}</p>
                <div class="flex-1 space-y-2">
                  @for (it of day.intervals; track $index; let i = $index) {
                    <div class="flex flex-wrap items-center gap-2">
                      <label class="sr-only" [for]="'pb' + day.weekday + '-' + i">Sucursal</label>
                      <select class="form-control w-44" [id]="'pb' + day.weekday + '-' + i" [name]="'pb' + day.weekday + '-' + i" [(ngModel)]="it.branch_id" [disabled]="!canManage()">
                        @for (b of assignedBranches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
                      </select>
                      <label class="sr-only" [for]="'po' + day.weekday + '-' + i">Entra</label>
                      <input type="time" class="form-control w-32" [id]="'po' + day.weekday + '-' + i" [name]="'po' + day.weekday + '-' + i" [(ngModel)]="it.opens_at" [disabled]="!canManage()" />
                      <span class="text-sm text-slate-500">a</span>
                      <label class="sr-only" [for]="'pc' + day.weekday + '-' + i">Sale</label>
                      <input type="time" class="form-control w-32" [id]="'pc' + day.weekday + '-' + i" [name]="'pc' + day.weekday + '-' + i" [(ngModel)]="it.closes_at" [disabled]="!canManage()" />
                      @if (canManage()) { <button type="button" class="text-sm font-semibold text-red-700 underline" (click)="removeInterval(day, i)">Quitar</button> }
                    </div>
                  } @empty { <p class="text-sm text-slate-500">No trabaja</p> }
                  @if (canManage() && day.intervals.length < 6) {
                    <button type="button" class="text-sm font-semibold text-blue-700 underline" (click)="addInterval(day)">+ Agregar horario</button>
                  }
                </div>
              </div>
            }
          </div>
          @if (canManage()) {
            <div class="flex flex-wrap justify-end gap-2">
              <button type="button" class="btn-secondary" (click)="copyMonday()">Copiar lunes a martes–viernes</button>
              <button type="submit" class="btn-primary" [disabled]="saving()">Guardar horario</button>
            </div>
          }
        }
      </form>

      <div class="card space-y-4">
        <h2 class="text-lg font-semibold text-slate-900">Ausencias</h2>
        @if (canManage()) {
          <form class="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2" (ngSubmit)="addTimeOff()">
            <div>
              <label class="form-label" for="to-kind">Motivo</label>
              <select id="to-kind" name="toKind" class="form-control" [(ngModel)]="timeOff.kind">
                @for (k of timeOffKinds; track k) { <option [value]="k">{{ timeOffLabel(k) }}</option> }
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="form-label" for="to-start">Desde *</label>
                <input id="to-start" name="toStart" type="date" class="form-control" required [(ngModel)]="timeOff.starts_on" />
              </div>
              <div>
                <label class="form-label" for="to-end">Hasta</label>
                <input id="to-end" name="toEnd" type="date" class="form-control" [(ngModel)]="timeOff.ends_on" />
              </div>
            </div>
            <label class="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="toAllDay" [(ngModel)]="timeOff.all_day" /> Todo el día</label>
            @if (!timeOff.all_day) {
              <div class="flex items-end gap-2">
                <div><label class="form-label" for="to-from">De</label><input id="to-from" name="toFrom" type="time" class="form-control" [(ngModel)]="timeOff.starts_time" /></div>
                <div><label class="form-label" for="to-to">A</label><input id="to-to" name="toTo" type="time" class="form-control" [(ngModel)]="timeOff.ends_time" /></div>
              </div>
            }
            <div class="sm:col-span-2">
              <label class="form-label" for="to-reason">Nota</label>
              <input id="to-reason" name="toReason" class="form-control" maxlength="200" [(ngModel)]="timeOff.reason" />
            </div>
            <div class="flex justify-end sm:col-span-2">
              <button type="submit" class="btn-secondary" [disabled]="saving() || !timeOff.starts_on">Registrar ausencia</button>
            </div>
          </form>
        }
        <ul class="divide-y divide-slate-100">
          @for (t of timeOffs(); track t.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span class="font-medium">{{ timeOffRange(t) }}</span> · {{ timeOffLabel(t.kind) }}
                @if (!t.all_day) { · {{ t.starts_time }}–{{ t.ends_time }} } @if (t.reason) { <span class="text-slate-500">· {{ t.reason }}</span> }</span>
              @if (canManage()) { <button type="button" class="font-semibold text-red-700 underline" (click)="removeTimeOff(t)">Eliminar</button> }
            </li>
          } @empty { <li class="py-2 text-sm text-slate-500">Sin ausencias registradas.</li> }
        </ul>
      </div>

      @if (assignedBranches().length) {
        <div class="card space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-lg font-semibold text-slate-900">Disponibilidad (próximos 14 días)</h2>
            <label class="sr-only" for="h-branch">Sucursal</label>
            <select id="h-branch" name="hBranch" class="form-control max-w-xs" [(ngModel)]="hoursBranch" (ngModelChange)="loadHours()">
              @for (b of assignedBranches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
            </select>
          </div>
          <p class="text-sm text-slate-500">Horario de la sucursal ∩ horario del profesional − ausencias, calculado por el servidor. Aún sin citas.</p>
          <ul class="divide-y divide-slate-100">
            @for (d of hours(); track d.date) {
              <li class="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span class="font-medium text-slate-900">{{ dayLabel(d) }}</span>
                <span [class]="d.open ? 'text-slate-700' : 'text-slate-500'">{{ d.open ? intervalsText(d) : 'Sin horario' }} · <span class="text-xs">{{ reasonLabel(d.reason) }}</span></span>
              </li>
            }
          </ul>
        </div>
      }
    }
  }
</section>
`,
})
export class AgendaProfessionalDetailComponent implements OnInit {
  private readonly api = inject(AgendaCatalogService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly pro = signal<AgendaProfessional | null>(null);
  readonly branches = signal<AgendaBranch[]>([]);
  readonly members = signal<{ user_id: number; email: string }[]>([]);
  readonly days = signal<DayRow[]>(this.emptyWeek());
  readonly timeOffs = signal<TimeOff[]>([]);
  readonly hours = signal<ProfessionalHoursDay[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.professionals.manage') && !this.auth.delegatedAccess());
  readonly assignedBranches = computed(() => {
    const ids = new Set(this.pro()?.branch_ids ?? []);
    return this.branches().filter(b => ids.has(b.id));
  });
  readonly timeOffKinds = Object.keys(TIME_OFF_LABELS) as TimeOffKind[];

  form: ProForm = { ...EMPTY };
  branchIds = new Set<number>();
  serviceRows: ServiceRow[] = [];
  hoursBranch: number | null = null;
  timeOff = this.emptyTimeOff();
  private services: AgendaServiceItem[] = [];

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    if (this.canManage()) this.api.linkableMembers().subscribe({ next: m => this.members.set(m), error: () => undefined });
    const raw = this.route.snapshot.paramMap.get('id');
    this.api.listServices().subscribe({
      next: s => {
        this.services = s;
        if (!raw || raw === 'new') { this.buildServiceRows([]); this.loading.set(false); return; }
        this.api.getProfessional(Number(raw)).pipe(finalize(() => this.loading.set(false))).subscribe({
          next: p => { this.apply(p); this.loadTimeOff(); },
          error: e => this.error.set(catalogErrorMessage(e)),
        });
      },
      error: e => { this.loading.set(false); this.error.set(catalogErrorMessage(e)); },
    });
  }

  toggleBranch(id: number): void { if (this.branchIds.has(id)) this.branchIds.delete(id); else this.branchIds.add(id); }

  save(): void {
    const f = this.form;
    const opt = (v: string) => (v.trim() ? v.trim() : null);
    const payload: AgendaProfessionalInput = {
      display_name: f.display_name.trim(), user_id: f.user_id, email: opt(f.email), phone: opt(f.phone), bio: opt(f.bio),
      color: f.color, online_booking: f.online_booking, branch_ids: [...this.branchIds],
      services: this.serviceRows.filter(r => r.selected).map(r => ({
        service_id: r.service.id,
        custom_price: r.custom_price && String(r.custom_price).trim() ? String(r.custom_price).trim() : null,
        custom_duration_minutes: r.custom_duration ? Number(r.custom_duration) : null,
      })),
    };
    const current = this.pro();
    this.run(current ? this.api.updateProfessional(current.id, payload) : this.api.createProfessional(payload), p => {
      if (current) { this.apply(p); this.message.set('Profesional guardado.'); }
      else void this.router.navigate(['/agenda/professionals', p.id]);
    });
  }

  toggleStatus(): void {
    const p = this.pro();
    if (!p) return;
    const next = p.status === 'active' ? 'inactive' : 'active';
    if (next === 'inactive' && !confirm('¿Desactivar al profesional? Dejará de tener disponibilidad. No se borra nada.')) return;
    this.run(this.api.updateProfessional(p.id, { status: next }), updated => {
      this.apply(updated);
      this.message.set(next === 'active' ? 'Profesional reactivado.' : 'Profesional desactivado.');
    });
  }

  addInterval(day: DayRow): void {
    const first = this.assignedBranches()[0]?.id ?? null;
    const last = day.intervals[day.intervals.length - 1];
    day.intervals.push(last ? { branch_id: last.branch_id, opens_at: last.closes_at, closes_at: '20:00' } : { branch_id: first, opens_at: '09:00', closes_at: '18:00' });
    this.days.set([...this.days()]);
  }

  removeInterval(day: DayRow, i: number): void { day.intervals.splice(i, 1); this.days.set([...this.days()]); }

  copyMonday(): void {
    const week = this.days();
    for (const d of week.slice(1, 5)) d.intervals = week[0].intervals.map(i => ({ ...i }));
    this.days.set([...week]);
  }

  saveSchedule(): void {
    const p = this.pro();
    if (!p) return;
    const intervals = this.days().flatMap(d => d.intervals.map(i => ({ branch_id: i.branch_id as number, weekday: d.weekday, opens_at: i.opens_at, closes_at: i.closes_at })));
    this.run(this.api.setProfessionalSchedule(p.id, intervals), saved => {
      this.days.set(this.toWeek(saved));
      this.loadHours();
      this.message.set('Horario guardado.');
    });
  }

  addTimeOff(): void {
    const p = this.pro();
    if (!p) return;
    const t = this.timeOff;
    this.run(this.api.createTimeOff(p.id, {
      kind: t.kind, starts_on: t.starts_on, ...(t.ends_on ? { ends_on: t.ends_on } : {}),
      ...(t.all_day ? {} : { starts_time: t.starts_time, ends_time: t.ends_time }),
      ...(t.reason.trim() ? { reason: t.reason.trim() } : {}),
    }), () => { this.timeOff = this.emptyTimeOff(); this.loadTimeOff(); this.loadHours(); this.message.set('Ausencia registrada.'); });
  }

  removeTimeOff(t: TimeOff): void {
    const p = this.pro();
    if (!p || !confirm('¿Eliminar la ausencia?')) return;
    this.run(this.api.deleteTimeOff(p.id, t.id), () => { this.loadTimeOff(); this.loadHours(); this.message.set('Ausencia eliminada.'); });
  }

  loadHours(): void {
    const p = this.pro();
    if (!p || !this.hoursBranch) return;
    this.api.professionalHours(p.id, this.hoursBranch).subscribe({
      next: h => this.hours.set(h.days),
      error: e => this.error.set(catalogErrorMessage(e)),
    });
  }

  timeOffLabel(k: TimeOffKind): string { return TIME_OFF_LABELS[k] ?? k; }
  reasonLabel(r: string): string { return HOURS_REASON_LABELS[r] ?? r; }
  intervalsText(d: ProfessionalHoursDay): string { return d.intervals.map(i => `${i.opens_at}–${i.closes_at}`).join(', '); }
  dayLabel(d: ProfessionalHoursDay): string { return `${WEEKDAYS[d.weekday]} ${this.fmt(d.date)}`; }
  timeOffRange(t: TimeOff): string { return t.starts_on === t.ends_on ? this.fmt(t.starts_on) : `${this.fmt(t.starts_on)} – ${this.fmt(t.ends_on)}`; }

  private fmt(iso: string): string { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }

  private loadTimeOff(): void {
    const p = this.pro();
    if (!p) return;
    this.api.listTimeOff(p.id).subscribe({ next: t => this.timeOffs.set(t), error: () => undefined });
  }

  private run<T>(request: Observable<T>, done: (value: T) => void): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({ next: v => done(v), error: e => this.error.set(catalogErrorMessage(e)) });
  }

  private apply(p: AgendaProfessional): void {
    this.pro.set(p);
    this.form = { display_name: p.display_name, user_id: p.user_id, email: p.email ?? '', phone: p.phone ?? '', bio: p.bio ?? '', color: p.color, online_booking: p.online_booking };
    if (p.user_id && !this.members().some(m => m.user_id === p.user_id)) {
      this.members.set([{ user_id: p.user_id, email: `Usuario #${p.user_id} (vinculado)` }, ...this.members()]);
    }
    this.branchIds = new Set(p.branch_ids);
    this.buildServiceRows(p.services ?? []);
    if (p.schedule) this.days.set(this.toWeek(p.schedule));
    if (!this.hoursBranch || !p.branch_ids.includes(this.hoursBranch)) this.hoursBranch = p.branch_ids[0] ?? null;
    this.loadHours();
  }

  private buildServiceRows(selected: { service_id: number; custom_price: string | null; custom_duration_minutes: number | null }[]): void {
    const byId = new Map(selected.map(s => [s.service_id, s]));
    this.serviceRows = this.services.map(service => {
      const s = byId.get(service.id);
      return { service, selected: !!s, custom_price: s?.custom_price ?? '', custom_duration: s?.custom_duration_minutes ?? null };
    });
  }

  private toWeek(intervals: ProfessionalInterval[]): DayRow[] {
    const week = this.emptyWeek();
    for (const i of intervals) week[i.weekday].intervals.push({ branch_id: i.branch_id, opens_at: i.opens_at, closes_at: i.closes_at });
    return week;
  }

  private emptyWeek(): DayRow[] { return WEEKDAYS.map((label, weekday) => ({ weekday, label, intervals: [] })); }

  private emptyTimeOff() {
    return { kind: 'vacation' as TimeOffKind, starts_on: '', ends_on: '', all_day: true, starts_time: '10:00', ends_time: '12:00', reason: '' };
  }
}
