import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { AdminPlan, BillingInterval, BillingService, FeatureDef, ProductCode } from '../billing.service';

const ERRORS: Record<string, string> = {
  invalid_code: 'Clave inválida: minúsculas, números, guion o guion bajo (3 a 60 caracteres, empieza con letra).',
  reserved_code: 'Esa clave está reservada.',
  plan_code_taken: 'Ya existe un plan con esa clave.',
  required: 'Completa los campos obligatorios.',
  invalid_value: 'Revisa el texto (sin < ni >).',
  plan_without_price: 'Para activar el plan captura al menos un precio.',
  plan_without_entitlements: 'Para activar el plan guarda sus límites.',
  plan_without_access: 'Un plan de Agenda activo debe incluir el acceso a EasiAcc Agenda.',
  plan_in_use: 'El plan ya tiene suscripciones: sus límites no cambian. Crea otro plan.',
  free_tier_locked: 'El nivel gratuito no se edita desde aquí.',
  invalid_limit: 'Límite inválido: un número entero (0 o más) o vacío para ilimitado.',
  missing_feature: 'Faltan límites por capturar.',
  invalid_amount: 'Importe inválido: número positivo con máximo dos decimales.',
  price_exists_use_reprice: 'Ya hay un precio para esa moneda y periodicidad: cámbialo en «Precios de planes».',
  state_unchanged: 'No hay cambios.',
};

const PRODUCT_LABELS: Record<ProductCode, string> = { events: 'EasiAcc Events', agenda: 'EasiAcc Agenda' };

/**
 * AGENDA-BILLING-01: planes de Events y Agenda (solo `platform.plans.manage`). Los planes nacen inactivos y sin
 * precio; el dueño captura límites y precios. Aquí no hay importes sugeridos ni precargados.
 */
