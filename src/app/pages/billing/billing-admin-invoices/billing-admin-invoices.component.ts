import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { BillingInvoice, BillingService, CfdiStatus, INVOICE_STATUS_LABELS, Page } from '../billing.service';

/**
 * CFDI-01: facturas de los cobros de EasiAcc (plataforma, `platform.billing.operate`). Muestra si la facturación está
 * configurada (bandera, PAC y datos del emisor, sin sus valores) y permite reintentar las fallidas.
 */
@Component({
  selector: 'app-billing-admin-invoices',
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
<section class="mx-auto w-full max-w-6xl space-y-6">
  <header>
    <h1 class="page-title">Facturas (CFDI)</h1>
    <p class="page-subtitle">Facturas de los pagos de suscripción. Se timbran con el proveedor configurado.</p>
  </header>

  @if (error()) { <p class="alert-error" role="alert">{{ error() }}</p> }
  @if (message()) { <p class="alert-success" role="status">{{ message() }}</p> }

  @if (status(); as st) {
    <div class="card space-y-1 text-sm" aria-label="Configuración de facturación">
      <p><strong>Facturación:</strong> {{ st.flag_enabled ? 'encendida' : 'apagada (bandera billing.cfdi)' }}</p>
      <p><strong>Proveedor de timbrado:</strong>
        {{ st.provider === 'disabled' ? 'sin configurar (proveedor pendiente)' : st.provider === 'fake' ? 'simulado (folios de prueba)' : st.provider }}</p>
      <p><strong>Datos del emisor:</strong>
        @if (st.issuer_configured) { completos } @else { faltan {{ st.missing_config.length }} valor(es) de configuración }</p>
    </div>
  }

  <div class="card flex flex-wrap items-end gap-3">
    <label class="form-label" for="bai-status">Estado
      <select id="bai-status" class="form-control min-w-[14rem]" [ngModel]="filter()" (ngModelChange)="setFilter($event)">
        <option value="">Todos</option>
        @for (s of statuses; track s) { <option [value]="s">{{ label(s) }}</option> }
        <option value="review">Por revisar (reembolsos)</option>
      </select></label>
  </div>

  @if (page(); as p) {
    @if (p.items.length === 0) {
      <p class="card text-sm text-slate-600">No hay facturas.</p>
    } @else {
      <div class="card overflow-x-auto">
        <table class="w-full text-sm">
          <caption class="sr-only">Facturas</caption>
          <thead><tr class="text-left text-slate-600">
            <th scope="col" class="py-2 pr-3">Factura</th><th scope="col" class="pr-3">Empresa</th>
            <th scope="col" class="pr-3">Concepto</th><th scope="col" class="pr-3">Importe</th>
            <th scope="col" class="pr-3">Estado</th><th scope="col" class="pr-3">Folio fiscal</th><th scope="col"></th>
          </tr></thead>
          <tbody>
            @for (i of p.items; track i.id) {
              <tr class="border-t border-slate-100 align-top">
                <td class="py-2 pr-3">#{{ i.id }}<br /><span class="text-xs text-slate-500">{{ i.created_at | date: 'short' }}</span></td>
                <td class="pr-3">{{ i.tenant_id }}<br /><span class="text-xs text-slate-500">{{ i.recipient_rfc ?? '' }}</span></td>
                <td class="pr-3">{{ i.description }}</td>
                <td class="pr-3">{{ i.currency }} {{ i.amount }}</td>
                <td class="pr-3">{{ label(i.status) }}
                  @if (i.review_reason) { <br /><span class="text-xs font-semibold text-amber-700">Pago reembolsado: revisar</span> }
                  @if (i.last_error) { <br /><span class="text-xs text-red-700">{{ i.last_error }} ({{ i.attempts }} intento/s)</span> }</td>
                <td class="pr-3 font-mono text-xs">{{ i.uuid ?? '—' }} @if (i.test_mode) { <br /><span class="text-amber-700">Prueba</span> }</td>
                <td>@if (i.status === 'failed') {
                  <button type="button" class="btn-secondary" [disabled]="busy()" (click)="retry(i)">Reintentar</button> }</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      <div class="flex items-center gap-2 text-sm">
        <button type="button" class="btn-secondary" [disabled]="p.page <= 1" (click)="go(p.page - 1)">Anterior</button>
        <span>Página {{ p.page }} · {{ p.total }} factura(s)</span>
        <button type="button" class="btn-secondary" [disabled]="p.page * p.page_size >= p.total" (click)="go(p.page + 1)">Siguiente</button>
      </div>
    }
  }
</section>
`,
})
export class BillingAdminInvoicesComponent {
  private readonly api = inject(BillingService);
  readonly statuses = ['pending', 'needs_fiscal_data', 'stamping', 'stamped', 'failed', 'canceled'];
  readonly page = signal<Page<BillingInvoice> | null>(null);
  readonly status = signal<CfdiStatus | null>(null);
  readonly filter = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  constructor() {
    void this.go(1);
  }

  label(status: string): string {
    return INVOICE_STATUS_LABELS[status] ?? status;
  }

  setFilter(value: string): void {
    this.filter.set(value);
    void this.go(1);
  }

  async go(page: number): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.adminInvoices(page, this.filter()));
      this.status.set(r.status);
      this.page.set(r);
    } catch (err) {
      this.error.set(err instanceof HttpErrorResponse && err.status === 403
        ? 'Acceso restringido a la plataforma.' : 'No fue posible cargar las facturas.');
    }
  }

  async retry(invoice: BillingInvoice): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.retryInvoice(invoice.id));
      this.message.set(`La factura #${invoice.id} volvió a la cola.`);
      await this.go(this.page()?.page ?? 1);
    } catch {
      this.error.set('No fue posible reintentar la factura.');
    } finally {
      this.busy.set(false);
    }
  }
}
