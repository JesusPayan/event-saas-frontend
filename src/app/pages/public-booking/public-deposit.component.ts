import { Component, input, output } from '@angular/core';

import { PublicPayment, priceLabel } from '../../services/agenda-public.service';

/**
 * AGENDA-PAYMENTS-01: anticipo de una cita para el cliente (portal y «Mi cita»). El pago se hace en el Checkout Pro de
 * Mercado Pago de la empresa (en otra pestaña, para no perder el enlace privado); el servidor confirma la cita solo
 * cuando Mercado Pago aprueba el pago.
 */
@Component({
  selector: 'app-public-deposit',
  host: { class: 'block' },
  standalone: true,
  template: `
@if (payment(); as p) {
  <div class="space-y-2 rounded-lg border p-3 text-sm" [class]="box(p)" role="region" aria-label="Anticipo">
    @switch (p.status) {
      @case ('pending') {
        <p class="font-semibold">Para apartar tu cita paga el anticipo de {{ amount(p) }}.</p>
        @if (p.expires_at) { <p>Tienes hasta las {{ time(p.expires_at) }}</p> }
        <p class="text-xs">Si no se paga a tiempo, el horario se libera. Pagas en Mercado Pago a nombre de {{ businessName() }}.</p>
        <div class="flex flex-col gap-2 sm:flex-row">
          @if (p.checkout_url) {
            <a class="btn-primary min-h-11 justify-center text-center" [href]="p.checkout_url" target="_blank" rel="noopener noreferrer">Pagar anticipo con Mercado Pago ↗</a>
          } @else {
            <button type="button" class="btn-primary min-h-11" [disabled]="busy()" (click)="pay.emit()">Pagar anticipo con Mercado Pago</button>
          }
          <button type="button" class="btn-secondary min-h-11" [disabled]="busy()" (click)="refresh.emit()">Ya pagué: actualizar</button>
        </div>
      }
      @case ('paid') { <p class="font-semibold">Anticipo pagado: {{ amount(p) }}.</p> }
      @case ('review') { <p>Recibimos un pago y {{ businessName() }} lo está revisando; se comunicará contigo.</p> }
      @default { <p>Este servicio pide un anticipo de {{ amount(p) }}. {{ businessName() }} te dirá cómo pagarlo.</p> }
    }
  </div>
}
`,
})
export class PublicDepositComponent {
  readonly payment = input<PublicPayment | null>(null);
  readonly businessName = input('el negocio');
  readonly timezone = input('America/Mexico_City');
  readonly busy = input(false);
  readonly pay = output<void>();
  readonly refresh = output<void>();

  amount(p: PublicPayment): string { return priceLabel(p.deposit_amount, p.currency); }

  time(iso: string): string {
    return new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: this.timezone() })
      .format(new Date(iso));
  }

  box(p: PublicPayment): string {
    if (p.status === 'paid') return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    if (p.status === 'pending') return 'border-blue-200 bg-blue-50 text-blue-900';
    return 'border-amber-200 bg-amber-50 text-amber-900';
  }
}
