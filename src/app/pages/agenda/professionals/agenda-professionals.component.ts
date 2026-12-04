import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import { AgendaCatalogService, AgendaProfessional, catalogErrorMessage } from '../../../services/agenda-catalog.service';
import { SuiteService } from '../../../services/suite.service';

/** AGENDA-CATALOG-01: lista de profesionales de EasiAcc Agenda. */
@Component({
  selector: 'app-agenda-professionals',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="page-title">{{ plural() }}</h1>
      <p class="page-subtitle">Quién atiende, en qué sucursales, qué servicios realiza y en qué horario.</p>
    </div>
    @if (canManage()) { <a routerLink="/agenda/professionals/new" class="btn-primary">Agregar {{ singular().toLowerCase() }}</a> }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  <div class="flex flex-wrap items-center gap-4">
    <label class="text-sm text-slate-600" for="p-branch">Sucursal</label>
    <select id="p-branch" name="pBranch" class="form-control max-w-xs" [(ngModel)]="branchFilter" (ngModelChange)="load()">
      <option [ngValue]="null">Todas</option>
      @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
    </select>
    <label class="inline-flex items-center gap-2 text-sm text-slate-600">
      <input type="checkbox" name="inactive" [(ngModel)]="includeInactive" (ngModelChange)="load()" /> Mostrar desactivados
    </label>
  </div>

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else if (!professionals().length) {
    <div class="card text-center text-sm text-slate-500">Aún no hay {{ plural().toLowerCase() }} registrados.</div>
  } @else {
    <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      @for (p of professionals(); track p.id) {
        <li class="card flex items-start gap-3">
          <span class="mt-1 inline-block h-4 w-4 shrink-0 rounded-full" [style.background-color]="p.color" aria-hidden="true"></span>
          <div class="min-w-0 space-y-1">
            <a [routerLink]="['/agenda/professionals', p.id]" class="font-semibold text-slate-900 hover:underline">{{ p.display_name }}</a>
            <p class="text-xs text-slate-500">{{ branchNames(p) }}</p>
            <p class="text-xs text-slate-500">
              {{ p.status === 'active' ? (p.online_booking ? 'Activo' : 'Activo · sin reservas en línea') : 'Desactivado' }}
              @if (p.user_id) { · Con cuenta }
            </p>
          </div>
        </li>
      }
    </ul>
  }
</section>
`,
})
export class AgendaProfessionalsComponent implements OnInit {
  private readonly api = inject(AgendaCatalogService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly suite = inject(SuiteService);

  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly branches = signal<AgendaBranch[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly singular = signal('Profesional');
  readonly plural = signal('Profesionales');
  readonly canManage = computed(() => this.auth.hasPermission('agenda.professionals.manage') && !this.auth.delegatedAccess());
  branchFilter: number | null = null;
  includeInactive = false;

  ngOnInit(): void {
    this.suite.getAgendaTerminology().subscribe({
      next: t => { const term = t.terms['professional']; if (term) { this.singular.set(term.singular); this.plural.set(term.plural); } },
      error: () => undefined,
    });
    this.branchesApi.listBranches(true).subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.listProfessionals({ includeInactive: this.includeInactive, branchId: this.branchFilter })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: items => this.professionals.set(items), error: e => this.error.set(catalogErrorMessage(e)) });
  }

  branchNames(p: AgendaProfessional): string {
    const names = this.branches().filter(b => p.branch_ids.includes(b.id)).map(b => b.name);
    return names.length ? names.join(', ') : 'Sin sucursal asignada';
  }
}
