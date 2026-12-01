import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

/** WEB-01 (EasiAcc Web): página pública de la empresa, solicitudes y prospectos. */
export type PublicState = 'published' | 'draft' | 'suspended_plan' | 'suspended_platform' | 'tenant_inactive';

export interface WebsiteContent {
  brand: { business_name: string; tagline: string; logo: number | null; favicon: number | null; cover: number | null;
    primary_color: string; secondary_color: string; font: string };
  hero: { title: string; subtitle: string; cta_text: string };
  about: { text: string; experience: string; specialties: string; coverage: string; differentiators: string };
  contact: { phone: string; whatsapp: string; email: string; address: string; hours: string; map_url: string };
  social: Record<'facebook' | 'instagram' | 'tiktok' | 'youtube' | 'website', string>;
  sections: { key: string; enabled: boolean }[];
  seo: { title: string; description: string; og_image: number | null };
  legal: { privacy_notice: string; terms: string };
  quotes: { enabled: boolean; whatsapp_text: string };
  notifications: { email_enabled: boolean; emails: string[] };
}
export interface WebsiteAccess { allowed: boolean; via: 'plan' | 'grant' | null; reason: string | null; grant_until?: string; }
export interface Website {
  id: number; slug: string; status: 'draft' | 'published'; template: string; public_state: PublicState;
  public_url: string; access: WebsiteAccess; content: WebsiteContent; has_unpublished_changes: boolean;
  published_at: string | null; platform_suspended_reason: string | null;
  storage: { used_bytes: number; used_images: number; limit_bytes: number; limit_images: number };
  options: { fonts: string[]; sections: { key: string; label: string }[] };
}
export interface Media {
  id: number; kind: string; url: string; url_sm: string; url_lg: string; width: number; height: number; bytes: number;
  caption: string | null; category: string | null; sort_order: number; published: boolean;
}
export interface CatalogItem {
  id: number; name: string; description: string | null; category: string | null; price: string | null;
  price_prefix: string | null; unit: string | null; images: { url: string; url_lg: string }[]; is_package: boolean;
  includes: string | null; featured: boolean; quotable: boolean; max_quantity: number | null;
  source_type: 'offer' | 'inventory'; offer_id: number | null; inventory_item_id: number | null; media_ids: number[];
  sort_order: number; published: boolean;
}
export interface CatalogSources {
  offers: { id: number; name: string; category: string; status: string; internal_price: string | null; selected: boolean }[];
  inventory: { id: number; name: string; unit: string; internal_price: string | null; selected: boolean }[];
}
export interface Faq { id: number; question: string; answer: string; sort_order: number; published: boolean; }
export interface RequestRow {
  id: number; folio: string; status: string; status_label: string; created_at: string; event_type: string | null;
  event_date: string | null; guests: number | null; source: string; assigned_to: number | null;
  assigned_email: string | null; next_contact_at: string | null; overdue: boolean; quote_id: number | null;
  client_id: number | null; event_id: number | null;
  lead: { id: number; full_name: string; email: string | null; phone: string | null; whatsapp: string | null;
    client_id: number | null; marketing_consent: boolean };
}
export interface RequestDetail extends RequestRow {
  start_time: string | null; end_time: string | null; location: string | null; budget: string | null;
  comments: string | null; preferred_contact: string | null; utm: Record<string, string> | null;
  referrer_host: string | null; privacy_accepted_at: string; lost_reason: string | null; first_contact_at: string | null;
  items: { name: string; quantity: number; catalog_item_id: number | null; public_price: string | null }[];
  activities: { id: number; kind: string; body: string | null; actor_email: string | null; created_at: string }[];
  other_requests: { id: number; folio: string; status: string; created_at: string }[];
  client_matches: { id: number; name: string; email: string | null; phone: string | null }[];
  availability: { checked: boolean; reason?: string; message?: string;
    items?: { name: string; requested: number; available?: number; status: string; message?: string }[] };
}
export interface QuoteDraft {
  request_id: number; client_id: number; event_id: number; notes: string; valid_until: string;
  items: { offer_id?: number; item_type?: string; inventory_item_id?: number; description: string; quantity: number;
    unit_price?: string; price_pending?: boolean }[];
}
export interface Analytics {
  from: string; to: string; page_views: number; requests: number; pending: number; contacted: number;
  by_status: Record<string, number>; clients: number; events: number; quotes: number; quotes_accepted: number;
  quoted_amount: string; accepted_amount: string; collected_amount: string; conversion_rate: number;
  top_items: { name: string; quantity: number; requests: number }[]; sources: Record<string, number>;
  request_sources: Record<string, number>; note: string;
}
export interface AppNotification { id: number; kind: string; title: string; body: string | null; link: string | null;
  read: boolean; created_at: string; }
