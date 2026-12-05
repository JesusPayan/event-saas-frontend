import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AgendaBranch, AgendaBranchesService } from '../../../services/agenda-branches.service';
import {
  AgendaAppointmentsService, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PaymentMethod, PaymentsReport,
  PaymentsReportItem, PaymentsReportTotals, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { dateTimeLabel, money } from '../appointments/agenda-appointment-format';

/**
 * AGENDA-PAYMENTS-01: cobros por fecha de pago (corte de caja). Totales por moneda y forma de pago calculados por el
 * servidor; las fechas son de la zona de la sucursal (o de la empresa si no se filtra).
 */
@Component({
  selector: 'app-agenda-payments-report',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-5xl space-y-6">
  <header>
    <h1 class="page-title">Cobros</h1>
    <p class="page-subtitle">Corte de caja: lo cobrado en citas por fecha de pago, forma de pago y reembolsos.</p>
  </header>

  <form class="card grid gap-3 sm:grid-cols-5" (ngSubmit)="load()">
    <div>
      <label class="form-label" for="pr-from">Desde</label>
      <input id="pr-from" name="from" type="date" class="form-control" [(ngModel)]="from" />
    </div>
    <div>
      <label class="form-label" for="pr-to">Hasta</label>
      <input id="pr-to" name="to" type="date" class="form-control" [(ngModel)]="to" />
    </div>
    <div>
      <label class="form-label" for="pr-branch">Sucursal</label>
      <select id="pr-branch" name="branch" class="form-control" [(ngModel)]="branchId">
        <option [ngValue]="null">Todas</option>
        @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
      </select>
    </div>
    <div>
      <label class="form-label" for="pr-method">Forma de pago</label>
      <select id="pr-method" name="method" class="form-control" [(ngModel)]="method">
        <option [ngValue]="null">Todas</option>
        @for (m of methods; track m) { <option [ngValue]="m">{{ methodLabel(m) }}</option> }
      </select>
    </div>
    <div class="flex items-end"><button type="submit" class="btn-primary w-full" [disabled]="loading()">Consultar</button></div>
  </form>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }

  @if (report(); as r) {
    @for (cur of currencies(r); track cur) {
      <div class="card space-y-3">
        <h2 class="text-base font-semibold text-slate-900">Totales en {{ cur }}</h2>
        <dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt class="form-label">Recibido</dt><dd>{{ fmt(t(r, cur).received, cur) }}</dd></div>
          <div><dt class="form-label">Reembolsado</dt><dd>{{ fmt(t(r, cur).refunded, cur) }}</dd></div>
          <div><dt class="form-label">Neto</dt><dd class="text-lg font-bold">{{ fmt(t(r, cur).net, cur) }}</dd></div>
          <div><dt class="form-label">Por revisar</dt><dd>{{ fmt(t(r, cur).pending_review, cur) }}</dd></div>
        </dl>
        <ul class="flex flex-wrap gap-2 text-sm">
          @for (m of methodKeys(t(r, cur)); track m) {
            <li class="rounded-full bg-slate-100 px-3 py-1">{{ methodLabel(m) }}: <strong>{{ fmt(t(r, cur).by_method[m], cur) }}</strong></li>
          }
        </ul>
      </div>
    } @empty {
      <div class="card text-sm text-slate-500">Sin cobros en el periodo.</div>
    }

    @if (r.items.length) {
      <div class="card overflow-x-auto p-0">
        <table class="min-w-full text-sm">
          <caption class="sr-only">Cobros del {{ r.from }} al {{ r.to }} ({{ r.timezone }})</caption>
          <thead class="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th class="px-3 py-2">Fecha de pago</th><th class="px-3 py-2">Cliente y servicio</th><th class="px-3 py-2">Forma</th>
              <th class="px-3 py-2 text-right">Importe</th><th class="px-3 py-2">Estado</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            @for (i of r.items; track i.id) {
              <tr>
                <td class="whitespace-nowrap px-3 py-2">{{ when(i.paid_at, r.timezone) }}</td>
                <td class="px-3 py-2"><a [routerLink]="['/agenda/appointments', i.appointment_id]" class="font-semibold text-blue-700 underline">{{ i.client_name || 'Sin cliente' }}</a>
                  <span class="block text-xs text-slate-500">{{ i.service_name }}</span></td>
                <td class="px-3 py-2">{{ methodLabel(i.method) }}</td>
                <td class="whitespace-nowrap px-3 py-2 text-right">{{ fmt(i.amount, i.currency) }}
                  @if (i.refunded_amount !== '0.00') { <span class="block text-xs text-slate-500">− {{ fmt(i.refunded_amount, i.currency) }}</span> }</td>
                <td class="px-3 py-2">{{ statusLabel(i) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  } @else if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  }
</section>
`,
})
export class AgendaPaymentsReportComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly branchesApi = inject(AgendaBranchesService);

  readonly report = signal<PaymentsReport | null>(null);
  readonly branches = signal<AgendaBranch[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly methods: PaymentMethod[] = ['cash', 'card', 'transfer', 'other', 'mercadopago'];

  from = '';
  to = '';
  branchId: number | null = null;
  method: PaymentMethod | null = null;

  ngOnInit(): void {
    const today = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    this.from = today;
    this.to = today;
    this.branchesApi.listBranches().subscribe({ next: b => this.branches.set(b), error: () => undefined });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.paymentsReport(this.from, this.to || this.from, this.branchId, this.method)
      .pipe(finalize(() => this.loading.set(false))).subscribe({
        next: r => this.report.set(r),
        error: e => this.error.set(appointmentErrorMessage(e)),
      });
  }

  currencies(r: PaymentsReport): string[] { return Object.keys(r.totals); }
  t(r: PaymentsReport, cur: string): PaymentsReportTotals { return r.totals[cur]; }
  methodKeys(t: PaymentsReportTotals): string[] { return Object.keys(t.by_method); }
  fmt(value: string, currency: string): string { return money(value, currency); }
  when(iso: string, tz: string): string { return dateTimeLabel(iso, tz); }
  methodLabel(m: string): string { return PAYMENT_METHOD_LABELS[m as PaymentMethod] ?? m; }
  statusLabel(i: PaymentsReportItem): string {
    if (i.status === 'confirmed' && i.refunded_amount !== '0.00') return 'Reembolso parcial';
    return PAYMENT_STATUS_LABELS[i.status] ?? i.status;
  }
}
