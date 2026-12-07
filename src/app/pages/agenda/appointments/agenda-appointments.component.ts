import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaProfessional, AgendaServiceItem } from '../../../services/agenda-catalog.service';
import {
  AgendaAppointmentsService, Appointment, AppointmentList, AppointmentStatus, STATUS_BADGES, STATUS_LABELS,
  appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { money } from './agenda-appointment-format';

interface DayGroup { date: string; items: Appointment[]; }

/** AGENDA-BOOKING-02 / CALENDAR-02: lista y búsqueda de citas por rango de fechas locales (máximo 62 días; el servidor filtra). */
@Component({
  selector: 'app-agenda-appointments',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div class="space-y-1">
      <h1 class="page-title">Citas</h1>
      <p class="page-subtitle">Busca y filtra citas por cliente, servicio, sucursal, profesional y estado.</p>
    </div>
    @if (canBook()) {
      <a routerLink="/agenda/availability" class="btn-primary">Agendar desde disponibilidad</a>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  <form class="card grid gap-4 sm:grid-cols-2 lg:grid-cols-5" (ngSubmit)="load()">
    <div class="sm:col-span-2 lg:col-span-3">
      <label class="form-label" for="f-q">Buscar</label>
      <input id="f-q" name="q" type="search" class="form-control" maxlength="80" [(ngModel)]="q"
        placeholder="Cliente, teléfono, correo, servicio o notas" />
    </div>
    <div class="lg:col-span-2">
      <label class="form-label" for="f-service">Servicio</label>
      <select id="f-service" name="service" class="form-control" [(ngModel)]="serviceId">
        <option [ngValue]="null">Todos</option>
        @for (s of services(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="f-from">Desde</label>
      <input id="f-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
    </div>
    <div>
      <label class="form-label" for="f-to">Hasta</label>
      <input id="f-to" name="to" type="date" class="form-control" [(ngModel)]="to" />
    </div>
    <div>
      <label class="form-label" for="f-branch">Sucursal</label>
      <select id="f-branch" name="branch" class="form-control" [(ngModel)]="branchId">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="f-pro">Profesional</label>
      <select id="f-pro" name="pro" class="form-control" [(ngModel)]="professionalId">
        <option [ngValue]="null">Todos</option>
        @for (p of professionals(); track p.id) { <option [ngValue]="p.id">{{ p.display_name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="f-status">Estado</label>
      <select id="f-status" name="status" class="form-control" [(ngModel)]="status">
        <option value="">Activas (sin canceladas ni vencidas)</option>
        <option value="all">Todas</option>
        @for (s of statuses; track s) { <option [value]="s">{{ statusLabel(s) }}</option> }
      </select>
    </div>
    <p class="form-hint sm:col-span-2 lg:col-span-4">Vacío = hoy y los siguientes 6 días. Máximo 62 días.</p>
    <div class="flex items-end justify-end">
      <button type="submit" class="btn-primary" [disabled]="loading()">{{ loading() ? 'Cargando…' : 'Filtrar' }}</button>
    </div>
  </form>

  @if (list(); as l) {
    <p class="text-sm text-slate-500">Del {{ l.from }} al {{ l.to }} · {{ l.items.length }} cita(s)
      @if (l.items.length >= 500) { · se muestran las primeras 500; reduce el rango }</p>
    @for (g of groups(); track g.date) {
      <div class="card space-y-2">
        <h2 class="text-base font-semibold text-slate-900">{{ g.date }}</h2>
        <ul class="divide-y divide-slate-100 text-sm">
          @for (a of g.items; track a.id) {
            <li>
              <a [routerLink]="['/agenda/appointments', a.id]" class="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-slate-50">
                <span class="inline-flex items-center gap-2">
                  <span class="inline-block h-3 w-3 rounded-full" [style.background-color]="a.professional.color" aria-hidden="true"></span>
                  <strong>{{ a.start_local }}–{{ a.end_local }}</strong>
                  {{ a.client?.name || 'Sin cliente' }} · {{ a.service_name }}@if (a.variant_name) { ({{ a.variant_name }}) }
                  @if (a.series_id) { <span class="rounded bg-slate-100 px-1.5 text-xs text-slate-600" title="Cita recurrente">↻ Serie</span> }
                  <span class="text-slate-500">· {{ a.professional.display_name }}</span>
                </span>
                <span class="inline-flex items-center gap-2">
                  <span class="text-slate-600">{{ fmt(a) }}</span>
                  <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="badge(a)">{{ label(a) }}</span>
                </span>
              </a>
            </li>
          }
        </ul>
      </div>
    } @empty {
      <p class="card text-sm text-slate-500">No hay citas en ese rango.</p>
    }
  }
</section>
`,
})
export class AgendaAppointmentsComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly catalog = inject(AgendaCatalogService);
  readonly auth = inject(AuthService);

  readonly branches = signal<AgendaBranch[]>([]);
  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly services = signal<AgendaServiceItem[]>([]);
  readonly list = signal<AppointmentList | null>(null);
  readonly groups = signal<DayGroup[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly canBook = () => this.auth.hasPermission('agenda.create') && !this.auth.delegatedAccess();
  readonly statuses = Object.keys(STATUS_LABELS) as AppointmentStatus[];

  from = '';
  to = '';
  branchId: number | null = null;
  professionalId: number | null = null;
  status = '';
  q = '';
  serviceId: number | null = null;

  ngOnInit(): void {
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.catalog.listProfessionals().subscribe({ next: p => this.professionals.set(p), error: () => undefined });
    this.catalog.listServices().subscribe({ next: s => this.services.set(s), error: () => undefined });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const statuses = this.status === 'all' ? [] : this.status ? [this.status]
      : this.statuses.filter(s => s !== 'canceled' && s !== 'expired');
    this.api.list({
      from: this.from || null, to: this.to || null, branchId: this.branchId, professionalId: this.professionalId, statuses,
      serviceId: this.serviceId, q: this.q,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: l => { this.list.set(l); this.groups.set(this.group(l.items)); },
      error: e => { this.list.set(null); this.groups.set([]); this.error.set(appointmentErrorMessage(e)); },
    });
  }

  private group(items: Appointment[]): DayGroup[] {
    const out: DayGroup[] = [];
    for (const a of items) {
      const last = out[out.length - 1];
      if (last && last.date === a.date_local) last.items.push(a); else out.push({ date: a.date_local, items: [a] });
    }
    return out;
  }

  statusLabel(s: AppointmentStatus): string { return STATUS_LABELS[s]; }
  label(a: Appointment): string { return a.hold_expired ? STATUS_LABELS.expired : STATUS_LABELS[a.status]; }
  badge(a: Appointment): string { return a.hold_expired ? STATUS_BADGES.expired : STATUS_BADGES[a.status]; }
  fmt(a: Appointment): string { return money(a.price, a.currency); }
}
