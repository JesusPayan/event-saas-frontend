import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export type PaymentType = 'advance' | 'installment';
export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'card'
  | 'other'
  | 'mercadopago';  // PAY-01: solo lo registra el servidor al recibir un pago en línea

export type PaymentStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'refunded';  // PAY-01: reembolso o contracargo informado por Mercado Pago

export interface ContractPayment {
  id: number;
  tenant_id: number;
  contract_id: number;
  payment_type: PaymentType;
  amount: string;
  currency: string;
  payment_method: PaymentMethod;
  reference: string | null;
  status: PaymentStatus;
  notes: string | null;
  paid_at: string | null;
  confirmed_at: string | null;
  created_by: number;
  confirmed_by: number | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ContractPaymentBalance {
  contract_id: number;
  currency: string;
  total: string;
  paid: string;
  balance: string;
}

export interface PaymentAudit {
  id: number;
  payment_id: number;
  action: string;
  previous_status: string | null;
  new_status: string;
  notes: string | null;
  changed_by: number;
  created_at: string | null;
}

export interface PaymentListResponse {
  items: ContractPayment[];
  total: number;
}

export interface PaymentAuditResponse {
  items: PaymentAudit[];
  total: number;
}

export interface CreatePaymentRequest {
  amount: string;
  payment_type: PaymentType;
  payment_method: Exclude<PaymentMethod, 'mercadopago'>;
  reference?: string;
  notes?: string;
}

// =====================================
// PAY-01: cobro en línea con el Mercado Pago de la empresa
// =====================================
export type PaymentLinkStatus = 'open' | 'paid' | 'cancelled' | 'expired';

export interface OnlinePaymentConnection {
  status: 'active' | 'revoked' | 'error';
  provider_user_id: string | null;
  live_mode: boolean;
  last_error: string | null;
  connected_at: string | null;
  token_expires_at: string | null;
  disconnected_at: string | null;
}

export interface OnlinePaymentsStatus {
  provider: 'mercadopago';
  enabled: boolean;
  configured: boolean;
  commission_percent: string;
  connection: OnlinePaymentConnection | null;
}

export interface PaymentLink {
  id: number;
  contract_id: number;
  payment_type: PaymentType;
  amount: string;
  currency: string;
  description: string;
  status: PaymentLinkStatus;
  checkout_url: string | null;
  live_mode: boolean;
  provider_payment_id: string | null;
  provider_status: string | null;
  contract_payment_id: number | null;
  expires_at: string | null;
  paid_at: string | null;
  created_by: number;
  created_at: string | null;
  cancelled_at: string | null;
  last_checked_at: string | null;
}

export interface PaymentLinksResponse {
  items: PaymentLink[];
  summary: { currency: string; total: string; paid: string; balance: string; open_links_total: string };
  online_payments: OnlinePaymentsStatus;
}

export interface CreatePaymentLinkRequest {
  amount: string;
  payment_type: PaymentType;
  description?: string;
  expires_in_days?: number;
}

// =====================================
// PAY-02: calendario de pagos del contrato
// =====================================
export type InstallmentStatus = 'paid' | 'overdue' | 'due_soon' | 'upcoming';

export interface PaymentInstallment {
  id: number;
  sequence: number;
  label: string;
  due_date: string;
  amount: string;
  paid_amount: string;
  pending_amount: string;
  status: InstallmentStatus;
  days_until_due: number;
  notes: string | null;
}

export interface PaymentSchedule {
  contract_id: number;
  contract_number: string;
  contract_status: string;
  currency: string;
  today: string;
  editable: boolean;
  items: PaymentInstallment[];
  summary: {
    contract_total: string; scheduled_total: string; unscheduled: string; paid: string; balance: string;
    overdue_amount: string; next_due: { id: number; label: string; due_date: string } | null;
  };
}

export interface InstallmentInput { label: string; due_date: string; amount: string; notes?: string; }

export interface UpcomingInstallment extends PaymentInstallment {
  contract_id: number; contract_number: string; event_id: number; client_id: number; currency: string;
}

@Injectable({ providedIn: 'root' })
export class ContractPaymentsService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/contracts';

  private url(contractId: number): string {
    return `${this.base}/${contractId}/payments`;
  }

  list(contractId: number): Observable<PaymentListResponse> {
    return this.http.get<PaymentListResponse>(
      this.url(contractId)
    );
  }

  balance(contractId: number): Observable<ContractPaymentBalance> {
    return this.http.get<ContractPaymentBalance>(
      `${this.url(contractId)}/balance`
    );
  }

  create(
    contractId: number,
    payload: CreatePaymentRequest
  ): Observable<ContractPayment> {
    return this.http.post<ContractPayment>(
      this.url(contractId),
      payload
    );
  }

  confirm(
    contractId: number,
    paymentId: number
  ): Observable<ContractPayment> {
    return this.http.patch<ContractPayment>(
      `${this.url(contractId)}/${paymentId}/confirm`,
      {}
    );
  }

  cancel(
    contractId: number,
    paymentId: number,
    notes?: string
  ): Observable<ContractPayment> {
    return this.http.patch<ContractPayment>(
      `${this.url(contractId)}/${paymentId}/cancel`,
      notes ? { notes } : {}
    );
  }

  receipt(contractId: number, paymentId: number): Observable<Blob> {
    return this.http.get(`${this.url(contractId)}/${paymentId}/receipt`, {
      responseType: 'blob'
    });
  }

  audit(
    contractId: number,
    paymentId: number
  ): Observable<PaymentAuditResponse> {
    return this.http.get<PaymentAuditResponse>(
      `${this.url(contractId)}/${paymentId}/audit`
    );
  }

  // ----- PAY-01 -----
  onlineStatus(): Observable<OnlinePaymentsStatus> {
    return this.http.get<OnlinePaymentsStatus>('/api/v1/payments/mercadopago/connection');
  }

  authorizeOnline(): Observable<{ authorization_url: string; expires_in_seconds: number }> {
    return this.http.post<{ authorization_url: string; expires_in_seconds: number }>(
      '/api/v1/payments/mercadopago/connection/authorize', {});
  }

  disconnectOnline(): Observable<OnlinePaymentsStatus> {
    return this.http.delete<OnlinePaymentsStatus>('/api/v1/payments/mercadopago/connection');
  }

  links(contractId: number): Observable<PaymentLinksResponse> {
    return this.http.get<PaymentLinksResponse>(`${this.base}/${contractId}/payment-links`);
  }

  createLink(contractId: number, payload: CreatePaymentLinkRequest): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.base}/${contractId}/payment-links`, payload);
  }

  cancelLink(contractId: number, linkId: number): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.base}/${contractId}/payment-links/${linkId}/cancel`, {});
  }

  syncLink(contractId: number, linkId: number): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.base}/${contractId}/payment-links/${linkId}/sync`, {});
  }

  // ----- PAY-02 -----
  schedule(contractId: number): Observable<PaymentSchedule> {
    return this.http.get<PaymentSchedule>(`${this.base}/${contractId}/payment-schedule`);
  }

  saveSchedule(contractId: number, installments: InstallmentInput[]): Observable<PaymentSchedule> {
    return this.http.put<PaymentSchedule>(`${this.base}/${contractId}/payment-schedule`, { installments });
  }

  upcomingInstallments(days = 14): Observable<{ today: string; days: number; items: UpcomingInstallment[] }> {
    return this.http.get<{ today: string; days: number; items: UpcomingInstallment[] }>(
      '/api/v1/payments/installments/upcoming', { params: { days } });
  }
}
