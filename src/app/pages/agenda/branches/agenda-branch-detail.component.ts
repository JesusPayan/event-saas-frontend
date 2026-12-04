import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaBranch, AgendaBranchInput, AgendaBranchesService, BranchHoursDay, ExceptionKind, ScheduleException,
  ScheduleInterval, TIMEZONES, WEEKDAYS, branchErrorMessage,
} from '../../../services/agenda-branches.service';

interface DayRow { weekday: number; label: string; intervals: { opens_at: string; closes_at: string }[]; }

interface BranchForm {
  name: string; timezone: string; phone: string; email: string; address_line: string; neighborhood: string;
  city: string; state: string; postal_code: string; notes: string;
}

const EMPTY_FORM: BranchForm = {
  name: '', timezone: '', phone: '', email: '', address_line: '', neighborhood: '', city: '', state: '',
  postal_code: '', notes: '',
};

const SOURCE_LABELS: Record<BranchHoursDay['source'], string> = {
  weekly: 'Horario normal', weekly_closed: 'Cerrado (sin horario ese día)', exception_closed: 'Cerrado (día especial)',
  exception_special_hours: 'Horario especial', branch_inactive: 'Sucursal desactivada',
};

/** AGENDA-CORE-02: alta y edición de sucursal, horario semanal, días especiales y horario efectivo. */
@Component({
  selector: 'app-agenda-branch-detail',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <header class="space-y-1">
    <a routerLink="/agenda/branches" class="text-sm font-semibold text-blue-700 underline">← Sucursales</a>
    <h1 class="page-title">{{ branch() ? branch()!.name : 'Nueva sucursal' }}</h1>
    @if (branch()?.status === 'inactive') {
      <p class="text-sm font-medium text-amber-700">Esta sucursal está desactivada: no abre ningún día ni admite recursos nuevos.</p>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else {
    <!-- Datos generales -->
    <form class="card space-y-4" (ngSubmit)="saveBranch()">
      <h2 class="text-lg font-semibold text-slate-900">Datos generales</h2>
      <fieldset class="grid gap-4 sm:grid-cols-2" [disabled]="!canManage() || saving()">
        <div class="sm:col-span-2">
          <label class="form-label" for="name">Nombre *</label>
          <input id="name" name="name" class="form-control" maxlength="120" required [(ngModel)]="form.name" />
        </div>
        <div>
          <label class="form-label" for="timezone">Zona horaria *</label>
          <select id="timezone" name="timezone" class="form-control" [(ngModel)]="form.timezone">
            @if (!branch()) { <option value="">La misma de mi empresa</option> }
            @for (tz of timezoneOptions(); track tz.value) { <option [value]="tz.value">{{ tz.label }}</option> }
          </select>
          <p class="form-hint">Los horarios se capturan en la hora local de la sucursal.</p>
        </div>
        <div>
          <label class="form-label" for="phone">Teléfono</label>
          <input id="phone" name="phone" class="form-control" maxlength="30" inputmode="tel" [(ngModel)]="form.phone" />
        </div>
        <div>
          <label class="form-label" for="email">Correo</label>
          <input id="email" name="email" type="email" class="form-control" maxlength="160" [(ngModel)]="form.email" />
        </div>
        <div>
          <label class="form-label" for="postal">Código postal</label>
          <input id="postal" name="postal" class="form-control" maxlength="10" [(ngModel)]="form.postal_code" />
        </div>
        <div class="sm:col-span-2">
          <label class="form-label" for="address">Calle y número</label>
          <input id="address" name="address" class="form-control" maxlength="200" [(ngModel)]="form.address_line" />
        </div>
        <div>
          <label class="form-label" for="neighborhood">Colonia</label>
          <input id="neighborhood" name="neighborhood" class="form-control" maxlength="120" [(ngModel)]="form.neighborhood" />
        </div>
        <div>
          <label class="form-label" for="city">Ciudad</label>
          <input id="city" name="city" class="form-control" maxlength="120" [(ngModel)]="form.city" />
        </div>
        <div>
          <label class="form-label" for="state">Estado</label>
          <input id="state" name="state" class="form-control" maxlength="120" [(ngModel)]="form.state" />
        </div>
        <div class="sm:col-span-2">
          <label class="form-label" for="notes">Notas internas</label>
          <textarea id="notes" name="notes" class="form-control" rows="2" maxlength="500" [(ngModel)]="form.notes"></textarea>
        </div>
      </fieldset>
      @if (canManage()) {
        <div class="flex flex-wrap justify-end gap-2">
          @if (branch()) {
            <button type="button" class="btn-secondary" (click)="toggleStatus()" [disabled]="saving()">
              {{ branch()!.status === 'active' ? 'Desactivar' : 'Reactivar' }}
            </button>
          }
          <button type="submit" class="btn-primary" [disabled]="saving() || !form.name.trim()">
            {{ saving() ? 'Guardando…' : (branch() ? 'Guardar cambios' : 'Crear sucursal') }}
          </button>
        </div>
      }
    </form>

    @if (branch()) {
      <!-- Horario semanal -->
      <form class="card space-y-4" (ngSubmit)="saveSchedule()">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold text-slate-900">Horario semanal</h2>
          @if (canManage()) {
            <button type="button" class="btn-secondary text-sm" (click)="copyMondayToWeekdays()">Copiar lunes a martes–viernes</button>
          }
        </div>
        <p class="text-sm text-slate-500">Hora local ({{ branch()!.timezone }}). Para un descanso, agrega dos horarios el mismo día.
          Un día sin horarios queda cerrado.</p>
        <div class="divide-y divide-slate-100">
          @for (day of days(); track day.weekday) {
            <div class="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
              <p class="w-28 shrink-0 text-sm font-medium text-slate-900">{{ day.label }}</p>
              <div class="flex-1 space-y-2">
                @for (it of day.intervals; track $index; let i = $index) {
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="sr-only" [for]="'o' + day.weekday + '-' + i">{{ day.label }}: abre</label>
                    <input type="time" class="form-control w-32" [id]="'o' + day.weekday + '-' + i" [name]="'o' + day.weekday + '-' + i"
                      [(ngModel)]="it.opens_at" [disabled]="!canManage()" required />
                    <span class="text-sm text-slate-500">a</span>
                    <label class="sr-only" [for]="'c' + day.weekday + '-' + i">{{ day.label }}: cierra</label>
                    <input type="time" class="form-control w-32" [id]="'c' + day.weekday + '-' + i" [name]="'c' + day.weekday + '-' + i"
                      [(ngModel)]="it.closes_at" [disabled]="!canManage()" required />
                    @if (canManage()) {
                      <button type="button" class="text-sm font-semibold text-red-700 underline" (click)="removeInterval(day, i)">Quitar</button>
                    }
                  </div>
                } @empty {
                  <p class="text-sm text-slate-500">Cerrado</p>
                }
                @if (canManage() && day.intervals.length < 6) {
                  <button type="button" class="text-sm font-semibold text-blue-700 underline" (click)="addInterval(day)">+ Agregar horario</button>
                }
              </div>
            </div>
          }
        </div>
        @if (canManage()) {
          <div class="flex justify-end">
            <button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar horario' }}</button>
          </div>
        }
      </form>

      <!-- Días especiales -->
      <div class="card space-y-4">
        <h2 class="text-lg font-semibold text-slate-900">Días especiales</h2>
        <p class="text-sm text-slate-500">Festivos, vacaciones o días con horario distinto. Reemplazan el horario semanal en esas fechas.</p>
        @if (canManage()) {
          <form class="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2" (ngSubmit)="addException()">
            <div>
              <label class="form-label" for="ex-start">Desde *</label>
              <input id="ex-start" name="exStart" type="date" class="form-control" required [(ngModel)]="exception.starts_on" />
            </div>
            <div>
              <label class="form-label" for="ex-end">Hasta</label>
              <input id="ex-end" name="exEnd" type="date" class="form-control" [(ngModel)]="exception.ends_on" />
              <p class="form-hint">Vacío = un solo día.</p>
            </div>
            <div>
              <label class="form-label" for="ex-kind">Tipo</label>
              <select id="ex-kind" name="exKind" class="form-control" [(ngModel)]="exception.kind">
                <option value="closed">Cerrado</option>
                <option value="special_hours">Horario especial</option>
              </select>
            </div>
            @if (exception.kind === 'special_hours') {
              <div class="flex items-end gap-2">
                <div>
                  <label class="form-label" for="ex-open">Abre</label>
                  <input id="ex-open" name="exOpen" type="time" class="form-control" required [(ngModel)]="exception.opens_at" />
                </div>
                <div>
                  <label class="form-label" for="ex-close">Cierra</label>
                  <input id="ex-close" name="exClose" type="time" class="form-control" required [(ngModel)]="exception.closes_at" />
                </div>
              </div>
            }
            <div class="sm:col-span-2">
              <label class="form-label" for="ex-reason">Motivo</label>
              <input id="ex-reason" name="exReason" class="form-control" maxlength="200" placeholder="Ej. Día de la Independencia"
                [(ngModel)]="exception.reason" />
            </div>
            <div class="flex justify-end sm:col-span-2">
              <button type="submit" class="btn-secondary" [disabled]="saving() || !exception.starts_on">Agregar día especial</button>
            </div>
          </form>
        }
        <ul class="divide-y divide-slate-100">
          @for (ex of exceptions(); track ex.id) {
            <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span class="font-medium text-slate-900">{{ range(ex) }}</span> ·
                {{ ex.kind === 'closed' ? 'Cerrado' : 'De ' + ex.opens_at + ' a ' + ex.closes_at }}
                @if (ex.reason) { <span class="text-slate-500">· {{ ex.reason }}</span> }
              </span>
              @if (canManage()) {
                <button type="button" class="font-semibold text-red-700 underline" (click)="removeException(ex)">Eliminar</button>
              }
            </li>
          } @empty {
            <li class="py-2 text-sm text-slate-500">No hay días especiales próximos.</li>
          }
        </ul>
      </div>

      <!-- Horario efectivo -->
      <div class="card space-y-3">
        <h2 class="text-lg font-semibold text-slate-900">Próximos 14 días</h2>
        <p class="text-sm text-slate-500">Así quedará abierta la sucursal, calculado por el servidor con el horario y los días especiales.</p>
        <ul class="divide-y divide-slate-100">
          @for (d of hours(); track d.date) {
            <li class="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span class="font-medium text-slate-900">{{ dayLabel(d) }}</span>
              <span [class]="d.open ? 'text-slate-700' : 'text-slate-500'">
                {{ d.open ? intervalsText(d) : 'Cerrado' }} · <span class="text-xs">{{ sourceLabel(d) }}</span>
              </span>
            </li>
          }
        </ul>
      </div>
    }
  }
</section>
`,
})
export class AgendaBranchDetailComponent implements OnInit {
  private readonly api = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly branch = signal<AgendaBranch | null>(null);
  readonly days = signal<DayRow[]>(this.emptyWeek());
  readonly exceptions = signal<ScheduleException[]>([]);
  readonly hours = signal<BranchHoursDay[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.branches.manage') && !this.auth.delegatedAccess());
  readonly timezoneOptions = signal(TIMEZONES);

  form: BranchForm = { ...EMPTY_FORM };
  exception: { starts_on: string; ends_on: string; kind: ExceptionKind; opens_at: string; closes_at: string; reason: string } =
    this.emptyException();

  ngOnInit(): void {
    const raw = this.route.snapshot.paramMap.get('id');
    if (!raw || raw === 'new') {
      this.loading.set(false);
      return;
    }
    this.load(Number(raw));
  }

  private load(id: number): void {
    this.loading.set(true);
    this.api.getBranch(id).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: b => { this.applyBranch(b); this.loadHours(); },
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  saveBranch(): void {
    const payload = this.payload();
    const current = this.branch();
    this.run(current ? this.api.updateBranch(current.id, payload) : this.api.createBranch(payload), b => {
      if (current) {
        this.applyBranch(b);
        this.message.set('Sucursal guardada.');
      } else {
        void this.router.navigate(['/agenda/branches', b.id]);
      }
    });
  }

  toggleStatus(): void {
    const b = this.branch();
    if (!b) return;
    const next = b.status === 'active' ? 'inactive' : 'active';
    if (next === 'inactive' && !confirm('¿Desactivar la sucursal? Dejará de abrir y no admitirá recursos nuevos. No se borra nada.')) return;
    this.run(this.api.updateBranch(b.id, { status: next }), updated => {
      this.applyBranch(updated);
      this.loadHours();
      this.message.set(next === 'active' ? 'Sucursal reactivada.' : 'Sucursal desactivada.');
    });
  }

  addInterval(day: DayRow): void {
    const last = day.intervals[day.intervals.length - 1];
    day.intervals.push(last ? { opens_at: last.closes_at, closes_at: '23:00' } : { opens_at: '09:00', closes_at: '18:00' });
    this.days.set([...this.days()]);
  }

  removeInterval(day: DayRow, index: number): void {
    day.intervals.splice(index, 1);
    this.days.set([...this.days()]);
  }

  copyMondayToWeekdays(): void {
    const week = this.days();
    for (const day of week.slice(1, 5)) day.intervals = week[0].intervals.map(i => ({ ...i }));
    this.days.set([...week]);
  }

  saveSchedule(): void {
    const b = this.branch();
    if (!b) return;
    const intervals: ScheduleInterval[] = this.days().flatMap(d => d.intervals.map(i => ({ weekday: d.weekday, ...i })));
    this.run(this.api.setSchedule(b.id, intervals), saved => {
      this.days.set(this.toWeek(saved));
      this.loadHours();
      this.message.set('Horario guardado.');
    });
  }

  addException(): void {
    const b = this.branch();
    if (!b) return;
    const ex = this.exception;
    this.run(this.api.createException(b.id, {
      starts_on: ex.starts_on,
      ...(ex.ends_on ? { ends_on: ex.ends_on } : {}),
      kind: ex.kind,
      ...(ex.kind === 'special_hours' ? { opens_at: ex.opens_at, closes_at: ex.closes_at } : {}),
      ...(ex.reason.trim() ? { reason: ex.reason.trim() } : {}),
    }), () => {
      this.exception = this.emptyException();
      this.loadExceptions();
      this.loadHours();
      this.message.set('Día especial agregado.');
    });
  }

  removeException(ex: ScheduleException): void {
    const b = this.branch();
    if (!b || !confirm(`¿Eliminar el día especial ${this.range(ex)}?`)) return;
    this.run(this.api.deleteException(b.id, ex.id), () => {
      this.loadExceptions();
      this.loadHours();
      this.message.set('Día especial eliminado.');
    });
  }

  range(ex: ScheduleException): string {
    return ex.starts_on === ex.ends_on ? this.formatDate(ex.starts_on) : `${this.formatDate(ex.starts_on)} – ${this.formatDate(ex.ends_on)}`;
  }

  dayLabel(d: BranchHoursDay): string { return `${WEEKDAYS[d.weekday]} ${this.formatDate(d.date)}`; }

  intervalsText(d: BranchHoursDay): string { return d.intervals.map(i => `${i.opens_at}–${i.closes_at}`).join(', '); }

  sourceLabel(d: BranchHoursDay): string { return SOURCE_LABELS[d.source] ?? d.source; }

  private formatDate(iso: string): string {
    const [y, m, day] = iso.split('-');
    return `${day}/${m}/${y}`;
  }

  private loadExceptions(): void {
    const b = this.branch();
    if (!b) return;
    const today = this.hours()[0]?.date;
    this.api.listExceptions(b.id, today).subscribe({
      next: items => this.exceptions.set(items),
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  private loadHours(): void {
    const b = this.branch();
    if (!b) return;
    this.api.hours(b.id).subscribe({
      next: h => {
        const first = !this.hours().length;
        this.hours.set(h.days);
        if (first) this.loadExceptions();  // filtra desde «hoy» en la zona de la sucursal
      },
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  private run<T>(request: Observable<T>, done: (value: T) => void): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: value => done(value),
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  private applyBranch(b: AgendaBranch): void {
    this.branch.set(b);
    this.form = {
      name: b.name, timezone: b.timezone, phone: b.phone ?? '', email: b.email ?? '', address_line: b.address_line ?? '',
      neighborhood: b.neighborhood ?? '', city: b.city ?? '', state: b.state ?? '', postal_code: b.postal_code ?? '',
      notes: b.notes ?? '',
    };
    this.ensureTimezoneOption(b.timezone);
    if (b.schedule) this.days.set(this.toWeek(b.schedule));
  }

  private ensureTimezoneOption(tz: string): void {
    if (tz && !this.timezoneOptions().some(o => o.value === tz)) {
      this.timezoneOptions.set([...this.timezoneOptions(), { value: tz, label: tz }]);
    }
  }

  private payload(): AgendaBranchInput {
    const f = this.form;
    const opt = (v: string) => (v.trim() ? v.trim() : null);
    return {
      name: f.name.trim(), ...(f.timezone ? { timezone: f.timezone } : {}), phone: opt(f.phone), email: opt(f.email), address_line: opt(f.address_line),
      neighborhood: opt(f.neighborhood), city: opt(f.city), state: opt(f.state), postal_code: opt(f.postal_code), notes: opt(f.notes),
    };
  }

  private toWeek(intervals: ScheduleInterval[]): DayRow[] {
    const week = this.emptyWeek();
    for (const i of intervals) week[i.weekday].intervals.push({ opens_at: i.opens_at, closes_at: i.closes_at });
    return week;
  }

  private emptyWeek(): DayRow[] {
    return WEEKDAYS.map((label, weekday) => ({ weekday, label, intervals: [] }));
  }

  private emptyException() {
    return { starts_on: '', ends_on: '', kind: 'closed' as ExceptionKind, opens_at: '10:00', closes_at: '14:00', reason: '' };
  }
}
