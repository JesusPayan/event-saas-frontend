import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import {
  AgendaAppointmentsService, AppointmentPayment, AppointmentPayments, ManualPaymentMethod, PAYMENT_KIND_LABELS,
  PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, PaymentKind, PaymentLink, appointmentErrorMessage,
} from '../../../services/agenda-appointments.service';
import { dateTimeLabel, money } from './agenda-appointment-format';

const MANUAL_METHODS: ManualPaymentMethod[] = ['cash', 'card', 'transfer', 'other'];

/**
 * AGENDA-PAYMENTS-01: cobros de una cita (resumen, cobros manuales, reembolsos, anticipos en línea y conciliación).
 * El servidor valida montos, saldo y permisos; aquí solo se muestran las acciones que el usuario puede usar.
 */
@Component({
  selector: 'app-agenda-appointment-payments',
  host: { class: 'block' },
  standalone: true,
  imports: [FormsModule],
  template: `
<div class="card space-y-4" aria-labelledby="ap-pay-title">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 id="ap-pay-title" class="text-base font-semibold text-slate-900">Cobros</h2>
    @if (canRecord() && data() && !form) {
      <button type="button" class="btn-secondary" (click)="openForm()">Registrar cobro</button>
    }
  </div>
  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (data(); as d) {
    <dl class="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      <div><dt class="form-label">Precio</dt><dd>{{ fmt(d.summary.price, d) }}</dd></div>
      <div><dt class="form-label">Anticipo</dt>
        <dd>@if (d.summary.deposit_required !== '0.00') { {{ fmt(d.summary.deposit_required, d) }}
          <span class="ml-1 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="d.summary.deposit_paid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'">{{ d.summary.deposit_paid ? 'Cubierto' : 'Pendiente' }}</span>
        } @else { No requiere }</dd></div>
      <div><dt class="form-label">Cobrado</dt><dd class="font-semibold">{{ fmt(d.summary.paid, d) }}</dd></div>
      <div><dt class="form-label">Saldo</dt><dd class="font-semibold">{{ fmt(d.summary.balance, d) }}</dd></div>
    </dl>
    @if (d.summary.pending_review !== '0.00') {
      <p role="note" class="rounded-md bg-amber-50 p-2 text-sm text-amber-800">Hay {{ fmt(d.summary.pending_review, d) }} en pagos en línea por revisar (no cuentan en lo cobrado).</p>
    }

    @if (form; as f) {
      <form class="space-y-3 rounded-lg border border-slate-200 p-3" (ngSubmit)="record()">
        <div class="grid gap-3 sm:grid-cols-3">
          <div>
            <label class="form-label" for="ap-amount">Importe</label>
            <input id="ap-amount" name="amount" class="form-control" inputmode="decimal" required [(ngModel)]="f.amount" />
          </div>
          <div>
            <label class="form-label" for="ap-method">Forma de pago</label>
            <select id="ap-method" name="method" class="form-control" [(ngModel)]="f.method">
              @for (m of methods; track m) { <option [ngValue]="m">{{ methodLabel(m) }}</option> }
            </select>
          </div>
          <div>
            <label class="form-label" for="ap-kind">Concepto</label>
            <select id="ap-kind" name="kind" class="form-control" [(ngModel)]="f.kind">
              <option [ngValue]="'deposit'">Anticipo</option>
              <option [ngValue]="'payment'">Pago</option>
            </select>
          </div>
        </div>
        <div>
          <label class="form-label" for="ap-ref">Referencia (opcional)</label>
          <input id="ap-ref" name="reference" class="form-control" maxlength="80" placeholder="Folio de terminal o de transferencia" [(ngModel)]="f.reference" />
        </div>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn-secondary" (click)="form = null">Cerrar</button>
          <button type="submit" class="btn-primary" [disabled]="busy()">Registrar</button>
        </div>
      </form>
    }

    @if (d.payments.length) {
      <ul class="divide-y divide-slate-100 text-sm">
        @for (p of d.payments; track p.id) {
          <li class="space-y-1 py-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p><strong>{{ fmt(p.amount, d) }}</strong> · {{ kindLabel(p.kind) }} · {{ methodLabel(p.method) }}
                <span class="ml-1 rounded-full px-2 py-0.5 text-xs font-semibold" [class]="statusBadge(p)">{{ statusLabel(p) }}</span></p>
              <div class="flex flex-wrap gap-2">
                @if (canRefund() && p.status === 'confirmed') { <button type="button" class="btn-secondary" (click)="openAction(p, 'refund')">Reembolsar</button> }
                @if (canRecord() && p.status === 'confirmed' && p.method !== 'mercadopago' && p.refunded_amount === '0.00') {
                  <button type="button" class="btn-secondary" (click)="openAction(p, 'cancel')">Anular</button>
                }
              </div>
            </div>
            <p class="text-xs text-slate-500">{{ when(p.paid_at) }}@if (p.reference) { · Ref. {{ p.reference }} }@if (p.created_by === null) { · en línea }</p>
            @if (p.review_reason) { <p class="text-xs text-amber-700">Revisar: {{ p.review_reason }}</p> }
            @if (p.cancel_reason) { <p class="text-xs text-slate-500">Anulado: «{{ p.cancel_reason }}»</p> }
            @for (r of p.refunds; track r.id) {
              <p class="text-xs text-slate-600">↩ Reembolso de {{ fmt(r.amount, d) }} · {{ refundSource(r.source) }} · {{ when(r.created_at) }}@if (r.reason) { · «{{ r.reason }}» }</p>
            }
            @if (action()?.payment?.id === p.id) {
              <div class="space-y-2 rounded-md bg-slate-50 p-3">
                @if (action()?.kind === 'refund') {
                  <label class="form-label" for="ap-refund-amount">Importe a reembolsar (vacío = todo lo que queda: {{ fmt(remaining(p), d) }})</label>
                  <input id="ap-refund-amount" name="refund_amount" class="form-control max-w-xs" inputmode="decimal" [(ngModel)]="actionAmount" />
                  @if (p.method === 'mercadopago') { <p class="text-xs text-slate-600">Se devuelve con Mercado Pago a la tarjeta o cuenta del cliente.</p> }
                  @else { <p class="text-xs text-slate-600">Registra que ya devolviste el dinero ({{ methodLabel(p.method) }}).</p> }
                }
                <label class="form-label" for="ap-action-reason">Motivo</label>
                <input id="ap-action-reason" name="action_reason" class="form-control" maxlength="300" [(ngModel)]="actionReason" />
                <div class="flex flex-wrap justify-end gap-2">
                  <button type="button" class="btn-secondary" (click)="action.set(null)">Cerrar</button>
                  <button type="button" class="btn-primary" [disabled]="busy() || actionReason.trim().length < 3" (click)="confirmAction()">
                    {{ action()?.kind === 'refund' ? 'Reembolsar' : 'Anular registro' }}</button>
                </div>
              </div>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="text-sm text-slate-500">Sin cobros registrados.</p>
    }

    @if (d.links.length) {
      <div class="space-y-1 text-sm">
        <h3 class="font-semibold text-slate-800">Anticipo en línea</h3>
        @for (l of d.links; track l.id) {
          <p class="flex flex-wrap items-center gap-2">{{ fmt(l.amount, d) }} · {{ linkLabel(l) }}
            <span class="text-xs text-slate-500">({{ linkNote(l) }})</span>
            @if (canRecord() && l.status !== 'cancelled') {
              <button type="button" class="text-xs font-semibold text-blue-700 underline" [disabled]="busy()" (click)="sync(l)">Revisar en Mercado Pago</button>
            }
          </p>
        }
      </div>
    }
  } @else if (!error()) {
    <p class="text-sm text-slate-500" aria-busy="true">Cargando cobros…</p>
  }
</div>
`,
})
export class AgendaAppointmentPaymentsComponent implements OnInit {
  private readonly api = inject(AgendaAppointmentsService);
  private readonly auth = inject(AuthService);

