import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

/** PLATFORM-ADV-01: métricas SaaS de EasiAcc (solo dueño de plataforma, `platform.finance.read`). */
export interface SaasPlanMrr { code: string; plan: string; companies: number; mrr: string; }

export interface SaasMetrics {
  month: string; currency: string; as_of: string; is_current_month: boolean; snapshot_note: string;
  mrr: string; arr: string; arpu: string | null;
  paying_companies: number; trials_active: number;
  mrr_by_plan: SaasPlanMrr[];
  companies: { active: number; suspended: number; archived: number; total: number };
  new_paying: number; churned: number; churn_rate: number | null;
  trials_started: number; trials_converted: number; trial_conversion_rate: number | null;
  ltv: string | null; cac: string | null;
  collected: string; refunds: string; net_collected: string;
  expenses: string; expenses_by_category: Record<string, string>; infrastructure: string;
  net_result: string; gross_margin: number | null;
  definitions: Record<string, string>;
}

export interface SaasSeriesPoint { month: string; net_collected: string; }
export interface SaasMetricsResponse { metrics: SaasMetrics; series: SaasSeriesPoint[]; }

@Injectable({ providedIn: 'root' })
export class SaasMetricsService {
  private readonly http = inject(HttpClient);

  /** `month` en formato YYYY-MM; sin mes, el servidor usa el mes en curso. */
  get(month?: string) {
    const params = month ? new HttpParams().set('month', month) : undefined;
    return this.http.get<SaasMetricsResponse>('/api/v1/platform/metrics', { params });
  }
}