@Component({
  selector: 'app-billing-admin-plans',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-6xl space-y-6">
  <header>
    <h1 class="page-title">Planes</h1>
    <p class="page-subtitle">Planes de cada aplicación: límites y primer precio. Los cambios de importe se hacen en
      <a routerLink="/platform/prices" class="font-semibold text-blue-700 underline">Precios de planes</a> (con versiones).</p>
  </header>

  @if (error()) { <p class="alert-error" role="alert">{{ error() }}</p> }
  @if (message()) { <p class="alert-success" role="status">{{ message() }}</p> }

  <div class="card flex flex-wrap items-end gap-3">
    <label class="form-label" for="bap-product">Aplicación
      <select id="bap-product" class="form-control min-w-[13rem]" [ngModel]="product()" (ngModelChange)="setProduct($event)">
        <option value="">Todas</option>
        <option value="events">EasiAcc Events</option>
        <option value="agenda">EasiAcc Agenda</option>
      </select>
    </label>
    <p class="text-sm text-slate-600">El cobro en línea con Mercado Pago solo vende planes de Events; los de Agenda se
      asignan desde Suscripciones mientras sus condiciones comerciales no se publiquen.</p>
  </div>

  <form class="card space-y-3" (ngSubmit)="create()" aria-labelledby="bap-new">
    <h2 id="bap-new" class="text-lg font-semibold text-slate-900">Nuevo plan</h2>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label class="form-label" for="bap-code">Clave
        <input id="bap-code" class="form-control" name="code" [(ngModel)]="draft.code" maxlength="60" required
               placeholder="p. ej. agenda-basico" autocomplete="off" /></label>
      <label class="form-label" for="bap-name">Nombre
        <input id="bap-name" class="form-control" name="name" [(ngModel)]="draft.name" maxlength="120" required /></label>
      <label class="form-label" for="bap-prod">Aplicación
        <select id="bap-prod" class="form-control" name="product_code" [(ngModel)]="draft.product_code">
          <option value="agenda">EasiAcc Agenda</option>
          <option value="events">EasiAcc Events</option>
        </select></label>
      <label class="form-label" for="bap-desc">Descripción (opcional)
        <input id="bap-desc" class="form-control" name="description" [(ngModel)]="draft.description" maxlength="500" /></label>
    </div>
    <p class="text-xs text-slate-500">El plan se crea inactivo, sin precio ni límites.</p>
    <button type="submit" class="btn-primary" [disabled]="busy()">Crear plan</button>
  </form>

  @if (loading()) {
    <p class="text-sm text-slate-500">Cargando planes…</p>
  } @else if (plans().length === 0) {
    <p class="card text-sm text-slate-600">No hay planes para esta aplicación.</p>
  }

  @for (plan of plans(); track plan.id) {
    <article class="card space-y-4" [attr.aria-labelledby]="'bap-plan-' + plan.id">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 [id]="'bap-plan-' + plan.id" class="text-lg font-semibold text-slate-900">{{ plan.name }}
            <span class="text-sm font-normal text-slate-500">({{ plan.code }})</span></h2>
          <p class="text-sm text-slate-600">{{ productLabel(plan.product_code) }} ·
            {{ plan.active_subscriptions }} suscripción(es) vigente(s)
            @if (plan.is_free_tier) { · Nivel gratuito }</p>
        </div>
        <span class="rounded-full px-2 py-1 text-xs font-semibold"
              [class]="plan.active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-700'">
          {{ plan.active ? 'Activo' : 'Inactivo' }}</span>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <section class="space-y-2" [attr.aria-label]="'Límites de ' + plan.name">
          <h3 class="font-semibold text-slate-800">Límites</h3>
          @if (plan.entitlements_locked) {
            <p class="text-xs text-slate-500">
              {{ plan.is_free_tier ? 'El nivel gratuito no se edita aquí.' : 'Con suscripciones los límites no cambian; crea otro plan.' }}</p>
          }
          <table class="w-full text-sm">
            <tbody>
              @for (f of featuresFor(plan); track f.code) {
                <tr class="border-b border-slate-100">
                  <th scope="row" class="py-1 pr-2 text-left font-normal text-slate-700">
                    <label [for]="'bap-f-' + plan.id + '-' + f.code">{{ f.label }}</label></th>
                  <td class="py-1">
                    @if (f.kind === 'switch') {
                      <select [id]="'bap-f-' + plan.id + '-' + f.code" class="form-control"
                              [disabled]="plan.entitlements_locked"
                              [ngModel]="limitDraft(plan, f.code)" (ngModelChange)="setLimit(plan, f.code, $event)">
                        <option value="">—</option>
                        <option value="1">Incluido</option>
                        <option value="0">No incluido</option>
                      </select>
                    } @else {
                      <input [id]="'bap-f-' + plan.id + '-' + f.code" class="form-control" inputmode="numeric"
                             [disabled]="plan.entitlements_locked" placeholder="Ilimitado"
                             [ngModel]="limitDraft(plan, f.code)" (ngModelChange)="setLimit(plan, f.code, $event)" />
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
          @if (!plan.entitlements_locked) {
            <button type="button" class="btn-secondary" [disabled]="busy()" (click)="saveLimits(plan)">Guardar límites</button>
          }
        </section>

        <section class="space-y-2" [attr.aria-label]="'Precios de ' + plan.name">
          <h3 class="font-semibold text-slate-800">Precios</h3>
          @if (plan.prices.length === 0) {
            <p class="text-sm text-slate-600">Sin precios capturados.</p>
          } @else {
            <ul class="text-sm text-slate-700">
              @for (p of plan.prices; track p.id) {
                <li>{{ p.currency }} {{ p.amount }} / {{ p.billing_interval === 'year' ? 'año' : 'mes' }} · v{{ p.version }}
                  {{ p.active ? '' : '(inactivo)' }}</li>
              }
            </ul>
          }
          @if (!plan.is_free_tier) {
            <div class="flex flex-wrap items-end gap-2">
              <label class="form-label" [for]="'bap-cur-' + plan.id">Moneda
                <select [id]="'bap-cur-' + plan.id" class="form-control min-w-[6.5rem]" [(ngModel)]="priceDraft(plan.id).currency">
                  <option value="MXN">MXN</option><option value="USD">USD</option></select></label>
              <label class="form-label" [for]="'bap-int-' + plan.id">Periodicidad
                <select [id]="'bap-int-' + plan.id" class="form-control min-w-[8.5rem]" [(ngModel)]="priceDraft(plan.id).billing_interval">
                  <option value="month">Mensual</option><option value="year">Anual</option></select></label>
              <label class="form-label" [for]="'bap-amt-' + plan.id">Importe
                <input [id]="'bap-amt-' + plan.id" class="form-control" inputmode="decimal"
                       [(ngModel)]="priceDraft(plan.id).amount" /></label>
              <button type="button" class="btn-secondary" [disabled]="busy()" (click)="addPrice(plan)">Agregar precio</button>
            </div>
            <p class="text-xs text-slate-500">Solo el primer precio de cada moneda y periodicidad; después se cambia con versiones.</p>
          }
        </section>
      </div>

      @if (!plan.is_free_tier) {
        <div class="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          @if (plan.active) {
            <button type="button" class="btn-secondary" [disabled]="busy()" (click)="setActive(plan, false)">Desactivar plan</button>
          } @else {
            <button type="button" class="btn-primary" [disabled]="busy()" (click)="setActive(plan, true)">Activar plan</button>
          }
        </div>
      }
    </article>
  }
</section>
`,
})
export class BillingAdminPlansComponent {
  private readonly api = inject(BillingService);
  readonly plans = signal<AdminPlan[]>([]);
  readonly features = signal<Record<string, FeatureDef[]>>({});
  readonly product = signal<ProductCode | ''>('agenda');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  draft = { code: '', name: '', description: '', product_code: 'agenda' as ProductCode };
  private limits: Record<number, Record<string, string>> = {};
  private prices: Record<number, { currency: string; billing_interval: BillingInterval; amount: string }> = {};

  constructor() {
    void this.load();
  }

  productLabel(code: ProductCode): string {
    return PRODUCT_LABELS[code] ?? code;
  }

  featuresFor(plan: AdminPlan): FeatureDef[] {
    return this.features()[plan.product_code] ?? [];
  }

  setProduct(value: ProductCode | ''): void {
    this.product.set(value);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.adminPlans(this.product()));
      this.features.set(r.features);
      this.plans.set(r.items);
      this.limits = {};
      for (const plan of r.items) {
        this.limits[plan.id] = {};
        for (const e of plan.entitlements) {
          this.limits[plan.id][e.feature_code] = e.limit_value === null ? '' : String(e.limit_value);
        }
      }
    } catch (err) {
      this.error.set(err instanceof HttpErrorResponse && err.status === 403
        ? 'Acceso restringido al dueño de la plataforma.' : 'No fue posible cargar los planes.');
    } finally {
      this.loading.set(false);
    }
  }

  limitDraft(plan: AdminPlan, code: string): string {
    return this.limits[plan.id]?.[code] ?? '';
  }

  setLimit(plan: AdminPlan, code: string, value: string): void {
    (this.limits[plan.id] ??= {})[code] = value;
  }

  priceDraft(planId: number) {
    return (this.prices[planId] ??= { currency: 'MXN', billing_interval: 'month', amount: '' });
  }

  private async run(action: () => Promise<string>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      this.message.set(await action());
      await this.load();
    } catch (err) {
      const code = err instanceof HttpErrorResponse ? err.error?.error : '';
      this.error.set(ERRORS[code] ?? 'No fue posible guardar el cambio.');
    } finally {
      this.busy.set(false);
    }
  }

  create(): Promise<void> {
    const body = { code: this.draft.code.trim(), name: this.draft.name.trim(),
                   description: this.draft.description.trim() || null, product_code: this.draft.product_code };
    return this.run(async () => {
      await firstValueFrom(this.api.createPlan(body));
      this.draft = { code: '', name: '', description: '', product_code: body.product_code };
      return 'Plan creado (inactivo). Captura sus límites y su precio.';
    });
  }

  saveLimits(plan: AdminPlan): Promise<void> {
    const values: Record<string, number | null> = {};
    for (const f of this.featuresFor(plan)) {
      const raw = (this.limits[plan.id]?.[f.code] ?? '').trim();
      if (f.kind === 'switch' && raw === '') {
        this.error.set(ERRORS['missing_feature']);
        return Promise.resolve();
      }
      if (raw !== '' && !/^\d{1,7}$/.test(raw)) {
        this.error.set(ERRORS['invalid_limit']);
        return Promise.resolve();
      }
      values[f.code] = raw === '' ? null : Number(raw);
    }
    return this.run(async () => {
      await firstValueFrom(this.api.setPlanEntitlements(plan.id, values));
      return `Límites de «${plan.name}» guardados.`;
    });
  }

  addPrice(plan: AdminPlan): Promise<void> {
    const draft = this.priceDraft(plan.id);
    const amount = draft.amount.trim();
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      this.error.set(ERRORS['invalid_amount']);
      return Promise.resolve();
    }
    return this.run(async () => {
      await firstValueFrom(this.api.addPlanPrice(plan.id, { ...draft, amount }));
      delete this.prices[plan.id];
      return `Precio agregado a «${plan.name}».`;
    });
  }

  setActive(plan: AdminPlan, active: boolean): Promise<void> {
    return this.run(async () => {
      await firstValueFrom(this.api.updatePlan(plan.id, { active }));
      return active ? `«${plan.name}» activado.` : `«${plan.name}» desactivado: ya no se ofrece; las suscripciones vigentes no cambian.`;
    });
  }
}
