import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService, branchErrorMessage } from '../../../services/agenda-branches.service';
import { SuiteService } from '../../../services/suite.service';

/** AGENDA-CORE-02: lista de sucursales de EasiAcc Agenda. */
@Component({
  selector: 'app-agenda-branches',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="page-title">{{ plural() }}</h1>
      <p class="page-subtitle">Ubicaciones donde atiendes, con su horario, zona horaria y días especiales.</p>
    </div>
    @if (canManage()) {
      <a routerLink="/agenda/branches/new" class="btn-primary">Nueva {{ singular().toLowerCase() }}</a>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  <label class="inline-flex items-center gap-2 text-sm text-slate-600">
    <input type="checkbox" [(ngModel)]="includeInactive" (ngModelChange)="load()" name="inactive" />
    Mostrar desactivadas
  </label>

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else if (!branches().length) {
    <div class="card space-y-2 text-center">
      <p class="text-sm font-medium text-slate-900">Aún no tienes {{ plural().toLowerCase() }}.</p>
      <p class="text-sm text-slate-500">Registra al menos una para definir horarios y recursos.</p>
    </div>
  } @else {
    <ul class="grid gap-4 sm:grid-cols-2">
      @for (b of branches(); track b.id) {
        <li class="card space-y-2">
          <div class="flex items-start justify-between gap-2">
            <a [routerLink]="['/agenda/branches', b.id]" class="text-base font-semibold text-slate-900 hover:underline">{{ b.name }}</a>
            @if (b.status === 'inactive') {
              <span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Desactivada</span>
            }
          </div>
          <p class="text-sm text-slate-600">{{ address(b) }}</p>
          <p class="text-xs text-slate-500">Zona horaria: {{ b.timezone }}@if (b.phone) { · Tel. {{ b.phone }} }</p>
          <a [routerLink]="['/agenda/branches', b.id]" class="text-sm font-semibold text-blue-700 underline">
            {{ canManage() ? 'Editar y horarios' : 'Ver detalle' }}
          </a>
        </li>
      }
    </ul>
  }
</section>
`,
})
export class AgendaBranchesComponent implements OnInit {
  private readonly api = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly suite = inject(SuiteService);

  readonly branches = signal<AgendaBranch[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly singular = signal('Sucursal');
  readonly plural = signal('Sucursales');
  readonly canManage = computed(() => this.auth.hasPermission('agenda.branches.manage') && !this.auth.delegatedAccess());
  includeInactive = false;

  ngOnInit(): void {
    this.suite.getAgendaTerminology().subscribe({
      next: t => {
        const term = t.terms['branch'];
        if (term) { this.singular.set(term.singular); this.plural.set(term.plural); }
      },
      error: () => undefined,
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.listBranches(this.includeInactive).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: items => this.branches.set(items),
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  address(b: AgendaBranch): string {
    const parts = [b.address_line, b.neighborhood, b.city, b.state].filter(Boolean);
    return parts.length ? parts.join(', ') : 'Sin dirección registrada';
  }
}
