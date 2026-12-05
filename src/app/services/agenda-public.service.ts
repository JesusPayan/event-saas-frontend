import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { AVAILABILITY_ERRORS, AvailabilityDay } from './agenda-availability.service';
import { Currency } from './agenda-catalog.service';

/**
 * AGENDA-PUBLIC-01: página pública de reservas de EasiAcc Agenda (configuración en el panel, portal sin sesión y
 * enlace privado de la cita). El servidor decide todo: oferta, horarios, precios, estado y si se puede cancelar.
 * El token de la cita viaja en el #fragmento de la URL y en el cuerpo de las peticiones (nunca en la URL de la API).
 */

export interface BookingPageConfig {
  configured: boolean; slug: string; enabled: boolean; headline: string | null; welcome_text: string | null;
  auto_confirm: boolean; show_prices: boolean; url: string; updated_at: string | null;
  // AGENDA-PUBLIC-02: políticas y aviso de privacidad del negocio.
  privacy_url: string | null; privacy_text: string | null; policy_text: string | null;
  cancel_notice_minutes: number | null; max_online_reschedules: number; effective_cancel_notice_minutes: number;
  min_advance_minutes: number;
  has_privacy_notice: boolean;
  // AGENDA-PAYMENTS-01: anticipo en línea con el Mercado Pago de la empresa.
  online_deposits: boolean; deposit_hold_minutes: number; online_payments_available: boolean;
}

export type BookingPageUpdate = Partial<Pick<BookingPageConfig,
  'slug' | 'enabled' | 'headline' | 'welcome_text' | 'auto_confirm' | 'show_prices' | 'privacy_url' | 'privacy_text'
  | 'policy_text' | 'cancel_notice_minutes' | 'max_online_reschedules' | 'online_deposits' | 'deposit_hold_minutes'>>;

export interface PolicyVersion {
  id: number; content_hash: string; privacy_url: string | null; privacy_text: string | null; policy_text: string | null;
  cancel_notice_minutes: number; max_online_reschedules: number; created_at: string;
}

export interface PublicProfessional { id: number; display_name: string; color: string; }
export interface PublicVariant { id: number; name: string; duration_minutes: number; price?: string; }
export interface PublicService {
  id: number; name: string; description: string | null; duration_minutes: number; currency: Currency;
  max_clients: number; price?: string; price_max?: string; deposit_amount?: string; deposit_amount_max?: string;
  variants: PublicVariant[];
  professionals: PublicProfessional[];
}
export interface PublicBranch {
  id: number; name: string; timezone: string; address: string | null; phone: string | null; services: PublicService[];
}
export interface PublicPage {
  slug: string; business_name: string; headline: string | null; welcome_text: string | null; show_prices: boolean;
  auto_confirm: boolean; min_advance_minutes: number; max_advance_days: number; max_days_per_query: number;
  branches: PublicBranch[]; form_token: string; turnstile_site_key: string | null;
  privacy: { url: string | null; text: string | null };
  policy: { text: string | null; cancel_notice_minutes: number; max_online_reschedules: number };
  /** AGENDA-NOTIF-01: confirmación por correo y si se ofrece aceptar avisos por WhatsApp. */
  notifications?: { mail: boolean; whatsapp: boolean };
}

export interface PublicSlotProfessional {
  id: number; display_name: string; color: string; duration_minutes: number; end_at: string; end_local: string;
  price?: string; deposit_amount?: string; spots_left: number;
}
export interface PublicAvailability {
  branch_id: number; timezone: string; service_id: number; variant_id: number | null; currency: Currency;
  days: (Omit<AvailabilityDay, 'slots'> & {
    slots: { start_at: string; start_local: string; professionals: PublicSlotProfessional[] }[];
  })[];
}

