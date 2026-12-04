import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaBranch, AgendaBranchesService, AgendaResource, RESOURCE_TYPE_LABELS, ResourceType, branchErrorMessage,
} from '../../../services/agenda-branches.service';
import { SuiteService } from '../../../services/suite.service';

interface ResourceForm { branch_id: number | null; name: string; resource_type: ResourceType; capacity: number; notes: string; }

/** AGENDA-CORE-02: recursos (cabinas, sillas, salas, equipos) por sucursal. */
@Component({
  selector: 'app-agenda-resources',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header>
    <h1 class="page-title">{{ plural() }}</h1>
    <p class="page-subtitle">Cabinas, sillas, salas o equipos de cada sucursal. La capacidad indica cuántas citas pueden usarlo a la vez.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (!loading() && !branches().length) {
    <div class="card space-y-2 text-sm">
      <p class="font-medium text-slate-900">Primero registra una sucursal.</p>
      <a routerLink="/agenda/branches" class="font-semibold text-blue-700 underline">Ir a sucursales</a>
    </div>
  } @else {
    @if (canManage()) {
      <form class="card grid gap-3 sm:grid-cols-2" (ngSubmit)="save()">
        <h2 class="text-lg font-semibold text-slate-900 sm:col-span-2">{{ editing() ? 'Editar' : 'Nuevo' }} {{ singular().toLowerCase() }}</h2>
        <div>
          <label class="form-label" for="r-branch">Sucursal *</label>
          <select id="r-branch" name="branch" class="form-control" required [(ngModel)]="form.branch_id" [disabled]="!!editing()">
            <option [ngValue]="null">Elige una sucursal…</option>
            @for (b of activeBranches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="r-name">Nombre *</label>
          <input id="r-name" name="name" class="form-control" maxlength="120" required [(ngModel)]="form.name" placeholder="Ej. Cabina 1" />
        </div>
        <div>
          <label class="form-label" for="r-type">Tipo</label>
          <select id="r-type" name="type" class="form-control" [(ngModel)]="form.resource_type">
            @for (t of types; track t) { <option [value]="t">{{ typeLabel(t) }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="r-capacity">Capacidad</label>
          <input id="r-capacity" name="capacity" type="number" min="1" max="100" class="form-control" [(ngModel)]="form.capacity" />
        </div>
        <div class="sm:col-span-2">
          <label class="form-label" for="r-notes">Notas</label>
          <input id="r-notes" name="notes" class="form-control" maxlength="500" [(ngModel)]="form.notes" />
        </div>
        <div class="flex flex-wrap justify-end gap-2 sm:col-span-2">
          @if (editing()) { <button type="button" class="btn-secondary" (click)="reset()">Cancelar</button> }
          <button type="submit" class="btn-primary" [disabled]="saving() || !form.name.trim() || !form.branch_id">
            {{ saving() ? 'Guardando…' : (editing() ? 'Guardar cambios' : 'Agregar') }}
          </button>
        </div>
      </form>
    }

    <div class="flex flex-wrap items-center gap-4">
      <label class="text-sm text-slate-600" for="filter">Sucursal</label>
      <select id="filter" name="filter" class="form-control max-w-xs" [(ngModel)]="filterBranch" (ngModelChange)="load()">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
      <label class="inline-flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" name="inactive" [(ngModel)]="includeInactive" (ngModelChange)="load()" /> Mostrar desactivados
      </label>
    </div>

    @if (loading()) {
      <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
    } @else {
      <div class="card overflow-x-auto p-0">
        <table class="w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th class="px-4 py-3">Nombre</th><th class="px-4 py-3">Sucursal</th><th class="px-4 py-3">Tipo</th>
              <th class="px-4 py-3">Capacidad</th><th class="px-4 py-3">Estado</th>@if (canManage()) { <th class="px-4 py-3"><span class="sr-only">Acciones</span></th> }</tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            @for (r of resources(); track r.id) {
              <tr>
                <td class="px-4 py-3 font-medium text-slate-900">{{ r.name }}@if (r.notes) { <p class="text-xs font-normal text-slate-500">{{ r.notes }}</p> }</td>
                <td class="px-4 py-3">{{ branchName(r.branch_id) }}</td>
                <td class="px-4 py-3">{{ typeLabel(r.resource_type) }}</td>
                <td class="px-4 py-3">{{ r.capacity }}</td>
                <td class="px-4 py-3">{{ r.status === 'active' ? 'Activo' : 'Desactivado' }}</td>
                @if (canManage()) {
                  <td class="whitespace-nowrap px-4 py-3 text-right">
                    <button type="button" class="font-semibold text-blue-700 underline" (click)="edit(r)">Editar</button>
                    <button type="button" class="ml-3 font-semibold text-slate-700 underline" (click)="toggle(r)">
                      {{ r.status === 'active' ? 'Desactivar' : 'Reactivar' }}
                    </button>
                  </td>
                }
              </tr>
            } @empty {
              <tr><td class="px-4 py-6 text-center text-slate-500" colspan="6">No hay {{ plural().toLowerCase() }} registrados.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  }
</section>
`,
})
export class AgendaResourcesComponent implements OnInit {
  private readonly api = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly suite = inject(SuiteService);

  readonly branches = signal<AgendaBranch[]>([]);
  readonly resources = signal<AgendaResource[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly editing = signal<AgendaResource | null>(null);
  readonly singular = signal('Recurso');
  readonly plural = signal('Recursos');
  readonly activeBranches = computed(() => this.branches().filter(b => b.status === 'active'));
  readonly canManage = computed(() => this.auth.hasPermission('agenda.resources.manage') && !this.auth.delegatedAccess());
  readonly types = Object.keys(RESOURCE_TYPE_LABELS) as ResourceType[];

  form: ResourceForm = this.emptyForm();
  filterBranch: number | null = null;
  includeInactive = false;

  ngOnInit(): void {
    this.suite.getAgendaTerminology().subscribe({
      next: t => {
        const term = t.terms['resource'];
        if (term) { this.singular.set(term.singular); this.plural.set(term.plural); }
      },
      error: () => undefined,
    });
    this.api.listBranches(true).subscribe({
      next: items => {
        this.branches.set(items);
        const active = this.activeBranches();
        if (active.length === 1) this.form.branch_id = active[0].id;
        this.load();
      },
      error: e => { this.loading.set(false); this.error.set(branchErrorMessage(e)); },
    });
  }

  load(): void {
    this.loading.set(true);
    this.api.listResources(this.filterBranch, this.includeInactive).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: items => this.resources.set(items),
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  typeLabel(t: ResourceType): string { return RESOURCE_TYPE_LABELS[t] ?? t; }

  branchName(id: number): string { return this.branches().find(b => b.id === id)?.name ?? '—'; }

  edit(r: AgendaResource): void {
    this.editing.set(r);
    this.form = { branch_id: r.branch_id, name: r.name, resource_type: r.resource_type, capacity: r.capacity, notes: r.notes ?? '' };
    this.message.set(null);
  }

  reset(): void {
    this.editing.set(null);
    const keep = this.activeBranches().length === 1 ? this.activeBranches()[0].id : null;
    this.form = { ...this.emptyForm(), branch_id: keep };
  }

  save(): void {
    const f = this.form;
    const body = { name: f.name.trim(), resource_type: f.resource_type, capacity: Number(f.capacity), notes: f.notes.trim() || null };
    const current = this.editing();
    this.run(current ? this.api.updateResource(current.id, body) : this.api.createResource({ ...body, branch_id: f.branch_id! }),
      current ? 'Recurso guardado.' : 'Recurso agregado.');
  }

  toggle(r: AgendaResource): void {
    const next = r.status === 'active' ? 'inactive' : 'active';
    this.run(this.api.updateResource(r.id, { status: next }), next === 'active' ? 'Recurso reactivado.' : 'Recurso desactivado.');
  }

  private run(request: Observable<AgendaResource>, ok: string): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.reset(); this.message.set(ok); this.load(); },
      error: e => this.error.set(branchErrorMessage(e)),
    });
  }

  private emptyForm(): ResourceForm {
    return { branch_id: null, name: '', resource_type: 'other', capacity: 1, notes: '' };
  }
}
