import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaServiceItem } from '../../../services/agenda-catalog.service';
import { AgendaAvailabilityService, SlotProfessional } from '../../../services/agenda-availability.service';
import {
  AgendaAppointmentsService, AppointmentClient, CreateAppointment, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { localDate, money } from './agenda-appointment-format';

/**
 * AGENDA-BOOKING-02: reservar una cita a partir de un horario de «Disponibilidad». El resumen (hora de término, precio,
 * anticipo) viene del motor del servidor; al guardar, el servidor vuelve a comprobar el horario con bloqueo.
 */
@Component({
  selector: 'app-agenda-appointment-new',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header class="space-y-1">
    <a routerLink="/agenda/availability" class="text-sm font-semibold text-blue-700 underline">← Disponibilidad</a>
    <h1 class="page-title">Agendar cita</h1>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  @if (loading()) {
    <p class="text-sm text-slate-500">Cargando…</p>
  } @else if (!slot()) {
    @if (!error()) {
      <div role="alert" class="alert-error">Ese horario ya no está libre o el enlace no es válido.</div>
    }
    <a routerLink="/agenda/availability" class="btn-secondary">Elegir otro horario</a>
  } @else {
    <div class="card space-y-1 text-sm text-slate-700">
      <p class="text-base font-semibold text-slate-900">{{ service()?.name }}@if (variantName()) { · {{ variantName() }} }</p>
      <p>{{ branch()?.name }} · {{ dateLabel() }}, {{ startLocal() }}–{{ slot()!.end_local }}
        <span class="text-slate-500">({{ branch()?.timezone }})</span></p>
      <p class="inline-flex items-center gap-2">
        <span class="inline-block h-3 w-3 rounded-full" [style.background-color]="slot()!.color" aria-hidden="true"></span>
        {{ slot()!.display_name }}
      </p>
      <p>Precio {{ fmt(slot()!.price) }}@if (slot()!.deposit_amount !== '0.00') { · anticipo {{ fmt(slot()!.deposit_amount) }} }</p>
      <p class="text-xs text-slate-500">El precio y el anticipo quedan fijos en la cita aunque después cambie el servicio.</p>
    </div>

    <form class="card space-y-5" (ngSubmit)="submit()">
      <fieldset class="space-y-3">
        <legend class="text-base font-semibold text-slate-900">Cliente</legend>
        <div class="flex flex-wrap gap-4 text-sm">
          <label class="inline-flex items-center gap-2"><input type="radio" name="mode" value="existing" [(ngModel)]="clientMode" /> Cliente existente</label>
          <label class="inline-flex items-center gap-2"><input type="radio" name="mode" value="new" [(ngModel)]="clientMode" /> Cliente nuevo</label>
        </div>
        @if (clientMode === 'existing') {
          @if (canSearchClients()) {
            <div>
              <label class="form-label" for="c-q">Buscar por nombre, teléfono o correo</label>
              <div class="flex gap-2">
                <input id="c-q" name="q" class="form-control" [(ngModel)]="query" (keydown.enter)="$event.preventDefault(); search()" />
                <button type="button" class="btn-secondary" (click)="search()" [disabled]="query.trim().length < 2">Buscar</button>
              </div>
            </div>
            @if (selectedClient(); as c) {
              <p class="text-sm text-slate-800">Seleccionado: <strong>{{ c.name }}</strong> {{ c.phone || c.email || '' }}
                <button type="button" class="ml-2 text-blue-700 underline" (click)="selectedClient.set(null)">Cambiar</button></p>
            } @else if (searched()) {
              @if (results().length) {
                <ul class="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  @for (c of results(); track c.id) {
                    <li><button type="button" class="w-full px-3 py-2 text-left hover:bg-slate-50" (click)="selectedClient.set(c)">
                      {{ c.name }} <span class="text-slate-500">{{ c.phone || '' }} {{ c.email || '' }}</span></button></li>
                  }
                </ul>
              } @else {
                <p class="text-sm text-slate-500">Sin resultados. Puedes capturarlo como cliente nuevo.</p>
              }
            }
          } @else {
            <p class="text-sm text-slate-500">No tienes permiso para consultar clientes; captura uno nuevo.</p>
          }
        } @else {
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="form-label" for="c-first">Nombre *</label>
              <input id="c-first" name="first" class="form-control" maxlength="100" [(ngModel)]="newClient.first_name" /></div>
            <div><label class="form-label" for="c-last">Apellidos</label>
              <input id="c-last" name="last" class="form-control" maxlength="150" [(ngModel)]="newClient.last_name" /></div>
            <div><label class="form-label" for="c-phone">Teléfono</label>
              <input id="c-phone" name="phone" type="tel" class="form-control" [(ngModel)]="newClient.phone" /></div>
            <div><label class="form-label" for="c-email">Correo</label>
              <input id="c-email" name="email" type="email" class="form-control" [(ngModel)]="newClient.email" /></div>
          </div>
          <p class="form-hint">Teléfono o correo obligatorio. Se guarda en tus clientes de EasiAcc.</p>
        }
      </fieldset>

      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label class="form-label" for="b-status">Estado inicial</label>
          <select id="b-status" name="status" class="form-control" [(ngModel)]="status">
            <option value="confirmed">Confirmada</option>
            <option value="pending_confirmation">Por confirmar</option>
            <option value="pending_payment">Apartada (pago pendiente)</option>
          </select>
        </div>
        @if (status === 'pending_payment') {
          <div>
            <label class="form-label" for="b-hold">Apartar durante (minutos)</label>
            <input id="b-hold" name="hold" type="number" min="5" max="1440" class="form-control" [(ngModel)]="holdMinutes" />
            <p class="form-hint">Si no se confirma antes, el horario se libera solo. El cobro en línea llegará después.</p>
          </div>
        }
      </div>
      <div>
        <label class="form-label" for="b-notes">Notas</label>
        <textarea id="b-notes" name="notes" rows="3" maxlength="1000" class="form-control" [(ngModel)]="notes"></textarea>
      </div>
      <div class="flex justify-end gap-2">
        <a routerLink="/agenda/availability" class="btn-secondary">Cancelar</a>
        <button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Reservando…' : 'Reservar' }}</button>
      </div>
    </form>
  }
</section>
`,
})
export class AgendaAppointmentNewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(AgendaAppointmentsService);
  private readonly availabilityApi = inject(AgendaAvailabilityService);
  private readonly catalog = inject(AgendaCatalogService);
  private readonly branchesApi = inject(AgendaBranchesService);
  readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly branch = signal<AgendaBranch | null>(null);
  readonly service = signal<AgendaServiceItem | null>(null);
  readonly slot = signal<SlotProfessional | null>(null);
  readonly startLocal = signal('');
  readonly currency = signal('MXN');
  readonly results = signal<AppointmentClient[]>([]);
  readonly searched = signal(false);
  readonly selectedClient = signal<AppointmentClient | null>(null);
  readonly canSearchClients = () => this.auth.hasPermission('agenda.customers.read');

  branchId = 0;
  serviceId = 0;
  variantId: number | null = null;
  professionalId = 0;
  startAt = '';
  clientMode: 'existing' | 'new' = 'existing';
  query = '';
  newClient = { first_name: '', last_name: '', phone: '', email: '' };
  status: 'confirmed' | 'pending_confirmation' | 'pending_payment' = 'confirmed';
  holdMinutes = 30;
  notes = '';
  private idempotencyKey = crypto.randomUUID();

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.branchId = Number(q.get('branch_id')) || 0;
    this.serviceId = Number(q.get('service_id')) || 0;
    this.variantId = Number(q.get('variant_id')) || null;
    this.professionalId = Number(q.get('professional_id')) || 0;
    this.startAt = q.get('start_at') ?? '';
    if (!this.canSearchClients()) this.clientMode = 'new';
    if (!this.branchId || !this.serviceId || !this.professionalId || !this.startAt || isNaN(Date.parse(this.startAt))) {
      this.loading.set(false);
      return;
    }
    this.catalog.getService(this.serviceId).subscribe({ next: s => this.service.set(s), error: () => undefined });
    this.branchesApi.getBranch(this.branchId).subscribe({
      next: b => { this.branch.set(b); this.loadSlot(b); },
      error: e => { this.error.set(appointmentErrorMessage(e)); this.loading.set(false); },
    });
  }

  /** Vuelve a pedir la disponibilidad del día para mostrar el resumen exacto del servidor. */
  private loadSlot(b: AgendaBranch): void {
    const target = Date.parse(this.startAt);
    this.availabilityApi.availability({
      branchId: this.branchId, serviceId: this.serviceId, variantId: this.variantId,
      professionalId: this.professionalId, from: localDate(this.startAt, b.timezone), days: 1, applyPolicy: false,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: r => {
        const s = r.days.flatMap(d => d.slots).find(x => Date.parse(x.start_at) === target);
        const p = s?.professionals.find(x => x.id === this.professionalId) ?? null;
        this.slot.set(p);
        this.startLocal.set(s?.start_local ?? '');
        this.currency.set(r.currency);
      },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  variantName(): string | null {
    return this.service()?.variants?.find(v => v.id === this.variantId)?.name ?? null;
  }

  dateLabel(): string {
    const b = this.branch();
    if (!b) return '';
    return new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: b.timezone })
      .format(new Date(this.startAt));
  }

  fmt(value: string): string { return money(value, this.currency()); }

  search(): void {
    const q = this.query.trim();
    if (q.length < 2) return;
    this.api.searchClients(q).subscribe({
      next: r => { this.results.set(r); this.searched.set(true); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  submit(): void {
    this.error.set(null);
    const payload: CreateAppointment = {
      branch_id: this.branchId, service_id: this.serviceId, professional_id: this.professionalId,
      start_at: this.startAt, status: this.status,
    };
    if (this.variantId) payload.variant_id = this.variantId;
    if (this.notes.trim()) payload.notes = this.notes.trim();
    if (this.status === 'pending_payment') payload.hold_minutes = Number(this.holdMinutes);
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
    this.saving.set(true);
    this.api.create(payload, this.idempotencyKey).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: a => this.router.navigate(['/agenda/appointments', a.id]),
      error: e => {
        // Con una respuesta de error el servidor no creó la cita: una nueva llave permite reintentar con otros datos.
        if (e?.error?.error !== 'idempotency_retry_required') this.idempotencyKey = crypto.randomUUID();
        this.error.set(appointmentErrorMessage(e));
      },
    });
  }
}
