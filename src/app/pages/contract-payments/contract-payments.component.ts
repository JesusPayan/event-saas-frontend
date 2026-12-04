import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ContractsService, GeneratedContract } from '../../services/contracts.service';
import {
  ContractPaymentsService, ContractPayment, ContractPaymentBalance, CreatePaymentRequest,
  InstallmentInput, OnlinePaymentsStatus, PaymentAudit, PaymentInstallment, PaymentLink, PaymentSchedule, PaymentType
} from '../../services/contract-payments.service';

// PAY-02: mensajes de validación del calendario.
const SCHEDULE_ERRORS: Record<string, string> = {
  schedule_exceeds_total: 'La suma de los plazos excede el total del contrato.',
  due_dates_out_of_order: 'Ordena los plazos por fecha de vencimiento.',
  invalid_due_date: 'Revisa las fechas de vencimiento.',
  invalid_amount: 'Cada plazo debe tener un importe positivo con máximo dos decimales.',
  too_many_installments: 'El calendario admite como máximo 24 plazos.',
  contract_not_editable: 'Solo se puede modificar el calendario de contratos en borrador o activos.'
};

interface DraftInstallment { label: string; due_date: string; amount: string; notes: string; }

// PAY-01: mensajes de los códigos de error de cobro en línea.
const ONLINE_ERRORS: Record<string, string> = {
  feature_disabled: 'El cobro en línea aún no está disponible.',
  payments_not_configured: 'El cobro en línea no está configurado en la plataforma.',
  not_connected: 'Conecta la cuenta de Mercado Pago de la empresa en Configuración › Cobros en línea.',
  payment_connection_invalid: 'La conexión con Mercado Pago dejó de ser válida. Vuelve a conectarla.',
  payment_exceeds_balance: 'El importe excede el saldo pendiente del contrato.',
  contract_not_active: 'Solo se pueden cobrar contratos activos.',
  invalid_amount: 'Introduce un importe positivo con máximo dos decimales.',
  invalid_expiration: 'La vigencia debe ser de 1 a 30 días.',
  payment_link_not_open: 'El enlace ya no está abierto.',
  payment_provider_rejected: 'Mercado Pago rechazó la solicitud. Revisa la cuenta conectada.',
  payment_provider_unavailable: 'Mercado Pago no respondió. Inténtalo de nuevo en unos minutos.'
};

type PaymentAction = 'confirm' | 'cancel';

@Component({
  selector: 'app-contract-payments',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './contract-payments.component.html'
})
export class ContractPaymentsComponent implements OnInit {
  private readonly contractsApi = inject(ContractsService);
  private readonly paymentsApi = inject(ContractPaymentsService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);

  readonly contractId = Number(this.route.snapshot.paramMap.get('id'));
  readonly contract = signal<GeneratedContract | null>(null);
  readonly balance = signal<ContractPaymentBalance | null>(null);
  readonly payments = signal<ContractPayment[]>([]);
  readonly audits = signal<PaymentAudit[]>([]);
  readonly selectedPayment = signal<ContractPayment | null>(null);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly refreshingFinancial = signal(false);
  readonly auditLoading = signal(false);
  readonly downloadingReceiptId = signal<number | null>(null);
  readonly error = signal('');
  readonly message = signal('');
  readonly showForm = signal(false);
  readonly search = signal('');
  readonly statusFilter = signal('all');
  readonly actionPayment = signal<ContractPayment | null>(null);
  readonly actionType = signal<PaymentAction | null>(null);
  readonly actionNotes = signal('');

  amount = '';
  paymentType: PaymentType = 'advance';
  paymentMethod: CreatePaymentRequest['payment_method'] = 'bank_transfer';

  // PAY-01: enlaces de pago con Mercado Pago
  readonly online = signal<OnlinePaymentsStatus | null>(null);
  readonly paymentLinks = signal<PaymentLink[]>([]);
  readonly showLinkForm = signal(false);
  readonly linkBusy = signal(false);
  readonly copiedLinkId = signal<number | null>(null);
  linkAmount = '';
  linkType: PaymentType = 'advance';
  linkDays = 7;
  readonly onlineConnected = computed(() => {
    const status = this.online();
    return !!status?.enabled && status.configured && status.connection?.status === 'active';
  });
  readonly canCreateLink = computed(() =>
    this.canUpdatePayments() && this.onlineConnected() && this.contract()?.status === 'active' &&
    Number(this.balance()?.balance ?? 0) > 0 && !this.linkBusy() && !this.locked());
  reference = '';
  notes = '';

