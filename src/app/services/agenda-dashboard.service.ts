import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** AGENDA-DASH-01: tablero y exportaciones de EasiAcc Agenda. Todo lo calcula el servidor. */
export interface DashboardFilters {
  from?: string | null;
  to?: string | null;
  branchId?: number | null;
  professionalId?: number | null;
  status?: string | null;
}

export interface KpiValue { value: number | null; previous: number | null; change_pct: number | null; }
export type KpiKey = 'appointments' | 'completed' | 'no_show' | 'canceled' | 'online' | 'no_show_rate' | 'cancel_rate'
  | 'new_clients' | 'recurring_clients' | 'occupancy';
export interface Collected { received: string; refunded: string; net: string; }
export interface DashboardDay { date: string; appointments: number; completed: number; collected: Record<string, string>; }
export interface DashboardService { service_id: number; name: string; currency: string; appointments: number; completed: number; value: string; }
export interface DashboardProfessional {
  professional_id: number; name: string | null; appointments: number; completed: number; no_show: number; canceled: number;
  occupancy: number | null;
}
export interface DashboardNext {
  id: number; start_at: string; status: string; service_name: string | null; professional: string | null; client_name: string | null;
}
export interface AgendaDashboard {
  from: string; to: string; timezone: string; previous: { from: string; to: string };
  branch_id: number | null; professional_id: number | null; generated_at: string;
  kpis: Record<KpiKey, KpiValue>;
  collected: { current: Record<string, Collected>; previous: Record<string, Collected> };
  average_value: { current: Record<string, string>; previous: Record<string, string> };
  occupancy_minutes: { booked: number; available: number };
  status_counts: Record<string, number>;
  series: DashboardDay[];
  top_services: DashboardService[];
  professionals: DashboardProfessional[];
  sources: { panel: number; portal: number; walk_in: number };
  branches: { branch_id: number; name: string | null; appointments: number }[];
  today: {
    date: string; appointments: number; by_status: Record<string, number>; pending_confirmation: number;
    payments_to_review: number; next: DashboardNext[];
  };
}

export type ExportFormat = 'csv' | 'xlsx';

@Injectable({ providedIn: 'root' })
export class AgendaDashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  dashboard(f: DashboardFilters = {}): Observable<AgendaDashboard> {
    return this.http.get<AgendaDashboard>(`${this.baseUrl}/dashboard`, { params: this.params(f) });
  }

  /** AGENDA-EXPORT-01: `format` elige CSV (por defecto) o Excel; el contenido lo arma el servidor. */
  exportAppointments(f: DashboardFilters, format: ExportFormat = 'csv'): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/reports/appointments.${format}`, { params: this.params(f), responseType: 'blob' });
  }

  exportPayments(f: DashboardFilters, format: ExportFormat = 'csv'): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/reports/payments.${format}`, { params: this.params(f), responseType: 'blob' });
  }

  private params(f: DashboardFilters): HttpParams {
    let params = new HttpParams();
    if (f.from) params = params.set('from', f.from);
    if (f.to) params = params.set('to', f.to);
    if (f.branchId) params = params.set('branch_id', String(f.branchId));
    if (f.professionalId) params = params.set('professional_id', String(f.professionalId));
    if (f.status) params = params.set('status', f.status);
    return params;
  }
}