export interface PlatformWebsite {
  tenant_id: number; tenant_name: string; slug: string; status: string; public_state: PublicState; public_url: string;
  access: WebsiteAccess; grant_until: string | null; platform_suspended_reason: string | null; storage_bytes: number;
  images: number; views_30d: number; requests_30d: number; published_at: string | null;
}

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  new: 'Nueva solicitud', pending_contact: 'Pendiente de contacto', contacted: 'Contactado', analysis: 'En análisis',
  quote_sent: 'Cotización enviada', negotiation: 'En negociación', won: 'Ganado', lost: 'Perdido', cancelled: 'Cancelado',
};
export const SOURCE_LABELS: Partial<Record<string, string>> = {
  landing: 'Página web', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', google: 'Google',
  qr: 'Código QR', campaign: 'Campaña', direct: 'Acceso directo', other: 'Otro',
};
export const PUBLIC_STATE_LABELS: Record<PublicState, string> = {
  published: 'Publicada', draft: 'Borrador', suspended_plan: 'Suspendida por plan',
  suspended_platform: 'Suspendida por la plataforma', tenant_inactive: 'Empresa inactiva',
};
export const WEBSITE_ERRORS: Record<string, string> = {
  plan_upgrade_required: 'Tu plan no incluye la página web. Disponible en el plan Empresarial.',
  slug_taken: 'Esa dirección ya está en uso. Prueba otra.', slug_reserved: 'Esa dirección está reservada.',
  invalid_slug: 'La dirección solo admite minúsculas, números y guiones (3 a 60 caracteres).',
  incomplete_website: 'Completa nombre comercial, al menos un medio de contacto y el aviso de privacidad.',
  invalid_field: 'Revisa el campo marcado.', too_long: 'El texto es demasiado largo.', invalid_media: 'Imagen no válida.',
  invalid_email: 'Correo no válido.', unknown_field: 'Campo no reconocido.', invalid_sections: 'Secciones no válidas.',
  business_name_required: 'Escribe el nombre comercial.',
  file_too_large: 'La imagen supera el tamaño máximo (8 MB).', unsupported_image: 'Usa JPG, PNG o WebP.',
  invalid_image: 'El archivo no es una imagen válida.', image_limit_reached: 'Llegaste al máximo de imágenes de tu plan.',
  storage_limit_reached: 'Llegaste al almacenamiento máximo de tu plan.', media_in_use: 'La imagen está en uso; quítala primero.',
  already_selected: 'Ese producto ya está en tu catálogo web.', source_not_found: 'No encontramos ese producto.',
  lost_reason_required: 'Escribe el motivo de la pérdida.', invalid_assignee: 'El responsable no pertenece a la empresa.',
  event_date_required: 'La solicitud no tiene fecha de evento; agrégala antes de cotizar.',
  invalid_quote: 'La cotización no corresponde a esta solicitud.', client_not_found: 'Cliente no encontrado.',
  forbidden: 'No tienes permiso para esta acción.', reason_required: 'Escribe el motivo (mínimo 3 caracteres).',
};

