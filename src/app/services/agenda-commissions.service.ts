import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * AGENDA-COMMISSIONS-01: comisiones de profesionales de EasiAcc Agenda. El servidor elige la regla, calcula y congela
 * cada comisión al completar la cita; el frontend nunca calcula montos.
 */
export type CommissionRateType = 'percent' | 'fixed';
export type CommissionCurrency = 'MXN' | 'USD';
export interface Ref { id: number; name: string | null; }

export interface CommissionRule {
  id: number;
  professional: Ref | null;
  service: Ref | null;
  rate_type: CommissionRateType;
  rate_value: string;
  currency: CommissionCurrency | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface NewCommissionRule {
  professional_id: number | null;
  service_id: number | null;
  rate_type: CommissionRateType;
  rate_value: string;
  currency?: CommissionCurrency;
}

export interface Commission {
  id: number;
  appointment_id: number;
  professional: Ref;
  service_name: string;
  service_date: string;
  rate_type: CommissionRateType;
  rate_value: string;
  base_amount: string;
  amount: string;
  currency: string;
  settlement_id: number | null;
  status: 'pending' | 'settled';
}

export interface CommissionTotal { professional: Ref; currency: string; count: number; amount: string; }
export interface CommissionList { items: Commission[]; more: boolean; totals: CommissionTotal[]; }

export interface CommissionSettlement {
  id: number;
  professional: Ref;
  currency: string;
  date_to: string;
  total: string;
  items_count: number;
  notes: string | null;
  status: 'paid' | 'voided';
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
  items?: Commission[];
}

export const COMMISSION_ERRORS: Record<string, string> = {
  commission_rule_exists: 'Ya existe una regla para ese profesional y servicio; edítala en la lista.',
  commission_rule_not_found: 'La regla ya no existe.',
  commission_settlement_not_found: 'La liquidación ya no existe.',
  commission_settlement_voided: 'La liquidación ya estaba anulada.',
  nothing_to_settle: 'No hay comisiones pendientes de ese profesional y moneda hasta esa fecha.',
  invalid_percent: 'El porcentaje debe estar entre 0.01 y 100.',
  invalid_amount: 'Revisa el monto.',
  invalid_currency: 'Elige la moneda del monto fijo.',
  currency_not_allowed: 'Un porcentaje no lleva moneda.',
  invalid_rate_type: 'Elige porcentaje o monto fijo.',
  professional_not_found: 'El profesional ya no existe.',
  service_not_found: 'El servicio ya no existe.',
  required_field: 'Completa los campos obligatorios (el motivo necesita al menos 3 caracteres).',
  invalid_range: 'La fecha final debe ser posterior a la inicial.',
  range_too_long: 'El periodo no puede pasar de un año.',
  invalid_date: 'Revisa las fechas.',
  forbidden: 'No tienes permiso para administrar comisiones.',
};

export function commissionErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && COMMISSION_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class AgendaCommissionsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  rules(): Observable<{ items: CommissionRule[] }> {
    return this.http.get<{ items: CommissionRule[] }>(`${this.baseUrl}/commission-rules`);
  }

  createRule(body: NewCommissionRule): Observable<CommissionRule> {
    return this.http.post<CommissionRule>(`${this.baseUrl}/commission-rules`, body);
  }

  updateRule(id: number, body: Partial<Pick<CommissionRule, 'rate_type' | 'rate_value' | 'currency' | 'status'>>): Observable<CommissionRule> {
    return this.http.patch<CommissionRule>(`${this.baseUrl}/commission-rules/${id}`, body);
  }

  commissions(f: { status?: string; professionalId?: number | null; from?: string | null; to?: string | null } = {}): Observable<CommissionList> {
    let params = new HttpParams().set('status', f.status || 'pending');
    if (f.professionalId) params = params.set('professional_id', f.professionalId);
    if (f.from) params = params.set('from', f.from);
    if (f.to) params = params.set('to', f.to);
    return this.http.get<CommissionList>(`${this.baseUrl}/commissions`, { params });
  }

  sync(dateFrom: string, dateTo: string): Observable<{ created: number; appointments: number }> {
    return this.http.post<{ created: number; appointments: number }>(`${this.baseUrl}/commissions/sync`,
      { date_from: dateFrom, date_to: dateTo });
  }

  settlements(professionalId?: number | null): Observable<{ items: CommissionSettlement[] }> {
    let params = new HttpParams();
    if (professionalId) params = params.set('professional_id', professionalId);
    return this.http.get<{ items: CommissionSettlement[] }>(`${this.baseUrl}/commission-settlements`, { params });
  }

  settlement(id: number): Observable<CommissionSettlement> {
    return this.http.get<CommissionSettlement>(`${this.baseUrl}/commission-settlements/${id}`);
  }

  settle(body: { professional_id: number; currency: string; date_to: string; notes?: string | null }): Observable<CommissionSettlement> {
    return this.http.post<CommissionSettlement>(`${this.baseUrl}/commission-settlements`, body);
  }

  voidSettlement(id: number, reason: string): Observable<CommissionSettlement> {
    return this.http.post<CommissionSettlement>(`${this.baseUrl}/commission-settlements/${id}/void`, { reason });
  }
}
