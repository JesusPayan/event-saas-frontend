import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ContractPaymentsService, OnlinePaymentsStatus } from '../../../services/contract-payments.service';

// PAY-01: motivos con los que el servidor regresa del flujo OAuth (?mp=error&reason=…).
const REASONS: Record<string, string> = {
  authorization_denied: 'Cancelaste la autorización en Mercado Pago.',
  invalid_state: 'La solicitud de conexión venció o ya se usó. Inténtalo de nuevo.',
  authorization_rejected: 'Mercado Pago rechazó la autorización. Inténtalo de nuevo.',
  payment_provider_unavailable: 'Mercado Pago no respondió. Inténtalo en unos minutos.',
  feature_disabled: 'El cobro en línea aún no está disponible.',
  payments_not_configured: 'El cobro en línea no está configurado en la plataforma.'
};

@Component({
  selector: 'app-online-payments-settings',
  standalone: true,
  imports: [CommonModule],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header>
    <h1 class="page-title">Cobros en línea</h1>
    <p class="page-subtitle">Conecta la cuenta de Mercado Pago de tu empresa para enviar enlaces de pago de tus contratos.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card p-6 text-sm text-slate-500">Cargando…</div>
  } @else if (status(); as s) {
    @if (!s.enabled) {
      <div class="card p-6 text-sm text-slate-600">El cobro en línea estará disponible próximamente.</div>
    } @else if (!s.configured) {
      <div class="card p-6 text-sm text-slate-600">El cobro en línea aún no está configurado en la plataforma.</div>
    } @else {
      <div class="card space-y-4 p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm text-slate-500">Mercado Pago</p>
            <p class="text-lg font-semibold text-slate-900">{{ connectionLabel() }}</p>
            @if (s.connection?.status === 'active') {
              <p class="text-sm text-slate-500">
                Cuenta {{ s.connection?.provider_user_id }} · conectada el {{ s.connection?.connected_at + 'Z' | date:'dd/MM/yyyy' }}
                @if (!s.connection?.live_mode) { · <span class="text-amber-700">modo de prueba</span> }
              </p>
            }
          </div>
          @if (canManage()) {
            @if (s.connection?.status === 'active') {
              <button type="button" class="btn-secondary" (click)="disconnect()" [disabled]="busy()">
                {{ busy() ? 'Desconectando…' : 'Desconectar' }}
              </button>
            } @else {
              <button type="button" class="btn-primary" (click)="connect()" [disabled]="busy()">
                {{ busy() ? 'Abriendo Mercado Pago…' : (s.connection?.status === 'error' ? 'Volver a conectar' : 'Conectar Mercado Pago') }}
              </button>
            }
          }
        </div>
        @if (!canManage()) {
          <p class="text-sm text-slate-500">Solo quien administra la suscripción de la empresa puede conectar o desconectar la cuenta.</p>
        }
        <ul class="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>La autorización se hace en Mercado Pago; EasiAcc no conoce tu contraseña.</li>
          <li>El dinero llega directo a tu cuenta de Mercado Pago. EasiAcc no cobra comisión ({{ s.commission_percent }} %); Mercado Pago aplica sus propias comisiones.</li>
          <li>Los pagos aprobados se registran solos en el contrato. Reembolsos y aclaraciones se gestionan en Mercado Pago.</li>
          <li>Al desconectar se cancelan los enlaces de pago abiertos.</li>
        </ul>
      </div>
    }
  }
</section>
`
})
export class OnlinePaymentsSettingsComponent implements OnInit {
  private readonly api = inject(ContractPaymentsService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  readonly status = signal<OnlinePaymentsStatus | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly canManage = computed(() => this.auth.hasPermission('billing.manage'));
  readonly connectionLabel = computed(() => {
    const status = this.status()?.connection?.status;
    if (status === 'active') return 'Conectada';
    if (status === 'error') return 'Requiere volver a conectar';
    return 'Sin conectar';
  });

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('mp') === 'connected') this.message.set('Cuenta de Mercado Pago conectada.');
    if (params.get('mp') === 'error') {
      this.error.set(REASONS[params.get('reason') ?? ''] ?? 'No se pudo conectar la cuenta de Mercado Pago.');
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.onlineStatus().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: status => this.status.set(status),
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  connect(): void {
    if (!this.canManage() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.api.authorizeOnline().subscribe({
      next: response => {
        // Solo se navega a Mercado Pago (https) y la URL la genera el servidor.
        if (response.authorization_url.startsWith('https://')) {
          window.location.assign(response.authorization_url);
        } else {
          this.busy.set(false);
          this.error.set('La URL de autorización no es válida.');
        }
      },
      error: (err: HttpErrorResponse) => { this.busy.set(false); this.error.set(this.describe(err)); }
    });
  }

  disconnect(): void {
    if (!this.canManage() || this.busy()) return;
    if (!confirm('¿Desconectar Mercado Pago? Se cancelarán los enlaces de pago abiertos.')) return;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.api.disconnectOnline().pipe(finalize(() => this.busy.set(false))).subscribe({
      next: status => { this.status.set(status); this.message.set('Cuenta de Mercado Pago desconectada.'); },
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  private describe(err: HttpErrorResponse): string {
    const code = typeof err.error?.error === 'string' ? err.error.error : '';
    if (REASONS[code]) return REASONS[code];
    if (err.status === 403) return 'No tienes permisos para esta operación.';
    return 'Ocurrió un error de comunicación.';
  }
}
