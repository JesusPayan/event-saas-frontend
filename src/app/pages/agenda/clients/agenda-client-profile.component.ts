import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, Appointment, ClientProfile, ClientUpdate, STATUS_BADGES, STATUS_LABELS,
  appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { dateTimeLabel, money } from '../appointments/agenda-appointment-format';

/**
 * AGENDA-CALENDAR-02: perfil del cliente (CRM). Las métricas las calcula el servidor a partir de las citas; el consumo
 * es por moneda, sin conversión. Editar contacto y notas requiere `agenda.customers.manage` y queda auditado.
 */
@Component({
  selector: 'app-agenda-client-profile',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <a routerLink="/agenda/clients" class="text-sm font-semibold text-blue-700 underline">← Clientes</a>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (notice()) { <div role="status" class="alert-success">{{ notice() }}</div> }

  @if (profile(); as p) {
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div class="space-y-1">
        <h1 class="page-title">{{ p.client.name }}</h1>
        <p class="page-subtitle">{{ p.client.phone || 'Sin teléfono' }} · {{ p.client.email || 'Sin correo' }}
          @if (p.client.whatsapp) { · WhatsApp {{ p.client.whatsapp }} }</p>
      </div>
      @if (canEdit() && !editing()) { <button type="button" class="btn-secondary" (click)="startEdit(p)">Editar</button> }
    </header>

    @if (editing()) {
      <form class="card grid gap-3 sm:grid-cols-2" (ngSubmit)="save()">
        <div><label class="form-label" for="e-first">Nombre *</label>
          <input id="e-first" name="first" class="form-control" maxlength="100" [(ngModel)]="form.first_name" /></div>
        <div><label class="form-label" for="e-last">Apellidos</label>
          <input id="e-last" name="last" class="form-control" maxlength="150" [(ngModel)]="form.last_name" /></div>
        <div><label class="form-label" for="e-phone">Teléfono</label>
          <input id="e-phone" name="phone" type="tel" class="form-control" [(ngModel)]="form.phone" /></div>
        <div><label class="form-label" for="e-wa">WhatsApp</label>
          <input id="e-wa" name="wa" type="tel" class="form-control" [(ngModel)]="form.whatsapp" /></div>
        <div class="sm:col-span-2"><label class="form-label" for="e-email">Correo</label>
          <input id="e-email" name="email" type="email" class="form-control" [(ngModel)]="form.email" /></div>
        <div class="sm:col-span-2"><label class="form-label" for="e-notes">Notas (alergias, preferencias…)</label>
          <textarea id="e-notes" name="notes" rows="3" maxlength="2000" class="form-control" [(ngModel)]="form.notes"></textarea></div>
        <p class="form-hint sm:col-span-2">Teléfono o correo obligatorio. Son los mismos datos del cliente en EasiAcc Events.</p>
        <div class="flex justify-end gap-2 sm:col-span-2">
          <button type="button" class="btn-secondary" (click)="editing.set(false)">Cancelar</button>
          <button type="submit" class="btn-primary" [disabled]="busy()">Guardar</button>
        </div>
      </form>
    } @else if (p.client.notes) {
      <div class="card text-sm"><p class="form-label">Notas</p><p class="whitespace-pre-line text-slate-700">{{ p.client.notes }}</p></div>
    }

    <div class="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
      @for (s of statCards(p); track s.label) {
        <div class="card p-3"><p class="text-xs text-slate-500">{{ s.label }}</p><p class="text-lg font-semibold text-slate-900">{{ s.value }}</p></div>
      }
    </div>

    <div class="card grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
      <div><p class="form-label">Consumo (citas completadas)</p>
        <p>@for (c of spent(p); track c) { {{ c }}@if (!$last) { · } } @empty { Sin consumo registrado }</p></div>
      <div><p class="form-label">Última visita</p><p>{{ p.stats.last_visit_at ? when(p.stats.last_visit_at) : '—' }}</p></div>
      <div><p class="form-label">Servicio más frecuente</p>
        <p>{{ p.stats.favorite_service ? p.stats.favorite_service.name + ' (' + p.stats.favorite_service.count + ')' : '—' }}</p></div>
      <div><p class="form-label">Profesional más frecuente</p>
        <p>{{ p.stats.favorite_professional ? p.stats.favorite_professional.display_name + ' (' + p.stats.favorite_professional.count + ')' : '—' }}</p></div>
      @if (p.next_appointment; as n) {
        <div class="sm:col-span-2"><p class="form-label">Próxima cita</p>
          <a [routerLink]="['/agenda/appointments', n.id]" class="font-semibold text-blue-700 underline">
            {{ n.date_local }} {{ n.start_local }} · {{ n.service_name }} · {{ n.professional.display_name }}</a></div>
      }
    </div>

    <div class="card space-y-2">
      <h2 class="text-base font-semibold text-slate-900">Historial de citas</h2>
      <ul class="divide-y divide-slate-100 text-sm">
        @for (a of p.appointments; track a.id) {
          <li>
            <a [routerLink]="['/agenda/appointments', a.id]" class="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-slate-50">
              <span><strong>{{ a.date_local }}</strong> {{ a.start_local }} · {{ a.service_name }} · {{ a.professional.display_name }}
                @if (a.series_id) { <span class="text-xs text-slate-500">↻</span> }</span>
              <span class="inline-flex items-center gap-2">
                <span class="text-slate-600">{{ fmt(a) }}</span>
                <span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="badge(a)">{{ label(a) }}</span>
              </span>
            </a>
          </li>
        } @empty {
          <li class="py-2 text-slate-500">Este cliente todavía no tiene citas en Agenda.</li>
        }
      </ul>
      @if (p.appointments_truncated) { <p class="text-xs text-slate-500">Se muestran las 100 citas más recientes.</p> }
    </div>
  } @else if (!error()) {
    <p class="text-sm text-slate-500">Cargando…</p>
  }
</section>
`,
})
export class AgendaClientProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AgendaAppointmentsService);
  readonly auth = inject(AuthService);

  readonly profile = signal<ClientProfile | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly editing = signal(false);
  readonly busy = signal(false);
  readonly canEdit = () => this.auth.hasPermission('agenda.customers.manage') && !this.auth.delegatedAccess();
  form = { first_name: '', last_name: '', phone: '', whatsapp: '', email: '', notes: '' };
  private id = 0;

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.clientProfile(this.id).subscribe({
      next: p => this.profile.set(p),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  startEdit(p: ClientProfile): void {
    const c = p.client;
    this.form = { first_name: c.first_name, last_name: c.last_name ?? '', phone: c.phone ?? '',
      whatsapp: c.whatsapp ?? '', email: c.email ?? '', notes: c.notes ?? '' };
    this.notice.set(null);
    this.editing.set(true);
  }

  save(): void {
    const f = this.form;
    if (!f.first_name.trim()) { this.error.set('Captura el nombre.'); return; }
    if (!f.phone.trim() && !f.email.trim()) { this.error.set('Captura el teléfono o el correo.'); return; }
    const payload: ClientUpdate = {
      first_name: f.first_name.trim(), last_name: f.last_name.trim() || null, phone: f.phone.trim() || null,
      whatsapp: f.whatsapp.trim() || null, email: f.email.trim() || null, notes: f.notes.trim() || null,
    };
    this.busy.set(true);
    this.error.set(null);
    this.api.updateClient(this.id, payload).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: p => { this.profile.set(p); this.editing.set(false); this.notice.set('Cliente actualizado.'); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  statCards(p: ClientProfile): { label: string; value: number }[] {
    const s = p.stats;
    return [
      { label: 'Citas', value: s.total }, { label: 'Visitas', value: s.visits }, { label: 'Completadas', value: s.completed },
      { label: 'Próximas', value: s.upcoming }, { label: 'No se presentó', value: s.no_show },
      { label: 'Canceladas', value: s.canceled },
    ];
  }

  spent(p: ClientProfile): string[] {
    return Object.entries(p.stats.spent_by_currency).map(([currency, total]) => money(total, currency));
  }

  when(iso: string): string { return dateTimeLabel(iso); }
  label(a: Appointment): string { return a.hold_expired ? STATUS_LABELS.expired : STATUS_LABELS[a.status]; }
  badge(a: Appointment): string { return a.hold_expired ? STATUS_BADGES.expired : STATUS_BADGES[a.status]; }
  fmt(a: Appointment): string { return money(a.price, a.currency); }
}
