import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

/** CUSTOMER-PORTAL-01: cotización interactiva por enlace. */
export interface ShareLink {
  id: number; quote_id: number; created_at: string; expires_at: string; revoked_at: string | null;
  first_viewed_at: string | null; last_viewed_at: string | null; view_count: number;
  response: 'accepted' | 'changes_requested' | null; responded_at: string | null;
  responder_name: string | null; response_message: string | null;
}

export interface PublicQuote {
  company: string; quote_number: string; status: string; currency: string; valid_until: string | null;
  client_name: string | null; event: { name: string | null; starts_at: string | null; location: string | null };
  items: { description: string; quantity: string; unit_price: string; discount_amount: string; tax_amount: string;
           total: string; price_pending: boolean; is_kit: boolean }[];
  subtotal: string; discount_total: string; tax_total: string; total: string;
  notes: string | null; terms_conditions: string | null; has_pending_items: boolean;
  can_accept: boolean; can_request_changes: boolean;
  response: 'accepted' | 'changes_requested' | null; responded_at: string | null; fingerprint: string;
}

export const PORTAL_ERRORS: Record<string, string> = {
  link_invalid: 'Este enlace no es válido o ya fue reemplazado. Pide uno nuevo a la empresa.',
  link_expired: 'Este enlace venció. Pide uno nuevo a la empresa.',
  quote_changed: 'La cotización se actualizó mientras la revisabas. Revisa la versión vigente y vuelve a aceptar.',
  pending_items: 'Aún hay conceptos por confirmar; la empresa te avisará cuando esté lista para aceptarse.',
  inventory_unavailable: 'Por ahora no hay disponibilidad para algunos artículos; la empresa se pondrá en contacto contigo.',
  already_accepted: 'Esta cotización ya fue aceptada.',
  quote_not_available: 'Esta cotización ya no se puede responder en línea.',
  terms_required: 'Debes aceptar los términos y condiciones.',
  invalid_field: 'Revisa los datos capturados.',
  quote_not_sent: 'Primero marca la cotización como enviada.',
  quote_expired: 'La cotización ya venció; actualiza su vigencia.',
};

@Injectable({ providedIn: 'root' })
export class QuotePortalService {
  private readonly http = inject(HttpClient);

  // Empresa
  createLink(quoteId: number) {
    return this.http.post<{ url: string; link: ShareLink }>(`/api/v1/quotes/${quoteId}/share-link`, {});
  }
  linkStatus(quoteId: number) {
    return this.http.get<{ active: boolean; link?: ShareLink; last?: ShareLink | null }>(`/api/v1/quotes/${quoteId}/share-link`);
  }
  revokeLink(quoteId: number) {
    return this.http.post<{ link: ShareLink }>(`/api/v1/quotes/${quoteId}/share-link/revoke`, {});
  }

  // Cliente (sin sesión; el token va en el cuerpo)
  view(token: string) { return this.http.post<PublicQuote>('/api/v1/public/quotes/view', { token }); }
  pdf(token: string) { return this.http.post('/api/v1/public/quotes/pdf', { token }, { responseType: 'blob' }); }
  accept(token: string, fullName: string, fingerprint: string) {
    return this.http.post('/api/v1/public/quotes/accept', { token, full_name: fullName, accept_terms: true, fingerprint });
  }
  requestChanges(token: string, fullName: string, message: string) {
    return this.http.post('/api/v1/public/quotes/request-changes', { token, full_name: fullName, message });
  }
}