  readonly canReadPayments = computed(() => this.auth.permissions().includes('contracts.read'));
  readonly canUpdatePayments = computed(() => this.auth.permissions().includes('contracts.update'));
  readonly locked = computed(() => this.loading() || this.busy() || this.refreshingFinancial());
  readonly canRegister = computed(() =>
    this.canUpdatePayments() && 
    this.contract()?.status === 'active' && !
    this.locked() &&
    Number(this.balance()?.balance ?? 0) > 0 &&
  !this.busy() &&
  !this.loading() &&
  !this.refreshingFinancial()
  );
  readonly filteredPayments = computed(() => {
    const query = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    return this.payments().filter(payment => {
      const searchable = [payment.id, payment.reference ?? '', payment.payment_type,
        payment.payment_method, payment.amount].join(' ').toLowerCase();
      return (status === 'all' || payment.status === status) &&
        (!query || searchable.includes(query));
    });
  });
  readonly progress = computed(() => {
    const data = this.balance();
    if (!data) return 0;
    const total = Number(data.total);
    const paid = Number(data.paid);
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(paid)) return 0;
    return Math.min(100, Math.max(0, Math.round(paid / total * 100)));
  });

  downloadReceipt(payment: ContractPayment): void {
    if (!this.canReadPayments() || payment.status !== 'confirmed' ||
        this.downloadingReceiptId() !== null) return;
    this.downloadingReceiptId.set(payment.id);
    this.error.set('');
    this.paymentsApi.receipt(this.contractId, payment.id).pipe(
      finalize(() => this.downloadingReceiptId.set(null))
    ).subscribe({
      next: blob => {
        if (blob.type && blob.type !== 'application/pdf') {
          this.error.set('La respuesta no es un comprobante PDF válido.');
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `REC-${String(payment.id).padStart(10, '0')}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: err => this.error.set(this.errorMessage(err))
    });
  }

  // PAY-02: calendario de pagos
  readonly schedule = signal<PaymentSchedule | null>(null);
  readonly editingSchedule = signal(false);
  readonly scheduleBusy = signal(false);
  draft: DraftInstallment[] = [];

  ngOnInit(): void { this.refresh(); this.loadLinks(); this.loadSchedule(); }

  // ----- PAY-02 -----
  loadSchedule(): void {
    if (!Number.isSafeInteger(this.contractId) || this.contractId <= 0) return;
    this.paymentsApi.schedule(this.contractId).subscribe({
      next: schedule => this.schedule.set(schedule),
      error: () => this.schedule.set(null)
    });
  }

  startScheduleEdit(): void {
    const current = this.schedule();
    if (!current?.editable || !this.canUpdatePayments()) return;
    this.draft = current.items.map(item => ({
      label: item.label, due_date: item.due_date, amount: item.amount, notes: item.notes ?? ''
    }));
    if (!this.draft.length) this.addInstallment();
    this.editingSchedule.set(true);
  }

  addInstallment(): void {
    if (this.draft.length >= 24) return;
    const last = this.draft[this.draft.length - 1]?.due_date;
    this.draft = [...this.draft, {
      label: this.draft.length === 0 ? 'Anticipo' : `Pago ${this.draft.length + 1}`,
      due_date: last ? this.addMonth(last) : (this.schedule()?.today ?? ''),
      amount: '', notes: ''
    }];
  }

  removeInstallment(index: number): void {
    this.draft = this.draft.filter((_, i) => i !== index);
  }

  /** Reparte el total del contrato en partes iguales; el último plazo absorbe los centavos. */
  splitEvenly(): void {
    const total = Math.round(Number(this.schedule()?.summary.contract_total ?? 0) * 100);
    const count = this.draft.length;
    if (!count || total <= 0) return;
    const part = Math.floor(total / count);
    this.draft = this.draft.map((row, i) => ({
      ...row, amount: ((i === count - 1 ? total - part * (count - 1) : part) / 100).toFixed(2)
    }));
  }

  draftTotal(): number {
    return this.draft.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  }

  saveSchedule(): void {
    if (this.scheduleBusy() || !this.canUpdatePayments()) return;
    const installments: InstallmentInput[] = this.draft.map(row => ({
      label: row.label.trim(), due_date: row.due_date, amount: row.amount.trim(),
      ...(row.notes.trim() ? { notes: row.notes.trim() } : {})
    }));
    this.scheduleBusy.set(true);
    this.error.set('');
    this.message.set('');
    this.paymentsApi.saveSchedule(this.contractId, installments)
      .pipe(finalize(() => this.scheduleBusy.set(false))).subscribe({
        next: schedule => {
          this.schedule.set(schedule);
          this.editingSchedule.set(false);
          this.message.set('Calendario de pagos guardado.');
        },
        error: (err: HttpErrorResponse) => {
          const code = typeof err.error?.error === 'string' ? err.error.error : '';
          this.error.set(SCHEDULE_ERRORS[code] ?? this.errorMessage(err));
        }
      });
  }

  /** Prepara un enlace de pago de Mercado Pago por lo pendiente del plazo (PAY-01). */
  chargeInstallment(item: PaymentInstallment): void {
    if (!this.canCreateLink() || Number(item.pending_amount) <= 0) return;
    this.linkAmount = item.pending_amount;
    this.linkType = item.sequence === 1 ? 'advance' : 'installment';
    this.showLinkForm.set(true);
  }

  installmentStatusLabel(status: string): string {
    return ({ paid: 'Pagado', overdue: 'Vencido', due_soon: 'Por vencer', upcoming: 'Próximo' } as Record<string, string>)[status] ?? status;
  }

  installmentStatusClass(status: string): string {
    return ({
      paid: 'bg-emerald-100 text-emerald-800', overdue: 'bg-red-100 text-red-800',
      due_soon: 'bg-amber-100 text-amber-800', upcoming: 'bg-slate-100 text-slate-700'
    } as Record<string, string>)[status] ?? 'bg-slate-100 text-slate-700';
  }

  private addMonth(isoDate: string): string {
    const [y, m, d] = isoDate.split('-').map(Number);
    const target = new Date(Date.UTC(y, m, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d, lastDay));
    return target.toISOString().slice(0, 10);
  }

  // ----- PAY-01 -----
  loadLinks(): void {
    if (!Number.isSafeInteger(this.contractId) || this.contractId <= 0) return;
    this.paymentsApi.links(this.contractId).subscribe({
      next: response => {
        this.online.set(response.online_payments);
        this.paymentLinks.set(response.items);
      },
      // Sin acceso o módulo inactivo: la sección simplemente no se muestra.
      error: () => { this.online.set(null); this.paymentLinks.set([]); }
    });
  }

  createLink(): void {
    if (!this.canCreateLink()) return;
    const amount = this.linkAmount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      this.error.set(ONLINE_ERRORS['invalid_amount']);
      return;
    }
    this.linkBusy.set(true);
    this.error.set('');
    this.message.set('');
    this.paymentsApi.createLink(this.contractId, {
      amount, payment_type: this.linkType, expires_in_days: Number(this.linkDays)
    }).pipe(finalize(() => this.linkBusy.set(false))).subscribe({
      next: link => {
        this.message.set('Enlace de pago creado. Cópialo y envíalo a tu cliente.');
        this.linkAmount = '';
        this.showLinkForm.set(false);
        this.paymentLinks.update(items => [link, ...items]);
      },
      error: err => this.error.set(this.onlineError(err))
    });
  }

  copyLink(link: PaymentLink): void {
    if (!link.checkout_url) return;
    navigator.clipboard?.writeText(link.checkout_url).then(() => {
      this.copiedLinkId.set(link.id);
      setTimeout(() => this.copiedLinkId.set(null), 2000);
    }).catch(() => this.error.set('No se pudo copiar; selecciona y copia el enlace manualmente.'));
  }

  cancelLink(link: PaymentLink): void {
    if (!this.canUpdatePayments() || link.status !== 'open' || this.linkBusy()) return;
    if (!confirm('¿Cancelar este enlace de pago? Tu cliente ya no podrá usarlo.')) return;
    this.linkBusy.set(true);
    this.paymentsApi.cancelLink(this.contractId, link.id).pipe(finalize(() => this.linkBusy.set(false))).subscribe({
      next: updated => this.replaceLink(updated),
      error: err => this.error.set(this.onlineError(err))
    });
  }

  syncLink(link: PaymentLink): void {
    if (!this.canUpdatePayments() || this.linkBusy()) return;
    this.linkBusy.set(true);
    this.error.set('');
    this.paymentsApi.syncLink(this.contractId, link.id).pipe(finalize(() => this.linkBusy.set(false))).subscribe({
      next: updated => {
        this.replaceLink(updated);
        this.message.set(updated.status === 'paid' ? 'Pago encontrado y registrado.' : 'Sin pagos aprobados todavía.');
        this.reloadFinancialData();
      },
      error: err => this.error.set(this.onlineError(err))
    });
  }

  linkStatusLabel(status: string): string {
    return ({ open: 'Abierto', paid: 'Pagado', cancelled: 'Cancelado', expired: 'Vencido' } as Record<string, string>)[status] ?? status;
  }

  linkStatusClass(status: string): string {
    return ({ open: 'bg-blue-100 text-blue-800', paid: 'bg-emerald-100 text-emerald-800' } as Record<string, string>)[status]
      ?? 'bg-slate-100 text-slate-600';
  }

  private replaceLink(updated: PaymentLink): void {
    this.paymentLinks.update(items => items.map(item => item.id === updated.id ? updated : item));
  }

  private onlineError(err: HttpErrorResponse): string {
    const code = typeof err.error?.error === 'string' ? err.error.error : '';
    return ONLINE_ERRORS[code] ?? this.errorMessage(err);
  }

  refresh(): void {
    if (!Number.isSafeInteger(this.contractId) || this.contractId <= 0) {
      this.error.set('Identificador de contrato inválido.');
      return;
    }
    if (this.locked()) return;
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      contract: this.contractsApi.getById(this.contractId),
      balance: this.paymentsApi.balance(this.contractId),
      payments: this.paymentsApi.list(this.contractId)
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: result => {
        this.contract.set(result.contract);
        this.balance.set(result.balance);
        this.payments.set(result.payments.items);
      },
      error: err => {
        this.contract.set(null);
        this.balance.set(null);
        this.payments.set([]);
        this.error.set(this.errorMessage(err));
      }
    });
  }

  register(): void {
    if (!this.canRegister()) return;
    const amount = this.amount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 ||
        !Number.isFinite(Number(amount)) || Number(amount) > 999999999999.99) {
      this.error.set('Introduce un importe positivo con máximo dos decimales.');
      return;
    }
    const reference = this.reference.trim();
    if (reference.length > 120 || this.notes.length > 2000) {
      this.error.set('Revisa la longitud de referencia y notas.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.paymentsApi.create(this.contractId, {
      amount,
      payment_type: this.paymentType,
      payment_method: this.paymentMethod,
      ...(reference ? { reference } : {}),
      ...(this.notes ? { notes: this.notes } : {})
    }).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.message.set('Pago registrado como pendiente de confirmación.');
        this.resetForm();
        this.showForm.set(false);
        this.reloadFinancialData();
      },
      error: err => this.error.set(this.errorMessage(err))
    });
  }

  openAction(payment: ContractPayment, action: PaymentAction): void {
    if (!this.canUpdatePayments() || this.locked() || payment.status !== 'pending') return;
    if (action === 'confirm' && this.contract()?.status !== 'active') return;
    this.actionPayment.set(payment);
    this.actionType.set(action);
    this.actionNotes.set('');
    this.error.set('');
  }

  closeAction(): void {
    if (this.busy()) return;
    this.actionPayment.set(null);
    this.actionType.set(null);
    this.actionNotes.set('');
  }

  submitAction(): void {
    const payment = this.actionPayment();
    const action = this.actionType();
    if (!payment || !action || !this.canUpdatePayments() || this.locked() ||
        payment.status !== 'pending') return;
    if (action === 'confirm' && this.contract()?.status !== 'active') return;
    const reason = this.actionNotes().trim();
    if (action === 'cancel' && reason.length > 2000) {
      this.error.set('El motivo no puede superar 2000 caracteres.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    const request$ = action === 'confirm'
      ? this.paymentsApi.confirm(this.contractId, payment.id)
      : this.paymentsApi.cancel(this.contractId, payment.id, reason || undefined);
    request$.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.actionPayment.set(null);
        this.actionType.set(null);
        this.actionNotes.set('');
        this.message.set(action === 'confirm'
          ? 'Pago confirmado correctamente.' : 'Pago pendiente cancelado.');
        this.reloadFinancialData();
      },
      error: err => {
        this.error.set(this.errorMessage(err));
        this.reloadFinancialData();
      }
    });
  }

  showAudit(payment: ContractPayment): void {
    if (!this.canReadPayments()) return;
    this.selectedPayment.set(payment);
    this.audits.set([]);
    this.auditLoading.set(true);
    this.error.set('');
    this.paymentsApi.audit(this.contractId, payment.id)
      .pipe(finalize(() => this.auditLoading.set(false)))
      .subscribe({
        next: response => {
          if (this.selectedPayment()?.id === payment.id) this.audits.set(response.items);
        },
        error: err => {
          if (this.selectedPayment()?.id === payment.id) this.error.set(this.errorMessage(err));
        }
      });
  }

  closeAudit(): void {
    if (this.auditLoading()) return;
    this.selectedPayment.set(null);
    this.audits.set([]);
  }

  resetForm(): void {
    this.amount = '';
    this.paymentType = 'advance';
    this.paymentMethod = 'bank_transfer';
    this.reference = '';
    this.notes = '';
  }

  typeLabel(type: string): string { return type === 'advance' ? 'Anticipo' : 'Abono'; }
  methodLabel(method: string): string {
    return ({ cash: 'Efectivo', bank_transfer: 'Transferencia', card: 'Tarjeta', other: 'Otro', mercadopago: 'Mercado Pago (en línea)' } as Record<string, string>)[method] ?? method;
  }
  statusLabel(status: string): string {
    return ({ pending: 'Pendiente', confirmed: 'Confirmado', cancelled: 'Cancelado', refunded: 'Reembolsado' } as Record<string, string>)[status] ?? status;
  }
  statusClass(status: string): string {
    return ({ pending: 'bg-amber-100 text-amber-800', confirmed: 'bg-emerald-100 text-emerald-800', cancelled: 'bg-slate-100 text-slate-600', refunded: 'bg-rose-100 text-rose-800' } as Record<string, string>)[status] ?? 'bg-slate-100 text-slate-600';
  }

  private reloadFinancialData(): void {
    if (this.refreshingFinancial()) return;
    this.refreshingFinancial.set(true);
    forkJoin({
      balance: this.paymentsApi.balance(this.contractId),
      payments: this.paymentsApi.list(this.contractId)
    }).pipe(finalize(() => this.refreshingFinancial.set(false))).subscribe({
      next: result => {
        this.balance.set(result.balance);
        this.payments.set(result.payments.items);
        this.loadLinks();
        this.loadSchedule();
      },
      error: err => this.error.set(this.errorMessage(err))
    });
  }

  private errorMessage(err: HttpErrorResponse): string {
    const serverMessage = typeof err.error?.message === 'string' ? err.error.message : null;
    if (err.status === 401) return 'Tu sesión ha expirado.';
    if (err.status === 403) return 'No tienes permisos para esta operación.';
    if (err.status === 404) return serverMessage ?? 'Contrato o pago no encontrado.';
    if (err.status === 409) return serverMessage ?? 'Conflicto financiero. Actualiza los datos e inténtalo nuevamente.';
    if (err.status === 400) return serverMessage ?? 'Los datos enviados no son válidos.';
    return serverMessage ?? 'Ocurrió un error de comunicación.';
  }
}
