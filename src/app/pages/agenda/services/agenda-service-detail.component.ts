import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { AgendaBranch, AgendaBranchesService, RESOURCE_TYPE_LABELS, ResourceType } from '../../../services/agenda-branches.service';
import {
  AgendaCatalogService, AgendaProfessional, AgendaServiceInput, AgendaServiceItem, Currency, DEPOSIT_LABELS, DepositType,
  ServiceCategory, catalogErrorMessage, formatMinutes,
} from '../../../services/agenda-catalog.service';

interface VariantRow { id?: number; name: string; duration_minutes: number; price: string; active: boolean; }

interface ServiceForm {
  name: string; description: string; category_id: number | null; duration_minutes: number; buffer_before_minutes: number;
  buffer_after_minutes: number; price: string; currency: Currency; deposit_type: DepositType; deposit_value: string;
  max_clients: number; online_booking: boolean;
}

const EMPTY: ServiceForm = {
  name: '', description: '', category_id: null, duration_minutes: 30, buffer_before_minutes: 0, buffer_after_minutes: 0,
  price: '', currency: 'MXN', deposit_type: 'none', deposit_value: '0', max_clients: 1, online_booking: true,
};

/** AGENDA-CATALOG-01: alta y edición de un servicio (precio, duración, anticipo, variantes, sucursales y recursos). */
@Component({
  selector: 'app-agenda-service-detail',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <header class="space-y-1">
    <a routerLink="/agenda/services" class="text-sm font-semibold text-blue-700 underline">← Servicios</a>
    <h1 class="page-title">{{ service() ? service()!.name : 'Nuevo servicio' }}</h1>
    @if (service()?.status === 'inactive') {
      <p class="text-sm font-medium text-amber-700">Este servicio está desactivado: no se puede agendar.</p>
    }
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else {
    <form class="space-y-6" (ngSubmit)="save()">
      <fieldset class="card grid gap-4 sm:grid-cols-2" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Datos del servicio</legend>
        <h2 class="text-lg font-semibold text-slate-900 sm:col-span-2">Datos generales</h2>
        <div class="sm:col-span-2">
          <label class="form-label" for="s-name">Nombre *</label>
          <input id="s-name" name="name" class="form-control" maxlength="120" required [(ngModel)]="form.name" />
        </div>
        <div class="sm:col-span-2">
          <label class="form-label" for="s-desc">Descripción</label>
          <textarea id="s-desc" name="desc" class="form-control" rows="2" maxlength="1000" [(ngModel)]="form.description"></textarea>
        </div>
        <div>
          <label class="form-label" for="s-cat">Categoría</label>
          <select id="s-cat" name="cat" class="form-control" [(ngModel)]="form.category_id">
            <option [ngValue]="null">Sin categoría</option>
            @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
        </div>
        <div>
          <label class="form-label" for="s-max">Clientes a la vez</label>
          <input id="s-max" name="max" type="number" min="1" max="100" class="form-control" [(ngModel)]="form.max_clients" />
          <p class="form-hint">Más de 1 para clases o servicios grupales.</p>
        </div>
        <div>
          <label class="form-label" for="s-dur">Duración (min) *</label>
          <input id="s-dur" name="dur" type="number" min="5" max="720" step="5" class="form-control" [(ngModel)]="form.duration_minutes" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="form-label" for="s-before">Preparación (min)</label>
            <input id="s-before" name="before" type="number" min="0" max="240" step="5" class="form-control" [(ngModel)]="form.buffer_before_minutes" />
          </div>
          <div>
            <label class="form-label" for="s-after">Limpieza (min)</label>
            <input id="s-after" name="after" type="number" min="0" max="240" step="5" class="form-control" [(ngModel)]="form.buffer_after_minutes" />
          </div>
        </div>
        <p class="form-hint sm:col-span-2">Ocupa la agenda {{ occupied() }} en total (preparación + servicio + limpieza).</p>
        <div>
          <label class="form-label" for="s-price">Precio *</label>
          <input id="s-price" name="price" inputmode="decimal" class="form-control" required [(ngModel)]="form.price" placeholder="0.00" />
        </div>
        <div>
          <label class="form-label" for="s-cur">Moneda</label>
          <select id="s-cur" name="cur" class="form-control" [(ngModel)]="form.currency">
            <option value="MXN">MXN — Peso mexicano</option>
            <option value="USD">USD — Dólar estadounidense</option>
          </select>
        </div>
        <div>
          <label class="form-label" for="s-dep">Anticipo</label>
          <select id="s-dep" name="dep" class="form-control" [(ngModel)]="form.deposit_type">
            @for (d of depositTypes; track d) { <option [value]="d">{{ depositLabel(d) }}</option> }
          </select>
          <p class="form-hint">Por ahora solo se informa; el cobro en línea llegará en un sprint posterior.</p>
        </div>
        @if (form.deposit_type !== 'none') {
          <div>
            <label class="form-label" for="s-depv">{{ form.deposit_type === 'fixed' ? 'Monto del anticipo' : 'Porcentaje (1–100)' }}</label>
            <input id="s-depv" name="depv" inputmode="decimal" class="form-control" [(ngModel)]="form.deposit_value" />
          </div>
        }
        <label class="inline-flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" name="online" [(ngModel)]="form.online_booking" /> Se puede reservar en línea (cuando el portal esté disponible)
        </label>
      </fieldset>

      <fieldset class="card space-y-3" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Variantes</legend>
        <h2 class="text-lg font-semibold text-slate-900">Variantes</h2>
        <p class="text-sm text-slate-500">Opciones con duración y precio propios (p. ej. «Cabello largo»). Usan la misma preparación, limpieza y anticipo.</p>
        @for (v of variants; track $index; let i = $index) {
          <div class="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <div>
              <label class="form-label" [for]="'v-name-' + i">Nombre</label>
              <input class="form-control" [id]="'v-name-' + i" [name]="'v-name-' + i" maxlength="80" [(ngModel)]="v.name" />
            </div>
            <div>
              <label class="form-label" [for]="'v-dur-' + i">Duración (min)</label>
              <input class="form-control" type="number" min="5" max="720" step="5" [id]="'v-dur-' + i" [name]="'v-dur-' + i" [(ngModel)]="v.duration_minutes" />
            </div>
            <div>
              <label class="form-label" [for]="'v-price-' + i">Precio</label>
              <input class="form-control" inputmode="decimal" [id]="'v-price-' + i" [name]="'v-price-' + i" [(ngModel)]="v.price" />
            </div>
            <div class="flex items-center gap-3 pb-2">
              <label class="inline-flex items-center gap-1 text-sm"><input type="checkbox" [name]="'v-act-' + i" [(ngModel)]="v.active" /> Activa</label>
              @if (canManage()) { <button type="button" class="text-sm font-semibold text-red-700 underline" (click)="removeVariant(i)">Quitar</button> }
            </div>
          </div>
        }
        @if (canManage() && variants.length < 20) {
          <button type="button" class="text-sm font-semibold text-blue-700 underline" (click)="addVariant()">+ Agregar variante</button>
        }
      </fieldset>

      <fieldset class="card space-y-3" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Sucursales y recursos</legend>
        <h2 class="text-lg font-semibold text-slate-900">Dónde se ofrece</h2>
        <div class="flex flex-wrap gap-4">
          @for (b of branches(); track b.id) {
            <label class="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" [name]="'b-' + b.id" [checked]="branchIds.has(b.id)" (change)="toggleBranch(b.id)" />
              {{ b.name }}@if (b.status === 'inactive') { <span class="text-xs text-slate-500">(desactivada)</span> }
            </label>
          } @empty {
            <p class="text-sm text-slate-500">Registra una sucursal para poder ofrecer el servicio.</p>
          }
        </div>
        <h3 class="pt-2 text-sm font-semibold text-slate-900">Recursos que necesita</h3>
        <p class="text-sm text-slate-500">Cuando se habiliten las citas, se apartará uno libre de cada tipo en la sucursal.</p>
        <div class="grid gap-2 sm:grid-cols-2">
          @for (t of resourceTypes; track t) {
            <div class="flex items-center gap-2 text-sm">
              <input type="checkbox" [id]="'r-' + t" [name]="'r-' + t" [checked]="resourceQty[t] > 0" (change)="toggleResource(t)" />
              <label [for]="'r-' + t" class="flex-1">{{ resourceLabel(t) }}</label>
              @if (resourceQty[t] > 0) {
                <label class="sr-only" [for]="'rq-' + t">Cantidad de {{ resourceLabel(t) }}</label>
                <input class="form-control w-20" type="number" min="1" max="5" [id]="'rq-' + t" [name]="'rq-' + t" [(ngModel)]="resourceQty[t]" />
              }
            </div>
          }
        </div>
      </fieldset>

      @if (service()?.professional_ids?.length) {
        <p class="text-sm text-slate-600">Lo realizan {{ service()!.professional_ids!.length }} profesional(es):
          {{ professionalNames() }}.</p>
      }

      @if (canManage()) {
        <div class="flex flex-wrap justify-end gap-2">
          @if (service()) {
            <button type="button" class="btn-secondary" (click)="toggleStatus()" [disabled]="saving()">
              {{ service()!.status === 'active' ? 'Desactivar' : 'Reactivar' }}
            </button>
          }
          <button type="submit" class="btn-primary" [disabled]="saving() || !form.name.trim() || !form.price">
            {{ saving() ? 'Guardando…' : (service() ? 'Guardar cambios' : 'Crear servicio') }}
          </button>
        </div>
      }
    </form>
  }
</section>
`,
})
export class AgendaServiceDetailComponent implements OnInit {
  private readonly api = inject(AgendaCatalogService);
  private readonly branchesApi = inject(AgendaBranchesService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly service = signal<AgendaServiceItem | null>(null);
  readonly categories = signal<ServiceCategory[]>([]);
  readonly branches = signal<AgendaBranch[]>([]);
  readonly professionals = signal<AgendaProfessional[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.services.manage') && !this.auth.delegatedAccess());
  readonly depositTypes = Object.keys(DEPOSIT_LABELS) as DepositType[];
  readonly resourceTypes = Object.keys(RESOURCE_TYPE_LABELS) as ResourceType[];

  form: ServiceForm = { ...EMPTY };
  variants: VariantRow[] = [];
  branchIds = new Set<number>();
  resourceQty: Record<ResourceType, number> = { room: 0, chair: 0, station: 0, equipment: 0, other: 0 };

  ngOnInit(): void {
    this.api.listCategories().subscribe({ next: c => this.categories.set(c), error: () => undefined });
    this.branchesApi.listBranches(true).subscribe({ next: b => this.branches.set(b), error: () => undefined });
    const raw = this.route.snapshot.paramMap.get('id');
    if (!raw || raw === 'new') { this.loading.set(false); return; }
    this.api.getService(Number(raw)).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: s => this.apply(s),
      error: e => this.error.set(catalogErrorMessage(e)),
    });
    this.api.listProfessionals({ includeInactive: true }).subscribe({ next: p => this.professionals.set(p), error: () => undefined });
  }

  occupied(): string {
    return formatMinutes(Number(this.form.buffer_before_minutes || 0) + Number(this.form.duration_minutes || 0) + Number(this.form.buffer_after_minutes || 0));
  }

  depositLabel(d: DepositType): string { return DEPOSIT_LABELS[d]; }

  resourceLabel(t: ResourceType): string { return RESOURCE_TYPE_LABELS[t]; }

  professionalNames(): string {
    const ids = new Set(this.service()?.professional_ids ?? []);
    return this.professionals().filter(p => ids.has(p.id)).map(p => p.display_name).join(', ');
  }

  addVariant(): void {
    this.variants.push({ name: '', duration_minutes: Number(this.form.duration_minutes) || 30, price: this.form.price, active: true });
  }

  removeVariant(index: number): void { this.variants.splice(index, 1); }

  toggleBranch(id: number): void {
    if (this.branchIds.has(id)) this.branchIds.delete(id); else this.branchIds.add(id);
  }

  toggleResource(t: ResourceType): void { this.resourceQty[t] = this.resourceQty[t] > 0 ? 0 : 1; }

  save(): void {
    const f = this.form;
    const payload: AgendaServiceInput = {
      name: f.name.trim(), description: f.description.trim() || null, category_id: f.category_id,
      duration_minutes: Number(f.duration_minutes), buffer_before_minutes: Number(f.buffer_before_minutes),
      buffer_after_minutes: Number(f.buffer_after_minutes), price: String(f.price).trim(), currency: f.currency,
      deposit_type: f.deposit_type, deposit_value: f.deposit_type === 'none' ? '0' : String(f.deposit_value).trim(),
      max_clients: Number(f.max_clients), online_booking: f.online_booking,
      branch_ids: [...this.branchIds],
      resources: this.resourceTypes.filter(t => this.resourceQty[t] > 0).map(t => ({ resource_type: t, quantity: Number(this.resourceQty[t]) })),
      variants: this.variants.map((v, i) => ({
        ...(v.id ? { id: v.id } : {}), name: v.name.trim(), duration_minutes: Number(v.duration_minutes),
        price: String(v.price).trim(), status: v.active ? 'active' : 'inactive', sort_order: i,
      })),
    };
    const current = this.service();
    this.run(current ? this.api.updateService(current.id, payload) : this.api.createService(payload), s => {
      if (current) { this.apply(s); this.message.set('Servicio guardado.'); }
      else void this.router.navigate(['/agenda/services', s.id]);
    });
  }

  toggleStatus(): void {
    const s = this.service();
    if (!s) return;
    const next = s.status === 'active' ? 'inactive' : 'active';
    if (next === 'inactive' && !confirm('¿Desactivar el servicio? Ya no se podrá agendar. No se borra nada.')) return;
    this.run(this.api.updateService(s.id, { status: next }), updated => {
      this.apply(updated);
      this.message.set(next === 'active' ? 'Servicio reactivado.' : 'Servicio desactivado.');
    });
  }

  private run(request: Observable<AgendaServiceItem>, done: (s: AgendaServiceItem) => void): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: s => done(s),
      error: e => this.error.set(catalogErrorMessage(e)),
    });
  }

  private apply(s: AgendaServiceItem): void {
    const professionalIds = s.professional_ids ?? this.service()?.professional_ids;
    this.service.set({ ...s, professional_ids: professionalIds });
    this.form = {
      name: s.name, description: s.description ?? '', category_id: s.category_id, duration_minutes: s.duration_minutes,
      buffer_before_minutes: s.buffer_before_minutes, buffer_after_minutes: s.buffer_after_minutes, price: s.price,
      currency: s.currency, deposit_type: s.deposit_type, deposit_value: s.deposit_value, max_clients: s.max_clients,
      online_booking: s.online_booking,
    };
    this.variants = (s.variants ?? []).map(v => ({ id: v.id, name: v.name, duration_minutes: v.duration_minutes, price: v.price, active: v.status === 'active' }));
    this.branchIds = new Set(s.branch_ids);
    this.resourceQty = { room: 0, chair: 0, station: 0, equipment: 0, other: 0 };
    for (const r of s.resources ?? []) this.resourceQty[r.resource_type] = r.quantity;
  }
}