export interface PublicBooking {
  status: string; start_at: string; end_at: string; date_local: string; start_local: string; end_local: string;
  timezone: string; service_name: string; variant_name: string | null; duration_minutes: number; service_id: number;
  variant_id: number | null; branch_id: number; professional: { id: number; display_name: string };
  branch: { name: string; phone: string | null; address: string | null }; business_name: string;
  client_first_name: string | null; can_cancel: boolean; can_reschedule: boolean; self_service_until: string;
  booking_page_slug: string | null; price?: string; deposit_amount?: string; currency?: Currency;
  reschedules_left: number;
  policy: { text: string | null; privacy_url: string | null; cancel_notice_minutes: number;
    max_online_reschedules: number; accepted_at: string | null } | null;
  /** AGENDA-PAYMENTS-01: anticipo (null si el servicio no lo pide). `offline` = se paga en el negocio. */
  payment: PublicPayment | null;
  /** AGENDA-NOTIF-01 */
  notifications?: { mail: boolean; whatsapp_available: boolean; whatsapp_opt_in: boolean };
}

export interface PublicPayment {
  status: 'pending' | 'paid' | 'review' | 'offline'; deposit_amount: string; currency: Currency; paid: string;
  checkout_url: string | null; expires_at: string | null;
}

export interface PublicBookingRequest {
  branch_id: number; service_id: number; variant_id?: number; professional_id?: number; start_at: string;
  client: { first_name: string; last_name?: string; phone: string; email: string };
  notes?: string; form_token: string; turnstile_token?: string; company_url?: string; accept_terms: true;
  whatsapp_opt_in?: boolean;
}

export interface PublicBookingResult { booking: PublicBooking; manage_token: string; manage_url: string; }

/** Motivos de un día sin horarios, en lenguaje para el cliente (sin detalles internos del negocio). */
export function publicDayReason(code: string | null): string {
  if (code === 'weekly_closed' || code === 'exception_closed' || code === 'branch_inactive') return 'Cerrado.';
  if (code === 'fully_booked' || code === 'resources_unavailable') return 'Sin lugares disponibles.';
  if (code === 'outside_booking_window') return 'Fuera del periodo de reservas en línea.';
  return 'Sin horarios disponibles.';
}

export const PUBLIC_STATUS_LABELS: Record<string, string> = {
  pending_confirmation: 'Pendiente de confirmar', pending_payment: 'Pendiente de pago', confirmed: 'Confirmada',
  checked_in: 'En recepción', in_progress: 'En atención', completed: 'Atendida', no_show: 'No se presentó',
  canceled: 'Cancelada', expired: 'Vencida',
};

