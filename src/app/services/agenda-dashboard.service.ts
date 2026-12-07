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

/** AGENDA-REPORTS-01: reportes avanzados. Todo lo calcula el servidor (tasas, minutos, montos, retención). */
export type ReportKind = 'attendance' | 'clients' | 'demand' | 'revenue';
export type ReportGroup = 'professional' | 'service' | 'branch';
export interface ReportHead {
  from: string; to: string; timezone: string; branch_id: number | null; professional_id: number | null; generated_at: string;
}
export interface AttendanceStats {
  booked: number; completed: number; no_show: number; canceled: number; no_show_rate: number | null;
  cancel_rate: number | null; previous: { no_show_rate: number | null; cancel_rate: number | null };
  no_show_change_pts: number | null; cancel_change_pts: number | null;
}
export interface AttendanceRow extends AttendanceStats { id: number; name: string | null; }
export interface AttendanceReport extends ReportHead {
  group_by: ReportGroup; previous_period: { from: string; to: string }; rows: AttendanceRow[]; total: AttendanceStats;
}
export interface RetentionRow { days: number; eligible: number; returned: number; rate: number | null; }
export interface LostClient { client_id: number; name: string; last_visit: string; days_since: number; visits: number; }
export interface ClientsReport extends ReportHead {
  attended: number; new: number; recurring: number; visits: number; visits_per_client: number | null;
  retention: RetentionRow[]; inactive_days: number; lost: LostClient[]; lost_more: boolean;
}
export interface DemandStats { appointments: number; booked_minutes: number; available_minutes: number; occupancy: number | null; }
export interface DemandCell extends DemandStats { weekday: number; hour: number; }
export interface DemandReport extends ReportHead {
  cells: DemandCell[]; by_weekday: (DemandStats & { weekday: number; days_in_period: number })[];
  by_hour: (DemandStats & { hour: number })[]; peaks: DemandCell[]; hours: { min: number; max: number } | null;
}
export interface RevenueStats {
  completed: number; attended_value: string; average_ticket: string | null; collected_net: string; commissions: string;
}
export interface RevenueRow extends RevenueStats { id: number; name: string | null; currency: string; share_pct: number | null; }
export interface RevenueReport extends ReportHead {
  group_by: 'professional' | 'service'; rows: RevenueRow[]; totals: Record<string, RevenueStats>;
}
export interface ReportOptions { groupBy?: ReportGroup | null; inactiveDays?: number | null; }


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

  attendance(f: DashboardFilters, o: ReportOptions = {}): Observable<AttendanceReport> {
    return this.http.get<AttendanceReport>(`${this.baseUrl}/reports/attendance`, { params: this.reportParams(f, o) });
  }

  clients(f: DashboardFilters, o: ReportOptions = {}): Observable<ClientsReport> {
    return this.http.get<ClientsReport>(`${this.baseUrl}/reports/clients`, { params: this.reportParams(f, o) });
  }

  demand(f: DashboardFilters): Observable<DemandReport> {
    return this.http.get<DemandReport>(`${this.baseUrl}/reports/demand`, { params: this.reportParams(f, {}) });
  }

  revenue(f: DashboardFilters, o: ReportOptions = {}): Observable<RevenueReport> {
    return this.http.get<RevenueReport>(`${this.baseUrl}/reports/revenue`, { params: this.reportParams(f, o) });
  }

  /** Tabla principal del reporte en CSV o Excel; el archivo lo arma el servidor. */
  exportReport(kind: ReportKind, format: ExportFormat, f: DashboardFilters, o: ReportOptions = {}): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/reports/${kind}.${format}`, { params: this.reportParams(f, o), responseType: 'blob' });
  }

  private reportParams(f: DashboardFilters, o: ReportOptions): HttpParams {
    let params = this.params(f);
    if (o.groupBy) params = params.set('group_by', o.groupBy);
    if (o.inactiveDays) params = params.set('inactive_days', o.inactiveDays);
    return params;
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
