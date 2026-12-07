import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import {
  AgendaAppointmentsService, AppointmentClient, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';

/** AGENDA-CALENDAR-02: búsqueda de clientes de Agenda (mismos clientes de la empresa que en Events). */
@Component({
  selector: 'app-agenda-clients',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header class="space-y-1">
    <h1 class="page-title">Clientes</h1>
    <p class="page-subtitle">Busca un cliente para ver su historial de citas, sus métricas y sus notas.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  <form class="card flex flex-wrap items-end gap-3" (ngSubmit)="search()">
    <div class="min-w-64 flex-1">
      <label class="form-label" for="cl-q">Nombre, teléfono o correo</label>
      <input id="cl-q" name="q" type="search" class="form-control" maxlength="80" [(ngModel)]="q" />
    </div>
    <button type="submit" class="btn-primary" [disabled]="loading()">{{ loading() ? 'Buscando…' : 'Buscar' }}</button>
  </form>

  <div class="card">
    <ul class="divide-y divide-slate-100 text-sm">
      @for (c of results(); track c.id) {
        <li>
          <a [routerLink]="['/agenda/clients', c.id]" class="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-slate-50">
            <strong>{{ c.name }}</strong>
            <span class="text-slate-500">{{ c.phone || '' }} {{ c.email || '' }}</span>
          </a>
        </li>
      } @empty {
        <li class="py-2 text-slate-500">{{ searched() ? 'Sin resultados.' : 'Escribe para buscar; sin texto se muestran los primeros clientes.' }}</li>
      }
    </ul>
  </div>
</section>
`,
})
export class AgendaClientsComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);

  readonly results = signal<AppointmentClient[]>([]);
  readonly loading = signal(false);
  readonly searched = signal(false);
  readonly error = signal<string | null>(null);
  q = '';

  ngOnInit(): void { this.search(); }

  search(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.searchClients(this.q.trim()).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: r => { this.results.set(r); this.searched.set(this.q.trim().length > 0); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }
}