export const PUBLIC_BOOKING_ERRORS: Record<string, string> = {
  whatsapp_unavailable: 'Los avisos por WhatsApp no están disponibles en este momento.',
  ...AVAILABILITY_ERRORS,
  invalid_days: 'Consulta de 1 a 7 días.',
  invalid_slug: 'La dirección solo admite minúsculas, números y guiones (3 a 60 caracteres, sin «--»).',
  slug_taken: 'Esa dirección ya la usa otro negocio. Elige otra.',
  slug_reserved: 'Esa dirección está reservada. Elige otra.',
  booking_page_not_found: 'Esta página de reservas no está disponible.',
  booking_not_found: 'No encontramos la cita de este enlace. Revisa que el enlace esté completo.',
  self_service_closed: 'Esta cita ya no se puede cambiar en línea. Comunícate con el negocio.',
  slot_unavailable: 'Ese horario se acaba de ocupar. Elige otro.',
  booking_busy_retry: 'Hay mucha demanda en este momento. Inténtalo de nuevo.',
  form_expired: 'La página estuvo abierta mucho tiempo. Recárgala e inténtalo de nuevo.',
  too_fast: 'Espera unos segundos y vuelve a intentarlo.',
  captcha_failed: 'No pudimos verificar que no eres un robot. Inténtalo de nuevo.',
  invalid_request: 'No se pudo enviar la reserva.',
  rate_limited: 'Demasiados intentos. Espera un momento.',
  client_contact_required: 'Captura tu teléfono y tu correo.',
  invalid_email: 'Revisa tu correo electrónico.',
  invalid_phone: 'Revisa tu teléfono.',
  required_field: 'Completa los campos obligatorios.',
  invalid_start_at: 'Elige un horario.',
  privacy_notice_required: 'Para publicar la página agrega tu aviso de privacidad (enlace o texto).',
  invalid_url: 'El enlace debe empezar con https:// y no llevar espacios.',
  invalid_number: 'Un número está fuera de rango.',
  terms_not_accepted: 'Para reservar acepta la política y el aviso de privacidad.',
  reschedule_limit_reached: 'Ya usaste los cambios de horario en línea de esta cita. Comunícate con el negocio.',
  policy_version_not_found: 'No se encontró la política aceptada.',
  idempotency_key_conflict: 'Ya enviaste esta reserva con otros datos; recarga la página.',
  idempotency_retry_required: 'Tu reserva se está procesando. Inténtalo de nuevo en unos segundos.',
  // AGENDA-PAYMENTS-01
  online_payments_unavailable: 'El cobro en línea no está disponible: la plataforma debe activarlo y tu cuenta de Mercado Pago debe estar conectada.',
  payment_not_pending: 'Este anticipo ya no se puede pagar en línea (ya se pagó o el apartado venció). Comunícate con el negocio.',
  payment_provider_unavailable: 'Mercado Pago no responde en este momento. Inténtalo de nuevo en unos minutos.',
  payment_provider_rejected: 'Mercado Pago no pudo preparar el pago. Inténtalo de nuevo o comunícate con el negocio.',
  payment_connection_invalid: 'El negocio no puede recibir pagos en línea en este momento. Comunícate con él.',
};

