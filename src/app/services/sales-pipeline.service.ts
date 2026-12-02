import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

/** SALES-ADV-01: pipeline de ventas (Kanban) sobre solicitudes web y oportunidades manuales. */
export type Stage = 'new' | 'pending_contact' | 'contacted' | 'analysis' | 'quote_sent' | 'negotiation' | 'won' | 'lost';

export interface PipelineCard {
  id: number; folio: string; stage: Stage; origin: 'web' | 'manual'; title: string | null;
  lead_name: string; lead_id: number; event_date: string | null; guests: number | null; source: string;
  assigned_to: number | null; assigned_email: string | null; next_contact_at: string | null;
  quote_id: number | null; client_id: number | null;
  value: string; value_source: 'estimated' | 'quote' | 'budget' | 'none';
  probability: number; probability_is_default: boolean; weighted_value: string; updated_at: string | null;
}

export interface PipelineColumn {
  stage: Stage; label: string; default_probability: number; cards: PipelineCard[];
  count: number; value: string; weighted_value: string;
}

export interface PipelineBoard {
  currency: string; columns: PipelineColumn[]; truncated: boolean;
  totals: { open_count: number; open_value: string; open_weighted_value: string; won_count: number;
            won_value: string; lost_count: number; win_rate: number | null };
}

export interface OpportunityPayload {
  full_name: string; email?: string | null; phone?: string | null; title?: string | null;
  event_type?: string | null; event_date?: string | null; guests?: number | null;
  estimated_value?: string | null; probability?: number | null; source?: string; stage?: Stage;
  assigned_to?: number | null; next_contact_at?: string | null; comments?: string | null;
}

export interface OpportunityUpdate {
  status?: Stage; lost_reason?: string; estimated_value?: string | null; probability?: number | null;
  title?: string | null; assigned_to?: number | null; next_contact_at?: string | null;
}

export const PIPELINE_ERRORS: Record<string, string> = {
  lost_reason_required: 'Indica el motivo por el que se perdió (al menos 3 caracteres).',
  invalid_field: 'Revisa los datos capturados.',
  invalid_status: 'Etapa no válida.',
  invalid_assignee: 'El responsable no pertenece a la empresa.',
  request_not_found: 'No encontramos la oportunidad.',
  invalid_body: 'Datos no válidos.',
};

export const SOURCE_LABELS: Record<string, string> = {
  landing: 'Página web', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', google: 'Google',
  qr: 'Código QR', campaign: 'Campaña', direct: 'Directo', other: 'Otro',
};

@Injectable({ providedIn: 'root' })
export class SalesPipelineService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api/v1/sales';

  board(filters: { assigned?: string; source?: string; origin?: string; search?: string } = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(filters)) if (v) params = params.set(k, v);
    return this.http.get<PipelineBoard>(`${this.api}/pipeline`, { params });
  }
  assignees() { return this.http.get<{ items: { user_id: number; email: string | null }[] }>(`${this.api}/assignees`); }
  create(body: OpportunityPayload) { return this.http.post<{ id: number }>(`${this.api}/opportunities`, body); }
  update(id: number, body: OpportunityUpdate) { return this.http.patch<{ id: number }>(`${this.api}/opportunities/${id}`, body); }
}