@Injectable({ providedIn: 'root' })
export class WebsiteService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api/v1/website';

  get() { return this.http.get<{ website: Website | null; access?: WebsiteAccess }>(this.api); }
  update(body: { slug?: string; content?: Partial<Record<keyof WebsiteContent, unknown>> }) {
    return this.http.patch<{ website: Website }>(this.api, body);
  }
  publish() { return this.http.post<{ website: Website }>(`${this.api}/publish`, {}); }
  unpublish() { return this.http.post<{ website: Website; changed: boolean }>(`${this.api}/unpublish`, {}); }
  preview() { return this.http.get(`${this.api}/preview`, { responseType: 'text' }); }
  qr(format: 'png' | 'svg') { return this.http.get(`${this.api}/qr.${format}`, { responseType: 'blob' }); }

  media(kind = '') {
    const params = kind ? new HttpParams().set('kind', kind) : undefined;
    return this.http.get<{ items: Media[] }>(`${this.api}/media`, { params });
  }
  upload(file: File, kind: string, caption = '') {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    if (caption) form.append('caption', caption);
    return this.http.post<{ media: Media }>(`${this.api}/media`, form);
  }
  updateMedia(id: number, body: Partial<Pick<Media, 'caption' | 'category' | 'sort_order' | 'published'>>) {
    return this.http.patch<{ media: Media }>(`${this.api}/media/${id}`, body);
  }
  deleteMedia(id: number) { return this.http.delete(`${this.api}/media/${id}`); }

  catalog() { return this.http.get<{ items: CatalogItem[]; sources: CatalogSources }>(`${this.api}/catalog`); }
  addItem(body: Record<string, unknown>) { return this.http.post<{ item: CatalogItem }>(`${this.api}/catalog`, body); }
  updateItem(id: number, body: Record<string, unknown>) {
    return this.http.patch<{ item: CatalogItem }>(`${this.api}/catalog/${id}`, body);
  }
  deleteItem(id: number) { return this.http.delete(`${this.api}/catalog/${id}`); }

  faqs() { return this.http.get<{ items: Faq[] }>(`${this.api}/faqs`); }
  saveFaq(body: Partial<Faq>, id?: number) {
    return id ? this.http.patch<{ faq: Faq }>(`${this.api}/faqs/${id}`, body)
      : this.http.post<{ faq: Faq }>(`${this.api}/faqs`, body);
  }
  deleteFaq(id: number) { return this.http.delete(`${this.api}/faqs/${id}`); }

  analytics(period: string, from = '', to = '') {
    let params = new HttpParams().set('period', period);
    if (period === 'custom') params = params.set('from', from).set('to', to);
    return this.http.get<Analytics>(`${this.api}/analytics`, { params });
  }

  requests(filters: { status?: string; source?: string; search?: string; page?: number; assigned?: string }) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '') params = params.set(k, String(v));
    return this.http.get<{ items: RequestRow[]; total: number; page: number; per_page: number;
      counts: Record<string, number> }>(`${this.api}/quote-requests`, { params });
  }
  request(id: number) { return this.http.get<{ request: RequestDetail }>(`${this.api}/quote-requests/${id}`); }
  updateRequest(id: number, body: Record<string, unknown>) {
    return this.http.patch<{ request: RequestDetail }>(`${this.api}/quote-requests/${id}`, body);
  }
  addActivity(id: number, kind: string, body: string) {
    return this.http.post<{ request: RequestDetail }>(`${this.api}/quote-requests/${id}/activities`, { kind, body });
  }
  convertToClient(id: number, clientId: number | null) {
    return this.http.post<{ client_id: number; created: boolean; request: RequestDetail }>(
      `${this.api}/quote-requests/${id}/convert-to-client`, clientId ? { client_id: clientId } : {});
  }
  quoteDraft(id: number) { return this.http.post<{ draft: QuoteDraft }>(`${this.api}/quote-requests/${id}/quote-draft`, {}); }

  notifications() { return this.http.get<{ unread: number; items: AppNotification[] }>('/api/v1/notifications'); }
  readNotification(id: number) { return this.http.post(`/api/v1/notifications/${id}/read`, {}); }
  readAll() { return this.http.post('/api/v1/notifications/read-all', {}); }

  platformList() {
    return this.http.get<{ items: PlatformWebsite[]; summary: Record<string, number> }>('/api/v1/platform/websites');
  }
  platformAction(tenantId: number, action: 'suspend' | 'reactivate' | 'grant' | 'revoke-grant', body: Record<string, unknown>) {
    return this.http.post(`/api/v1/platform/websites/${tenantId}/${action}`, body);
  }
}