export function publicErrorMessage(e: { status?: number; error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  if (code && PUBLIC_BOOKING_ERRORS[code]) return PUBLIC_BOOKING_ERRORS[code];
  if (e?.status === 429) return PUBLIC_BOOKING_ERRORS['rate_limited'];
  return 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class AgendaPublicService {
  private readonly http = inject(HttpClient);

  // ------------------------------------------------------------------ panel (con sesión)
  getConfig(): Observable<BookingPageConfig> {
    return this.http.get<BookingPageConfig>('/api/v1/agenda/booking-page');
  }

  updateConfig(payload: BookingPageUpdate): Observable<BookingPageConfig> {
    return this.http.put<BookingPageConfig>('/api/v1/agenda/booking-page', payload);
  }

  policyVersion(id: number): Observable<PolicyVersion> {
    return this.http.get<PolicyVersion>(`/api/v1/agenda/policy-versions/${id}`);
  }

  qr(format: 'png' | 'svg'): Observable<Blob> {
    return this.http.get(`/api/v1/agenda/booking-page/qr.${format}`, { responseType: 'blob' });
  }

  // ------------------------------------------------------------------ portal público (sin sesión)
  page(slug: string): Observable<PublicPage> {
    return this.http.get<PublicPage>(`/api/v1/public/agenda/${encodeURIComponent(slug)}`);
  }

  availability(slug: string, q: { branchId: number; serviceId: number; variantId?: number | null;
    professionalId?: number | null; from: string; days: number }): Observable<PublicAvailability> {
    let params = new HttpParams().set('branch_id', String(q.branchId)).set('service_id', String(q.serviceId))
      .set('from', q.from).set('days', String(q.days));
    if (q.variantId) params = params.set('variant_id', String(q.variantId));
    if (q.professionalId) params = params.set('professional_id', String(q.professionalId));
    return this.http.get<PublicAvailability>(`/api/v1/public/agenda/${encodeURIComponent(slug)}/availability`, { params });
  }

  book(slug: string, body: PublicBookingRequest, idempotencyKey: string): Observable<PublicBookingResult> {
    return this.http.post<PublicBookingResult>(`/api/v1/public/agenda/${encodeURIComponent(slug)}/bookings`, body,
      { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) });
  }

  // ------------------------------------------------------------------ enlace privado
  view(token: string): Observable<PublicBooking> {
    return this.http.post<PublicBooking>('/api/v1/public/agenda/manage/view', { token });
  }

  manageAvailability(token: string, from: string, days: number, professionalId?: number | null): Observable<PublicAvailability> {
    return this.http.post<PublicAvailability>('/api/v1/public/agenda/manage/availability',
      { token, from, days, ...(professionalId ? { professional_id: professionalId } : {}) });
  }

  cancel(token: string, reason?: string): Observable<PublicBooking> {
    return this.http.post<PublicBooking>('/api/v1/public/agenda/manage/cancel', { token, ...(reason ? { reason } : {}) });
  }

  /** AGENDA-PAYMENTS-01: enlace vigente para pagar el anticipo (lo crea si hace falta). */
  pay(token: string): Observable<PublicBooking> {
    return this.http.post<PublicBooking>('/api/v1/public/agenda/manage/pay', { token });
  }

  /** AGENDA-NOTIF-01: aceptar o retirar los avisos de la cita por WhatsApp. */
  setWhatsapp(token: string, whatsapp: boolean): Observable<PublicBooking> {
    return this.http.post<PublicBooking>('/api/v1/public/agenda/manage/notifications', { token, whatsapp });
  }

  reschedule(token: string, startAt: string, professionalId?: number | null): Observable<PublicBooking> {
    return this.http.post<PublicBooking>('/api/v1/public/agenda/manage/reschedule',
      { token, start_at: startAt, ...(professionalId ? { professional_id: professionalId } : {}) });
  }
}

/** «24 horas antes», «2 días antes», «el inicio de la cita» (aviso previo para cancelar o cambiar en línea). */
export function noticeLabel(minutes: number): string {
  if (minutes <= 0) return 'el inicio de la cita';
  if (minutes % 1440 === 0) return (minutes === 1440 ? '1 día' : `${minutes / 1440} días`) + ' antes';
  if (minutes % 60 === 0) return (minutes === 60 ? '1 hora' : `${minutes / 60} horas`) + ' antes';
  return `${minutes} minutos antes`;
}

/** Fecha local de hoy (YYYY-MM-DD) en una zona IANA. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

/** Suma días a una fecha YYYY-MM-DD (sin zona). */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Etiqueta «lun 14 dic» de una fecha YYYY-MM-DD. */
export function dayLabel(isoDate: string): string {
  const text = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${isoDate}T12:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** «$250.00» o «$250.00 – $280.00» cuando hay precios especiales por profesional. */
export function rangeLabel(min: string | undefined, max: string | undefined, currency: string): string {
  if (min === undefined) return '';
  return max && max !== min ? `${priceLabel(min, currency)} – ${priceLabel(max, currency)}` : priceLabel(min, currency);
}

export function priceLabel(amount: string | undefined, currency: string | undefined): string {
  if (amount === undefined || !currency) return '';
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(Number(amount));
}

/** Carga Cloudflare Turnstile una sola vez y dibuja el widget; `onToken` recibe el token (o '' si expira). */
let turnstileScript: Promise<void> | null = null;
export function renderTurnstile(el: HTMLElement, siteKey: string, onToken: (token: string) => void): void {
  const w = window as unknown as { turnstile?: { render: (el: HTMLElement, opts: object) => void } };
  turnstileScript ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { turnstileScript = null; reject(); };
    document.head.appendChild(s);
  });
  turnstileScript.then(() => w.turnstile?.render(el, {
    sitekey: siteKey, language: 'es', callback: (t: string) => onToken(t), 'expired-callback': () => onToken(''),
  })).catch(() => onToken(''));
}
