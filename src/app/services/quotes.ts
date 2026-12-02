
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type QuoteStatus =
  | 'draft'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'cancelled'
  | 'converted';

export interface QuoteItem {
  id: number;
  inventory_item_id: number | null;
  item_type: 'inventory' | 'service' | 'custom';
  description: string;
  quantity: string;
  unit_price: string;
  discount_amount: string;
  tax_rate: string;
  subtotal: string;
  tax_amount: string;
  total: string;
  sort_order: number;
  // CAT-01: partidas del catálogo de servicios.
  offer_id?: number | null;
  provider_id?: number | null;
  provider_name?: string | null;
  category_id?: number | null;
  category_name?: string | null;
  pricing_mode?: string | null;
  price_status?: 'confirmed' | 'pending';
  fulfillment_status?: string;
  compliance_status?: string;
  service_details?: Record<string, string> | null;
  supplier_tenant_id?: number | null;
  supplier_name?: string | null;
  network_offer_id?: number | null;
  /** INV-ADV-03: kit de inventario (partida de tipo custom). */
  bundle_id?: number | null;
  cost_unit_price?: string | null;
  cost_status?: 'confirmed' | 'pending' | null;
}

export interface QuotePendingSummary {
  price_pending: number; cost_pending?: number; confirmation_pending: number; compliance_pending: number;
  blocking: number;
}

export interface Quote {
  id: number;
  tenant_id: number;
  client_id: number;
  event_id: number;
  quote_number: string;
  status: QuoteStatus;
  currency: string;
  valid_until: string | null;
  subtotal: string;
  discount_total: string;
  tax_total: string;
  total: string;
  notes: string | null;
  terms_conditions: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  items?: QuoteItem[];
  confirmed_total?: string;
  pending?: QuotePendingSummary;
}

export interface QuotesPage {
  items: Quote[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}
export interface CreateQuoteItem {
  inventory_item_id?: number | null;
  item_type?: 'inventory' | 'service' | 'custom';
  description: string;
  quantity: string;
  unit_price?: string;
  discount_amount: string;
  tax_rate: string;
  offer_id?: number;
  network_offer_id?: number;
  bundle_id?: number;
  price_pending?: boolean;
  guests?: number;
  hours?: number;
  service_notes?: string;
}

/** SALES-ADV-02 */
export interface QuoteEditPayload {
  valid_until?: string | null;
  notes?: string | null;
  terms_conditions?: string | null;
  items?: CreateQuoteItem[];
  change_note?: string | null;
}

export interface QuoteVersionSummary {
  version_number: number; created_at: string; created_by: number; total: string | null; item_count: number;
}

export interface QuoteTemplate {
  id: number; name: string; description: string | null; items: CreateQuoteItem[]; item_count: number;
  notes: string | null; terms_conditions: string | null; is_active: boolean;
}

export interface CreateQuotePayload {
  client_id: number;
  event_id: number;
  valid_until: string | null;
  notes: string | null;
  terms_conditions: string | null;
  items: CreateQuoteItem[];
}


interface ClientOption {
  id: number;
  first_name: string;
  last_name: string;
  email?: string | null;
}

interface EventOption {
  id: number;
  name: string;
  client_id: number;
  starts_at: string;
}

export interface GeneratedContract {
  id: number;
  quote_id: number;
  contract_number: string;
  status: string;
}
@Injectable({
  providedIn: 'root'
})
export class QuotesService {

  
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/quotes';

  getQuotes(
    page = 1,
    perPage = 20
  ): Observable<QuotesPage> {
    const params = new HttpParams()
      .set('page', String(page))
      .set('per_page', String(perPage));

    return this.http.get<QuotesPage>(
      this.apiUrl,
      { params }
    );
  }

  getQuote(id: number): Observable<Quote> {
    return this.http.get<Quote>(
      `${this.apiUrl}/${id}`
    );
  }

  createQuote(payload: CreateQuotePayload): Observable<Quote> {
  return this.http.post<Quote>(
    this.apiUrl,
    payload
  );
}

  changeStatus(
    id: number,
    status: QuoteStatus,
    notes: string | null = null
  ): Observable<Quote> {
    return this.http.patch<Quote>(
      `${this.apiUrl}/${id}/status`,
      {
        status,
        notes
      }
    );
  }
  
  

  downloadPdf(id: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/${id}/pdf`, { responseType: 'blob' });
  }

  // ---------------------------------------------------------------- SALES-ADV-02

  /** Edita una cotización en borrador o enviada; el servidor guarda antes una versión. */
  editQuote(id: number, body: QuoteEditPayload): Observable<Quote & { saved_version: number }> {
    return this.http.put<Quote & { saved_version: number }>(`${this.apiUrl}/${id}`, body);
  }

  versions(id: number) {
    return this.http.get<{ items: QuoteVersionSummary[] }>(`${this.apiUrl}/${id}/versions`);
  }

  version(id: number, number: number) {
    return this.http.get<{ version_number: number; created_at: string; snapshot: Quote }>(
      `${this.apiUrl}/${id}/versions/${number}`);
  }

  duplicate(id: number, body: { client_id?: number; event_id?: number } = {}): Observable<Quote> {
    return this.http.post<Quote>(`${this.apiUrl}/${id}/duplicate`, body);
  }

  saveAsTemplate(id: number, name: string, description: string | null = null) {
    return this.http.post<QuoteTemplate>(`${this.apiUrl}/${id}/save-as-template`, { name, description });
  }

  templates(includeInactive = false) {
    const params = includeInactive ? new HttpParams().set('include_inactive', '1') : undefined;
    return this.http.get<{ items: QuoteTemplate[] }>('/api/v1/quote-templates', { params });
  }

  template(id: number) {
    return this.http.get<QuoteTemplate>(`/api/v1/quote-templates/${id}`);
  }

  updateTemplate(id: number, body: Partial<Pick<QuoteTemplate, 'name' | 'description' | 'is_active'>>) {
    return this.http.patch<QuoteTemplate>(`/api/v1/quote-templates/${id}`, body);
  }

  /** CAT-01: importe acordado, confirmación del proveedor o revisión documental de una partida. */
  updateItem(
    quoteId: number,
    itemId: number,
    body: { unit_price?: string; fulfillment_status?: string; compliance_status?: string; notes?: string }
  ) {
    return this.http.patch<Quote>(`${this.apiUrl}/${quoteId}/items/${itemId}`, body);
  }
}
