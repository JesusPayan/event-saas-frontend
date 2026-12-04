import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaCatalogService, AgendaServiceItem, ServiceCategory, catalogErrorMessage, formatMinutes,
} from '../../../services/agenda-catalog.service';
import { SuiteService } from '../../../services/suite.service';

/** AGENDA-CATALOG-01: lista de servicios de EasiAcc Agenda y sus categorías. */
@Component({
  selector: 'app-agenda-services',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="page-title">{{ plural() }}</h1>
      <p class="page-subtitle">Lo que se puede agendar: duración, precio, anticipo, variantes y dónde se ofrece.</p>
    </div>
    @if (canManage()) { <a routerLink="/agenda/services/new" class="btn-primary">Nuevo {{ singular().toLowerCase() }}</a> }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  <div class="flex flex-wrap items-center gap-4">
    <label class="text-sm text-slate-600" for="cat-filter">Categoría</label>
    <select id="cat-filter" name="catFilter" class="form-control max-w-xs" [(ngModel)]="categoryFilter" (ngModelChange)="load()">
      <option [ngValue]="null">Todas</option>
      @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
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
          <tr><th class="px-4 py-3">Nombre</th><th class="px-4 py-3">Categoría</th><th class="px-4 py-3">Duración</th>
            <th class="px-4 py-3">Precio</th><th class="px-4 py-3">Anticipo</th><th class="px-4 py-3">Estado</th></tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          @for (s of services(); track s.id) {
            <tr>
              <td class="px-4 py-3">
                <a [routerLink]="['/agenda/services', s.id]" class="font-medium text-slate-900 hover:underline">{{ s.name }}</a>
                @if (!s.branch_ids.length) { <p class="text-xs text-amber-700">Sin sucursal asignada</p> }
              </td>
              <td class="px-4 py-3">{{ categoryName(s.category_id) }}</td>
              <td class="px-4 py-3">{{ minutes(s.duration_minutes) }}</td>
              <td class="px-4 py-3">{{ money(s.price, s.currency) }}</td>
              <td class="px-4 py-3">{{ s.deposit_type === 'none' ? '—' : money(s.deposit_amount, s.currency) }}</td>
              <td class="px-4 py-3">{{ s.status === 'active' ? (s.online_booking ? 'Activo' : 'Activo · solo en sucursal') : 'Desactivado' }}</td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="px-4 py-6 text-center text-slate-500">No hay {{ plural().toLowerCase() }} registrados.</td></tr>
          }
        </tbody>
      </table>
    </div>
  }

  <div class="card space-y-3">
    <h2 class="text-lg font-semibold text-slate-900">Categorías</h2>
    <ul class="divide-y divide-slate-100">
      @for (c of categories(); track c.id) {
        <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{{ c.name }} <span class="text-slate-500">· {{ countLabel(c) }}</span></span>
          @if (canManage()) {
            <span class="space-x-3">
              <button type="button" class="font-semibold text-blue-700 underline" (click)="rename(c)">Renombrar</button>
              <button type="button" class="font-semibold text-red-700 underline" (click)="remove(c)">Eliminar</button>
            </span>
          }
        </li>
      } @empty {
        <li class="py-2 text-sm text-slate-500">Sin categorías. Son opcionales y sirven para agrupar el catálogo.</li>
      }
    </ul>
    @if (canManage()) {
      <form class="flex flex-wrap gap-2" (ngSubmit)="addCategory()">
        <label class="sr-only" for="new-cat">Nueva categoría</label>
        <input id="new-cat" name="newCat" class="form-control max-w-xs" maxlength="80" placeholder="Ej. Cabello" [(ngModel)]="newCategory" />
        <button type="submit" class="btn-secondary" [disabled]="!newCategory.trim()">Agregar categoría</button>
      </form>
    }
  </div>
</section>
`,
})
export class AgendaServicesComponent implements OnInit {
  private readonly api = inject(AgendaCatalogService);
  private readonly auth = inject(AuthService);
  private readonly suite = inject(SuiteService);

  readonly services = signal<AgendaServiceItem[]>([]);
  readonly categories = signal<ServiceCategory[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly singular = signal('Servicio');
  readonly plural = signal('Servicios');
  readonly canManage = computed(() => this.auth.hasPermission('agenda.services.manage') && !this.auth.delegatedAccess());
  categoryFilter: number | null = null;
  includeInactive = false;
  newCategory = '';

  ngOnInit(): void {
    this.suite.getAgendaTerminology().subscribe({
      next: t => { const term = t.terms['service']; if (term) { this.singular.set(term.singular); this.plural.set(term.plural); } },
      error: () => undefined,
    });
    this.loadCategories();
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.listServices({ includeInactive: this.includeInactive, categoryId: this.categoryFilter })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: items => this.services.set(items), error: e => this.error.set(catalogErrorMessage(e)) });
  }

  minutes(value: number): string { return formatMinutes(value); }

  countLabel(c: ServiceCategory): string {
    const n = c.service_count ?? 0;
    return `${n} ${(n === 1 ? this.singular() : this.plural()).toLowerCase()}`;
  }

  money(value: string, currency: string): string {
    return `${Number(value).toLocaleString('es-MX', { style: 'currency', currency })}`;
  }

  categoryName(id: number | null): string { return this.categories().find(c => c.id === id)?.name ?? '—'; }

  addCategory(): void {
    this.act(this.api.createCategory(this.newCategory.trim()), 'Categoría agregada.', () => { this.newCategory = ''; });
  }

  rename(c: ServiceCategory): void {
    const name = prompt('Nuevo nombre de la categoría', c.name)?.trim();
    if (name && name !== c.name) this.act(this.api.renameCategory(c.id, name), 'Categoría renombrada.');
  }

  remove(c: ServiceCategory): void {
    if (confirm(`¿Eliminar la categoría «${c.name}»?`)) this.act(this.api.deleteCategory(c.id), 'Categoría eliminada.');
  }

  private act(request: Observable<unknown>, ok: string, after?: () => void): void {
    this.error.set(null);
    this.message.set(null);
    request.subscribe({
      next: () => { after?.(); this.message.set(ok); this.loadCategories(); },
      error: e => this.error.set(catalogErrorMessage(e)),
    });
  }

  private loadCategories(): void {
    this.api.listCategories().subscribe({ next: items => this.categories.set(items), error: () => undefined });
  }
}
