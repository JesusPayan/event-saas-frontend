import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import { AuthService } from '../../services/auth.service';
import { SuiteApp, SuiteService } from '../../services/suite.service';

const SUBSCRIPTION_STATUS: Record<string, string> = {
  trialing: 'En prueba', active: 'Activa', past_due: 'Pago pendiente', paused: 'Pausada',
  canceled: 'Cancelada', expired: 'Vencida', incomplete: 'Incompleta',
};

/**
 * AGENDA-CORE-01: portal «Mis aplicaciones» de EasiAcc Suite. Muestra solo lo que el servidor informa:
 * apps con acceso, disponibles para contratar y próximamente (estas nunca se ofrecen como contratables).
 */
@Component({
  selector: 'app-suite-page',
  standalone: true,
  imports: [RouterLink, DatePipe],
  template: `
<section class="space-y-6">
  <header>
    <h1 class="page-title">Mis aplicaciones</h1>
    <p class="page-subtitle">Aplicaciones de EasiAcc para {{ companyName() }}. Cambia de una a otra sin volver a iniciar sesión.</p>
  </header>

  @if (deniedApp(); as denied) {
    <div role="alert" class="alert-error">
      No tienes acceso a {{ denied.name }}: {{ suite.reasonLabel(denied.reason) }}.
      @if (denied.reason === 'not_subscribed' || denied.reason === 'app_unavailable') {
        Esta aplicación se habilita por invitación mientras está en vista previa.
      }
    </div>
  }

  @if (!suite.loaded()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando aplicaciones…</div>
  } @else {
    <section aria-labelledby="suite-mine">
      <h2 id="suite-mine" class="mb-3 text-lg font-semibold text-slate-900">Con acceso</h2>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (app of mine(); track app.code) {
          <article class="card flex flex-col gap-3">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-base font-semibold text-slate-900">{{ app.name }}</h3>
              @if (app.status === 'preview') { <span class="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Vista previa</span> }
            </div>
            <p class="text-sm text-slate-600">{{ app.description }}</p>
            @if (app.subscription; as sub) {
              <p class="text-xs text-slate-500">
                {{ sub.plan_name ?? 'Plan' }} · {{ statusLabel(sub.status) }}
                @if (sub.status === 'trialing' && sub.trial_ends_at) { · prueba hasta {{ sub.trial_ends_at + 'Z' | date:'dd/MM/yyyy' }} }
                @else if (sub.current_period_end) { · vigente hasta {{ sub.current_period_end + 'Z' | date:'dd/MM/yyyy' }} }
              </p>
            }
            <div class="mt-auto"><a class="btn-primary" [routerLink]="app.route">Abrir</a></div>
          </article>
        } @empty {
          <p class="text-sm text-slate-500">Aún no tienes aplicaciones con acceso.</p>
        }
      </div>
    </section>

    @if (others().length) {
    <section aria-labelledby="suite-others">
      <h2 id="suite-others" class="mb-3 text-lg font-semibold text-slate-900">Otras aplicaciones</h2>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (app of others(); track app.code) {
          <article class="card flex flex-col gap-3">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-base font-semibold text-slate-900">{{ app.name }}</h3>
              <span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{{ suite.reasonLabel(app.access.reason) }}</span>
            </div>
            <p class="text-sm text-slate-600">{{ app.description }}</p>
            @if (app.purchasable && canManageBilling()) {
              <div class="mt-auto"><a class="btn-secondary" routerLink="/billing/plans">Ver planes</a></div>
            } @else if (app.status === 'preview') {
              <p class="mt-auto text-xs text-slate-500">En vista previa: se habilita por invitación de EasiAcc.</p>
            }
          </article>
        }
      </div>
    </section>
    }

    @if (comingSoon().length) {
    <section aria-labelledby="suite-soon">
      <h2 id="suite-soon" class="mb-3 text-lg font-semibold text-slate-900">Próximamente</h2>
      <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        @for (app of comingSoon(); track app.code) {
          <li class="rounded-xl border border-dashed border-slate-300 bg-white p-4">
            <p class="text-sm font-semibold text-slate-700">{{ app.name }}</p>
            <p class="text-xs text-slate-500">{{ app.description }}</p>
          </li>
        }
      </ul>
      <p class="mt-2 text-xs text-slate-500">Aún no están disponibles ni se pueden contratar.</p>
    </section>
    }
  }

  <section class="card" aria-labelledby="suite-account">
    <h2 id="suite-account" class="text-lg font-semibold text-slate-900">Empresa y cuenta</h2>
    <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
      <div><dt class="text-slate-500">Empresa</dt><dd class="font-medium text-slate-900">{{ companyName() }}</dd></div>
      <div><dt class="text-slate-500">Usuario</dt><dd class="font-medium text-slate-900">{{ auth.me()?.email }}</dd></div>
    </dl>
    <nav class="mt-4 flex flex-wrap gap-2" aria-label="Accesos de la cuenta">
      @if (auth.hasPermission('tenant.read') && !auth.delegatedAccess()) {
        <a class="btn-secondary" routerLink="/billing/subscription">Suscripción y facturación</a>
        <a class="btn-secondary" routerLink="/billing/plans">Planes y precios</a>
      }
      @if (auth.hasPermission('members.read')) { <a class="btn-secondary" routerLink="/members">Miembros y accesos</a> }
      <a class="btn-secondary" routerLink="/tenants">Cambiar de empresa</a>
    </nav>
  </section>
</section>
`,
})
export class SuitePageComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly suite = inject(SuiteService);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);

  readonly mine = computed(() => this.suite.apps().filter(a => a.access.allowed && a.route));
  readonly others = computed(() => this.suite.apps().filter(a => !a.access.allowed && a.status !== 'coming_soon'));
  readonly comingSoon = computed(() => this.suite.apps().filter(a => a.status === 'coming_soon'));
  readonly companyName = computed(() => this.auth.tenant()?.name || this.auth.tenant()?.slug || 'tu empresa');

  /** Motivo con el que el guard de la app redirigió aquí (?app=agenda&reason=…). */
  readonly deniedApp = computed(() => {
    const params = this.query();
    const code = params?.get('app');
    if (!code) return null;
    const app: SuiteApp | undefined = this.suite.apps().find(a => a.code === code);
    return { name: app?.name ?? 'esa aplicación', reason: params?.get('reason') ?? 'app_unavailable' };
  });

  ngOnInit(): void { this.suite.loadApps().subscribe(); }

  canManageBilling(): boolean { return this.auth.hasPermission('billing.manage'); }

  statusLabel(status: string): string { return SUBSCRIPTION_STATUS[status] ?? status; }
}