  readonly appointmentId = input.required<number>();
  readonly timezone = input<string>('America/Mexico_City');
  readonly changed = output<void>();

  readonly data = signal<AppointmentPayments | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly busy = signal(false);
  readonly action = signal<{ payment: AppointmentPayment; kind: 'refund' | 'cancel' } | null>(null);
  readonly canRecord = computed(() => this.writable('agenda.payments.manage'));
  readonly canRefund = computed(() => this.writable('agenda.payments.refund'));
  readonly methods = MANUAL_METHODS;

  form: { amount: string; method: ManualPaymentMethod; kind: PaymentKind; reference: string } | null = null;
  actionAmount = '';
  actionReason = '';

  ngOnInit(): void { this.load(); }

  private writable(perm: string): boolean { return this.auth.hasPermission(perm) && !this.auth.delegatedAccess(); }

  load(): void {
    this.api.payments(this.appointmentId()).subscribe({
      next: d => this.data.set(d),
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  openForm(): void {
    const s = this.data()?.summary;
    const depositDue = !!s && s.deposit_required !== '0.00' && !s.deposit_paid;
    const suggested = depositDue ? Math.max(Number(s!.deposit_required) - Number(s!.paid), 0) : Number(s?.balance ?? 0);
    this.form = { amount: suggested > 0 ? suggested.toFixed(2) : '', method: 'cash', kind: depositDue ? 'deposit' : 'payment',
      reference: '' };
    this.message.set(null);
  }

  record(): void {
    const f = this.form;
    if (!f) return;
    this.run(this.api.recordPayment(this.appointmentId(), {
      amount: f.amount.trim(), method: f.method, kind: f.kind, ...(f.reference.trim() ? { reference: f.reference.trim() } : {}),
    }), 'Cobro registrado.', () => { this.form = null; });
  }

  openAction(p: AppointmentPayment, kind: 'refund' | 'cancel'): void {
    this.action.set({ payment: p, kind });
    this.actionAmount = '';
    this.actionReason = '';
  }

  confirmAction(): void {
    const a = this.action();
    if (!a) return;
    const reason = this.actionReason.trim();
    const request = a.kind === 'refund'
      ? this.api.refundPayment(this.appointmentId(), a.payment.id, reason, this.actionAmount.trim() || undefined)
      : this.api.cancelPayment(this.appointmentId(), a.payment.id, reason);
    this.run(request, a.kind === 'refund' ? 'Reembolso registrado.' : 'Registro anulado.', () => this.action.set(null));
  }

  sync(l: PaymentLink): void {
    this.run(this.api.syncPaymentLink(l.id), 'Revisado en Mercado Pago.');
  }

  private run(request: Observable<unknown>, ok: string, after?: () => void): void {
    this.busy.set(true);
    this.error.set(null);
    this.message.set(null);
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { after?.(); this.message.set(ok); this.load(); this.changed.emit(); },
      error: e => this.error.set(appointmentErrorMessage(e)),
    });
  }

  remaining(p: AppointmentPayment): string { return (Number(p.amount) - Number(p.refunded_amount)).toFixed(2); }
  fmt(value: string, d: AppointmentPayments): string { return money(value, d.summary.currency); }
  when(iso: string): string { return dateTimeLabel(iso, this.timezone()); }
  linkNote(l: PaymentLink): string { return `vence ${this.when(l.expires_at)}${l.live_mode ? '' : ' · prueba'}`; }
  methodLabel(m: AppointmentPayment['method']): string { return PAYMENT_METHOD_LABELS[m] ?? m; }
  kindLabel(k: PaymentKind): string { return PAYMENT_KIND_LABELS[k] ?? k; }
  statusLabel(p: AppointmentPayment): string {
    if (p.status === 'confirmed' && p.refunded_amount !== '0.00') return `Reembolso parcial (neto ${money(p.net_amount, p.currency)})`;
    return PAYMENT_STATUS_LABELS[p.status] ?? p.status;
  }
  statusBadge(p: AppointmentPayment): string {
    if (p.status === 'confirmed') return p.review_reason ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
    if (p.status === 'pending') return 'bg-amber-100 text-amber-800';
    return 'bg-slate-100 text-slate-700';
  }
  refundSource(source: string): string {
    return source === 'manual' ? 'por fuera' : source === 'mercadopago' ? 'con Mercado Pago' : 'informado por Mercado Pago';
  }
  linkLabel(l: PaymentLink): string {
    return { open: 'Esperando pago', paid: 'Pagado', cancelled: 'Cancelado', expired: 'Vencido' }[l.status] ?? l.status;
  }
}
