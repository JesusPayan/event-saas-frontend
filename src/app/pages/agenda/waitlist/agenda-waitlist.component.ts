import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaProfessional, AgendaServiceItem } from '../../../services/agenda-catalog.service';
import {
  AgendaAppointmentsService, AppointmentClient, NewWaitlistEntry, WAITLIST_STATUS_LABELS, WEEKDAY_LABELS,
  WaitlistEntry, WaitlistMatches, WaitlistSlot, WaitlistStatus, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';

interface Picked { entry: WaitlistEntry; slot: WaitlistSlot; date: string; professionalId: number; }

/**
 * AGENDA-WAITLIST-01: lista de espera. El servidor calcula qué horarios libres encajan con lo que pidió el cliente y
 * agenda con el mismo motor de reservas (si el horario ya se ocupó, lo rechaza). EasiAcc no avisa al cliente: el negocio
 * lo contacta y lo marca como contactado.
 */
@Component({
  selector: 'app-agenda-waitlist',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="page-title">Lista de espera</h1>
      <p class="page-subtitle">Clientes que quieren un horario que hoy está ocupado. Cuando se libere uno, agéndalos desde aquí.</p>
    </div>
    @if (canCreate()) {
      <button type="button" class="btn-primary" (click)="toggleForm()">{{ showForm() ? 'Cerrar' : '+ Agregar cliente' }}</button>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @if (showForm()) {
    <form class="card space-y-4" (ngSubmit)="add()" aria-label="Agregar a la lista de espera">
      <h2 class="text-base font-semibold text-slate-900">Agregar a la lista de espera</h2>
      <div class="grid gap-3 sm:grid-cols-3">
        <div><label class="form-label" for="w-branch">Sucursal *</label>
          <select id="w-branch" name="branch" class="form-control" [ngModel]="form.branch_id" (ngModelChange)="pickBranch($event)">
            <option [ngValue]="0" disabled>Elige</option>
            @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
          </select></div>
        <div><label class="form-label" for="w-service">Servicio *</label>
          <select id="w-service" name="service" class="form-control" [ngModel]="form.service_id" (ngModelChange)="pickService($event)" [disabled]="!form.branch_id">
            <option [ngValue]="0" disabled>Elige</option>
            @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
          </select></div>
        <div><label class="form-label" for="w-pro">Profesional</label>
          <select id="w-pro" name="pro" class="form-control" [(ngModel)]="form.professional_id" [disabled]="!form.service_id">
            <option [ngValue]="null">Cualquiera</option>
            @for (p of professionals(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
          </select></div>
        @if (variants().length) {
          <div><label class="form-label" for="w-variant">Variante</label>
            <select id="w-variant" name="variant" class="form-control" [(ngModel)]="form.variant_id">
              <option [ngValue]="null">Sin variante</option>
              @for (v of variants(); track v.id) { <option [ngValue]="v.id">{{ v.name }}</option> }
            </select></div>
        }
      </div>

      <fieldset class="space-y-2">
        <legend class="form-label">¿Cuándo le sirve?</legend>
        <div class="grid gap-3 sm:grid-cols-4">
          <div><label class="form-label" for="w-from">Desde *</label>
            <input id="w-from" name="from" type="date" class="form-control" [(ngModel)]="form.date_from" /></div>
          <div><label class="form-label" for="w-to">Hasta *</label>
            <input id="w-to" name="to" type="date" class="form-control" [(ngModel)]="form.date_to" /></div>
          <div><label class="form-label" for="w-tfrom">Desde las</label>
            <input id="w-tfrom" name="tfrom" type="time" class="form-control" [(ngModel)]="form.time_from" /></div>
          <div><label class="form-label" for="w-tto">Hasta las</label>
            <input id="w-tto" name="tto" type="time" class="form-control" [(ngModel)]="form.time_to" /></div>
        </div>
        <div class="flex flex-wrap gap-3 text-sm" role="group" aria-label="Días de la semana">
          @for (d of weekdayLabels; track $index) {
            <label class="inline-flex items-center gap-1"><input type="checkbox" [name]="'wd' + $index" [checked]="days[$index]" (change)="days[$index] = !days[$index]" /> {{ d }}</label>
          }
        </div>
        <p class="form-hint">Horas en hora local de la sucursal. Hasta 90 días. Sin horas = cualquier hora.</p>
      </fieldset>

      <fieldset class="space-y-2">
        <legend class="form-label">Cliente *</legend>
        <div class="flex flex-wrap gap-4 text-sm">
          @if (canSearchClients()) {
            <label class="inline-flex items-center gap-2"><input type="radio" name="mode" value="existing" [(ngModel)]="clientMode" /> Cliente existente</label>
          }
          <label class="inline-flex items-center gap-2"><input type="radio" name="mode" value="new" [(ngModel)]="clientMode" /> Cliente nuevo</label>
        </div>
        @if (clientMode === 'existing') {
          <div class="flex gap-2">
            <input id="w-q" name="cq" class="form-control" aria-label="Buscar cliente" placeholder="Nombre, teléfono o correo" [(ngModel)]="clientQuery" (keydown.enter)="$event.preventDefault(); searchClients()" />
            <button type="button" class="btn-secondary" (click)="searchClients()" [disabled]="clientQuery.trim().length < 2">Buscar</button>
          </div>
          @if (selectedClient(); as c) {
            <p class="text-sm">Seleccionado: <strong>{{ c.name }}</strong> {{ c.phone || c.email || '' }}
              <button type="button" class="ml-2 text-blue-700 underline" (click)="selectedClient.set(null)">Cambiar</button></p>
          } @else if (clientResults().length) {
            <ul class="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              @for (c of clientResults(); track c.id) {
                <li><button type="button" class="w-full px-3 py-2 text-left hover:bg-slate-50" (click)="selectedClient.set(c)">{{ c.name }} <span class="text-slate-500">{{ c.phone || '' }} {{ c.email || '' }}</span></button></li>
              }
            </ul>
          }
        } @else {
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="form-label" for="w-first">Nombre *</label><input id="w-first" name="first" class="form-control" maxlength="100" [(ngModel)]="newClient.first_name" /></div>
            <div><label class="form-label" for="w-last">Apellidos</label><input id="w-last" name="last" class="form-control" maxlength="150" [(ngModel)]="newClient.last_name" /></div>
            <div><label class="form-label" for="w-phone">Teléfono</label><input id="w-phone" name="phone" type="tel" class="form-control" [(ngModel)]="newClient.phone" /></div>
            <div><label class="form-label" for="w-email">Correo</label><input id="w-email" name="email" type="email" class="form-control" [(ngModel)]="newClient.email" /></div>
          </div>
        }
      </fieldset>

      <div><label class="form-label" for="w-notes">Notas</label>
        <textarea id="w-notes" name="notes" rows="2" maxlength="500" class="form-control" [(ngModel)]="form.notes"></textarea></div>
      <div class="flex justify-end">
        <button type="submit" class="btn-primary" [disabled]="busy()">Agregar</button>
      </div>
    </form>
  }

  <form class="card flex flex-wrap items-end gap-3" (ngSubmit)="load()" aria-label="Filtros">
    <div><label class="form-label" for="f-status">Estado</label>
      <select id="f-status" name="status" class="form-control min-w-[10rem]" [(ngModel)]="status">
        @for (s of statusOptions; track s) { <option [value]="s">{{ statusLabel(s) }}</option> }
        <option value="all">Todas</option>
      </select></div>
    <div><label class="form-label" for="f-branch">Sucursal</label>
      <select id="f-branch" name="fbranch" class="form-control" [(ngModel)]="filterBranch">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select></div>
    <div class="grow"><label class="form-label" for="f-q">Cliente</label>
      <input id="f-q" name="fq" class="form-control" placeholder="Nombre, teléfono o correo" [(ngModel)]="q" /></div>
    <button type="submit" class="btn-secondary" [disabled]="loading()">{{ loading() ? 'Cargando…' : 'Filtrar' }}</button>
  </form>

  @if (items(); as list) {
    @if (!list.length) {
      <p class="card text-sm text-slate-600">No hay clientes en la lista con estos filtros.</p>
    }
    @for (e of list; track e.id) {
      <article class="card space-y-3" [attr.aria-label]="'Entrada ' + e.id">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="space-y-1 text-sm">
            <p class="text-base font-semibold text-slate-900">{{ e.client?.name || 'Cliente' }}
              <span class="ml-1 text-sm font-normal text-slate-500">{{ e.client?.phone || '' }} {{ e.client?.email || '' }}</span></p>
            <p>{{ e.service?.name }}@if (e.variant) { · {{ e.variant.name }} } · {{ e.branch.name }} · {{ e.professional?.display_name || 'cualquier profesional' }}</p>
            <p class="text-slate-600">{{ e.date_from }} a {{ e.date_to }}@if (e.time_from || e.time_to) { · {{ e.time_from || 'apertura' }}–{{ e.time_to || 'cierre' }} } · {{ daysLabel(e) }}</p>
            @if (e.notes) { <p class="text-slate-600">{{ e.notes }}</p> }
            @if (e.contacted_at) { <p class="text-xs text-slate-500">Contactado: {{ when(e.contacted_at) }}</p> }
            @if (e.close_reason) { <p class="text-xs text-slate-500">Motivo: {{ e.close_reason }}</p> }
          </div>
          <span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{{ statusLabel(e.status) }}</span>
        </div>
        @if (e.status === 'booked' && e.appointment_id) {
          <a class="text-sm font-semibold text-blue-700 underline" [routerLink]="['/agenda/appointments', e.appointment_id]">Ver la cita</a>
        }
        @if (e.status === 'waiting') {
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-secondary" (click)="showMatches(e)">{{ openId() === e.id ? 'Ocultar horarios' : 'Ver horarios libres' }}</button>
            @if (canUpdate()) {
              <button type="button" class="btn-secondary" [disabled]="busy()" (click)="contacted(e)">Marcar contactado</button>
              <button type="button" class="btn-secondary" [disabled]="busy()" (click)="remove(e)">Quitar de la lista</button>
            }
          </div>
          @if (openId() === e.id) {
            @if (matchesLoading()) {
              <p class="text-sm text-slate-500">Buscando horarios…</p>
            } @else if (matches(); as m) {
              @if (!m.days.length) {
                <p class="text-sm text-slate-600">Por ahora no hay horarios libres que le sirvan{{ m.to ? ' entre el ' + m.from + ' y el ' + m.to : '' }}.</p>
              }
              @for (d of m.days; track d.date) {
                <div class="space-y-1">
                  <p class="text-sm font-semibold text-slate-800">{{ dayLabel(d.date, m.timezone) }}</p>
                  <div class="flex flex-wrap gap-2">
                    @for (s of d.slots; track s.start_at) {
                      <button type="button" class="min-h-11 rounded-md border px-3 text-sm"
                        [class]="picked()?.slot?.start_at === s.start_at ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white hover:bg-slate-50'"
                        [attr.aria-pressed]="picked()?.slot?.start_at === s.start_at" (click)="pick(e, s, d.date)">{{ s.start_local }}</button>
                    }
                  </div>
                </div>
              }
              @if (m.more) { <button type="button" class="text-sm text-blue-700 underline" (click)="moreMatches(e, m)">Ver más días</button> }
              @if (picked(); as p) {
                <div class="flex flex-wrap items-end gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
                  <p class="grow">{{ dayLabel(p.date, m.timezone) }} a las <strong>{{ p.slot.start_local }}</strong></p>
                  @if (p.slot.professionals.length > 1 && !e.professional) {
                    <div><label class="form-label" for="w-bpro">Con</label>
                      <select id="w-bpro" name="bpro" class="form-control" [ngModel]="p.professionalId" (ngModelChange)="setPickedPro($event)">
                        @for (x of p.slot.professionals; track x.id) { <option [ngValue]="x.id">{{ x.display_name }}</option> }
                      </select></div>
                  } @else {
                    <p>Con {{ proName(p) }}</p>
                  }
                  @if (canCreate()) {
                    <button type="button" class="btn-primary" [disabled]="busy()" (click)="book(p)">Agendar cita</button>
                  }
                </div>
              }
            }
          }
        }
      </article>
    }
    @if (truncated()) { <p class="text-sm text-slate-500">Se muestran las primeras 200; usa los filtros.</p> }
  }
</section>
`,
})
export class AgendaWaitlistComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly weekdayLabels = WEEKDAY_LABELS;
  readonly statusOptions: WaitlistStatus[] = ['waiting', 'booked', 'canceled', 'expired'];
  readonly branches = signal<AgendaBranch[]>([]);
  readonly services = signal<AgendaServiceItem[]>([]);
  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly variants = signal<{ id: number; name: string }[]>([]);
  readonly items = signal<WaitlistEntry[] | null>(null);
  readonly truncated = signal(false);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly showForm = signal(false);
  readonly openId = signal<number | null>(null);
  readonly matches = signal<WaitlistMatches | null>(null);
  readonly matchesLoading = signal(false);
  readonly picked = signal<Picked | null>(null);
  readonly selectedClient = signal<AppointmentClient | null>(null);
  readonly clientResults = signal<AppointmentClient[]>([]);
  readonly canCreate = () => this.auth.hasPermission('agenda.create') && !this.auth.delegatedAccess();
  readonly canUpdate = () => this.auth.hasPermission('agenda.update') && !this.auth.delegatedAccess();
  readonly canSearchClients = () => this.auth.hasPermission('agenda.customers.read');

  status: WaitlistStatus | 'all' = 'waiting';
  filterBranch: number | null = null;
  q = '';
  clientMode: 'existing' | 'new' = 'existing';
  clientQuery = '';
  newClient = { first_name: '', last_name: '', phone: '', email: '' };
  days = [true, true, true, true, true, true, true];
  form = this.emptyForm();
  private idempotencyKey = crypto.randomUUID();

  ngOnInit(): void {
    if (!this.canSearchClients()) this.clientMode = 'new';
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.load();
  }

  private emptyForm() {
    const today = new Date();
    const plus = new Date(today.getTime() + 13 * 86_400_000);
    return {
      branch_id: 0, service_id: 0, variant_id: null as number | null, professional_id: null as number | null,
      date_from: this.iso(today), date_to: this.iso(plus), time_from: '', time_to: '', notes: '',
    };
  }

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.waitlist(this.status, { branchId: this.filterBranch, q: this.q })
      .pipe(finalize(() => this.loading.set(false))).subscribe({
        next: r => { this.items.set(r.items); this.truncated.set(r.truncated); },
        error: e => this.error.set(appointmentErrorMessage(e)),
      });
  }

  toggleForm(): void {
    this.showForm.set(!this.showForm());
    this.notice.set(null);
  }

  pickBranch(id: number): void {
    this.form.branch_id = id;
    this.form.service_id = 0;
    this.form.professional_id = null;
    this.form.variant_id = null;
    this.variants.set([]);
    this.professionals.set([]);
    this.catalog.listServices({ branchId: id }).subscribe({ next: s => this.services.set(s), error: () => undefined });
  }

  pickService(id: number): void {
    this.form.service_id = id;
    this.form.professional_id = null;
    this.form.variant_id = null;
    const service = this.services().find(s => s.id === id);
    this.variants.set((service?.variants ?? []).filter(v => v.id).map(v => ({ id: v.id as number, name: v.name })));
    this.catalog.listProfessionals({ branchId: this.form.branch_id, serviceId: id })
      .subscribe({ next: p => this.professionals.set(p), error: () => undefined });
  }

  searchClients(): void {
    const q = this.clientQuery.trim();
    if (q.length < 2) return;
    this.api.searchClients(q).subscribe({
      next: r => this.clientResults.set(r), error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  add(): void {
    this.error.set(null);
    const f = this.form;
    if (!f.branch_id || !f.service_id) { this.error.set('Elige la sucursal y el servicio.'); return; }
    if (!this.days.some(d => d)) { this.error.set('Elige al menos un día de la semana.'); return; }
    const payload: NewWaitlistEntry = {
      branch_id: f.branch_id, service_id: f.service_id, date_from: f.date_from, date_to: f.date_to,
      time_from: f.time_from || null, time_to: f.time_to || null, notes: f.notes.trim() || null,
      weekdays: this.days.every(d => d) ? null : this.days.map((d, i) => (d ? i : -1)).filter(i => i >= 0),
    };
    if (f.variant_id) payload.variant_id = f.variant_id;
    if (f.professional_id) payload.professional_id = f.professional_id;
    if (this.clientMode === 'existing') {
      const c = this.selectedClient();
      if (!c) { this.error.set('Elige un cliente de la búsqueda o captura uno nuevo.'); return; }
      payload.client_id = c.id;
    } else {
      const n = this.newClient;
      if (!n.first_name.trim()) { this.error.set('Captura el nombre del cliente.'); return; }
      if (!n.phone.trim() && !n.email.trim()) { this.error.set('Captura el teléfono o el correo del cliente.'); return; }
      payload.client = { first_name: n.first_name.trim() };
      if (n.last_name.trim()) payload.client.last_name = n.last_name.trim();
      if (n.phone.trim()) payload.client.phone = n.phone.trim();
      if (n.email.trim()) payload.client.email = n.email.trim();
    }
    this.busy.set(true);
    this.api.addToWaitlist(payload).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: e => {
        this.notice.set(`${e.client?.name ?? 'El cliente'} quedó en la lista de espera.`);
        this.showForm.set(false);
        this.form = this.emptyForm();
        this.days = [true, true, true, true, true, true, true];
        this.newClient = { first_name: '', last_name: '', phone: '', email: '' };
        this.selectedClient.set(null);
        this.clientResults.set([]);
        this.load();
      },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  showMatches(e: WaitlistEntry): void {
    this.picked.set(null);
    if (this.openId() === e.id) { this.openId.set(null); return; }
    this.openId.set(e.id);
    this.fetchMatches(e);
  }

  moreMatches(e: WaitlistEntry, m: WaitlistMatches): void {
    if (!m.to) return;
    const next = new Date(`${m.to}T12:00:00`);
    next.setDate(next.getDate() + 1);
    this.picked.set(null);
    this.fetchMatches(e, this.iso(next));
  }

  private fetchMatches(e: WaitlistEntry, from?: string): void {
    this.matchesLoading.set(true);
    this.api.waitlistMatches(e.id, from).pipe(finalize(() => this.matchesLoading.set(false))).subscribe({
      next: m => this.matches.set(m),
      error: err => { this.matches.set(null); this.error.set(appointmentErrorMessage(err)); },
    });
  }

  pick(entry: WaitlistEntry, slot: WaitlistSlot, date: string): void {
    const professionalId = entry.professional?.id ?? slot.professionals[0]?.id;
    if (!professionalId) return;
    this.picked.set({ entry, slot, date, professionalId });
  }

  setPickedPro(id: number): void {
    const p = this.picked();
    if (p) this.picked.set({ ...p, professionalId: id });
  }

  proName(p: Picked): string {
    return p.slot.professionals.find(x => x.id === p.professionalId)?.display_name ?? '';
  }

  book(p: Picked): void {
    this.error.set(null);
    this.busy.set(true);
    this.api.bookFromWaitlist(p.entry.id, { start_at: p.slot.start_at, professional_id: p.professionalId },
      this.idempotencyKey).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: r => this.router.navigate(['/agenda/appointments', r.appointment.id]),
      error: e => {
        if (e?.error?.error !== 'idempotency_retry_required') this.idempotencyKey = crypto.randomUUID();
        this.error.set(appointmentErrorMessage(e));
        this.fetchMatches(p.entry);
        this.picked.set(null);
      },
    });
  }

  contacted(e: WaitlistEntry): void {
    this.busy.set(true);
    this.api.waitlistContacted(e.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => this.load(), error: err => this.error.set(appointmentErrorMessage(err)),
    });
  }

  remove(e: WaitlistEntry): void {
    const reason = prompt('¿Por qué sale de la lista de espera? (mínimo 3 caracteres)');
    if (reason === null) return;
    this.busy.set(true);
    this.api.cancelWaitlist(e.id, reason.trim()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.notice.set('Se quitó de la lista de espera.'); this.load(); },
      error: err => this.error.set(appointmentErrorMessage(err)),
    });
  }

  statusLabel(s: WaitlistStatus | 'all'): string { return s === 'all' ? 'Todas' : WAITLIST_STATUS_LABELS[s]; }

  daysLabel(e: WaitlistEntry): string {
    return e.weekdays ? e.weekdays.map(d => WEEKDAY_LABELS[d]).join(', ') : 'cualquier día';
  }

  dayLabel(date: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone })
      .format(new Date(`${date}T12:00:00Z`));
  }

  when(iso: string): string {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  }
}
