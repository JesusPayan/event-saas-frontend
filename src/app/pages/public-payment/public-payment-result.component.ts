import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo';

/**
 * PAY-01: página pública a la que Mercado Pago regresa al cliente final después de pagar.
 * Solo informa; el pago se registra en el servidor cuando Mercado Pago lo confirma.
 * AGENDA-PAYMENTS-01: también es el regreso del anticipo de una cita (`/reservar/pago`, `data.agenda`).
 */
@Component({
  selector: 'app-public-payment-result',
  standalone: true,
  imports: [BrandLogoComponent],
  template: `
<main class="flex min-h-screen items-center justify-center bg-slate-50 p-4">
  <section class="card w-full max-w-md space-y-4 p-8 text-center">
    <app-brand-logo />
    <h1 class="text-xl font-semibold text-slate-900">{{ title() }}</h1>
    <p class="text-sm text-slate-600">{{ detail() }}</p>
    @if (agenda) {
      <p class="text-xs text-slate-500">Puedes cerrar esta pestaña. Regresa a la pestaña de tu cita (o abre tu enlace privado) y toca «Ya pagué: actualizar».</p>
    } @else {
      <p class="text-xs text-slate-500">Puedes cerrar esta ventana. Si tienes dudas sobre tu pago, contacta a la empresa que te envió el enlace.</p>
    }
  </section>
</main>
`
})
export class PublicPaymentResultComponent {
  private readonly route = inject(ActivatedRoute);
  readonly agenda = !!this.route.snapshot.data['agenda'];
  private readonly status = (this.route.snapshot.queryParamMap.get('collection_status')
    ?? this.route.snapshot.queryParamMap.get('status') ?? '').toLowerCase();

  readonly title = computed(() => {
    if (this.status === 'approved') return '¡Gracias! Tu pago fue aprobado';
    if (this.status === 'pending' || this.status === 'in_process') return 'Tu pago está en proceso';
    if (this.status === 'rejected' || this.status === 'failure' || this.status === 'null') return 'El pago no se completó';
    return 'Gracias';
  });

  readonly detail = computed(() => {
    if (this.status === 'approved') return 'La empresa recibirá la confirmación de Mercado Pago en unos momentos.';
    if (this.status === 'pending' || this.status === 'in_process') {
      return 'Mercado Pago te avisará cuando se acredite. La empresa verá el pago en cuanto se apruebe.';
    }
    if (this.status === 'rejected' || this.status === 'failure' || this.status === 'null') {
      return 'No se realizó ningún cargo. Puedes intentarlo de nuevo con el mismo enlace mientras esté vigente.';
    }
    return 'Mercado Pago procesará tu pago y la empresa recibirá la confirmación.';
  });
}
