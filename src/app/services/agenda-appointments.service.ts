import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { AVAILABILITY_ERRORS } from './agenda-availability.service';

/**
 * AGENDA-BOOKING-02: citas de EasiAcc Agenda. El servidor reserva en una transacción con bloqueo y recalcula la
 * disponibilidad; el frontend nunca decide si un horario está libre ni calcula precios.
 */

export type AppointmentStatus = 'pending_confirmation' | 'pending_payment' | 'confirmed' | 'checked_in' | 'in_progress'
  | 'completed' | 'canceled' | 'no_show' | 'expired';

export interface AppointmentClient { id: number; name: string; phone: string | null; email: string | null; }

export interface AppointmentHistory {
  event: 'created' | 'status_changed' | 'rescheduled'; from_status: string | null; to_status: string;
  reason: string | null; details: Record<string, unknown> | null; changed_by: number | null; created_at: string;
}

export interface Appointment {
  id: number; branch_id: number; timezone: string; status: AppointmentStatus; start_at: string; end_at: string;
  date_local: string; start_local: string; end_local: string;
  professional: { id: number; display_name: string; color: string };
  client: AppointmentClient | null; service_id: number; variant_id: number | null;
  service_name: string | null; variant_name: string | null; price: string | null; deposit_amount: string | null;
  currency: string | null; duration_minutes: number | null; hold_expires_at: string | null; hold_expired: boolean;
  source: string; series_id?: number | null;
  // Solo en detalle
  notes?: string | null; cancel_reason?: string | null; created_at?: string;
  allowed_transitions?: AppointmentStatus[]; can_reschedule?: boolean;
  resources?: { id: number; name: string; resource_type: string }[]; history?: AppointmentHistory[];
  // AGENDA-PUBLIC-02: reservas en línea guardan la versión de política y aviso que aceptó el cliente.
  consent?: { policy_version_id: number; accepted_at: string } | null;
  // AGENDA-PAYMENTS-01: precio, anticipo, cobrado y saldo (solo en detalle).
  payments?: PaymentSummary;
}

// ------------------------------------------------------------------------------------- AGENDA-PAYMENTS-01: cobros
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'other' | 'mercadopago';
export type ManualPaymentMethod = Exclude<PaymentMethod, 'mercadopago'>;
export type PaymentKind = 'deposit' | 'payment';

export interface PaymentSummary {
  currency: string | null; price: string; deposit_required: string; paid: string; refunded: string; balance: string;
  pending_review: string; deposit_paid: boolean; fully_paid: boolean;
}

export interface PaymentRefund {
  id: number; amount: string; reason: string | null; source: 'manual' | 'mercadopago' | 'provider';
  created_by: number | null; created_at: string;
}

export interface AppointmentPayment {
  id: number; appointment_id: number; kind: PaymentKind; method: PaymentMethod;
  status: 'pending' | 'confirmed' | 'refunded' | 'cancelled'; amount: string; refunded_amount: string; net_amount: string;
  currency: string; reference: string | null; notes: string | null; review_reason: string | null;
  provider_payment_id: string | null; paid_at: string; created_by: number | null; created_at: string;
  cancelled_at: string | null; cancel_reason: string | null; refunds: PaymentRefund[];
}

export interface PaymentLink {
  id: number; appointment_id: number; amount: string; currency: string;
  status: 'open' | 'paid' | 'cancelled' | 'expired'; checkout_url: string | null; live_mode: boolean;
  provider_status: string | null; payment_id: number | null; expires_at: string; paid_at: string | null;
  created_at: string; last_checked_at: string | null;
}

export interface AppointmentPayments {
  summary: PaymentSummary; payments: AppointmentPayment[]; links: PaymentLink[]; online_available: boolean;
}

export interface NewPayment {
  amount: string; method: ManualPaymentMethod; kind?: PaymentKind; reference?: string; notes?: string;
}

export interface PaymentsReportItem extends AppointmentPayment {
  appointment_start_at: string; branch_id: number; service_name: string | null; client_name: string | null;
}

export interface PaymentsReportTotals {
  received: string; refunded: string; net: string; pending_review: string; by_method: Record<string, string>;
}

export interface PaymentsReport {
  from: string; to: string; timezone: string; items: PaymentsReportItem[]; totals: Record<string, PaymentsReportTotals>;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo', card: 'Tarjeta (terminal)', transfer: 'Transferencia', other: 'Otro', mercadopago: 'Mercado Pago (en línea)',
};

export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = { deposit: 'Anticipo', payment: 'Pago' };

export const PAYMENT_STATUS_LABELS: Record<AppointmentPayment['status'], string> = {
  pending: 'Por revisar', confirmed: 'Recibido', refunded: 'Reembolsado', cancelled: 'Anulado',
};

export interface AppointmentList { from: string; to: string; timezone: string; items: Appointment[]; }

// AGENDA-NOTIF-01: avisos a clientes (correo y WhatsApp).
export interface NotificationSettings {
  email_enabled: boolean; remind_24h: boolean; remind_2h: boolean; whatsapp_enabled: boolean;
  extra_message: string | null; email_available: boolean; whatsapp_available: boolean; links_available: boolean;
}
export type NotificationSettingsUpdate = Partial<Pick<NotificationSettings,
  'email_enabled' | 'remind_24h' | 'remind_2h' | 'whatsapp_enabled' | 'extra_message'>>;
export type NotificationEvent =
  'created' | 'confirmed' | 'rescheduled' | 'canceled' | 'hold_expired' | 'reminder_24h' | 'reminder_2h' | 'summary';
export interface AppointmentNotification {
  id: number; event: NotificationEvent; channel: 'email' | 'whatsapp';
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'skipped'; skip_reason: string | null; recipient: string | null;
  subject: string | null; attempts: number; requested_by: number | null; created_at: string; sent_at: string | null;
}
export interface AppointmentNotifications {
  notifications: AppointmentNotification[]; settings: NotificationSettings; whatsapp_opt_in: boolean;
}

export const NOTIFICATION_EVENT_LABELS: Record<NotificationEvent, string> = {
  created: 'Confirmación de la reserva', confirmed: 'Cita confirmada', rescheduled: 'Cambio de horario',
  canceled: 'Cancelación', hold_expired: 'Apartado vencido', reminder_24h: 'Recordatorio 24 h',
  reminder_2h: 'Recordatorio 2 h', summary: 'Datos de la cita (reenvío)',
};
export const NOTIFICATION_STATUS_LABELS: Record<AppointmentNotification['status'], string> = {
  queued: 'En cola', sending: 'Enviando', sent: 'Enviado', failed: 'No se pudo enviar', skipped: 'No se envió',
};
export const NOTIFICATION_SKIP_LABELS: Record<string, string> = {
  no_recipient: 'el cliente no tiene correo o teléfono válido',
  no_consent: 'el cliente no aceptó WhatsApp',
  disabled: 'avisos apagados',
  appointment_changed: 'la cita cambió',
  appointment_past: 'la cita ya pasó',
  already_informed: 'ya se le informó',
};

export interface AppointmentQuery {
  from?: string | null; to?: string | null; branchId?: number | null; professionalId?: number | null;
  clientId?: number | null; statuses?: string[]; serviceId?: number | null; q?: string | null;
}

export interface NewClient { first_name: string; last_name?: string; phone?: string; email?: string; }

export interface CreateAppointment {
  branch_id: number; service_id: number; variant_id?: number; professional_id?: number; start_at: string;
  client_id?: number; client?: NewClient; notes?: string;
  status?: 'confirmed' | 'pending_confirmation' | 'pending_payment'; hold_minutes?: number;
}

export type SeriesFrequency = 'weekly' | 'biweekly' | 'monthly';

export const FREQUENCY_LABELS: Record<SeriesFrequency, string> = {
  weekly: 'Cada semana', biweekly: 'Cada 2 semanas', monthly: 'Cada mes',
};

/** AGENDA-CALENDAR-02: serie de citas recurrentes (misma hora local de la sucursal). */
export interface CreateSeries extends Omit<CreateAppointment, 'hold_minutes' | 'status'> {
  status?: 'confirmed' | 'pending_confirmation';
  recurrence: { frequency: SeriesFrequency; count: number };
  skip_unavailable?: boolean;
}

export interface SeriesOccurrence {
  start_at: string; date_local: string; start_local: string; available: boolean;
  professional?: { id: number; display_name: string }; reason?: string;
}

export interface SeriesPreview {
  branch_id: number; timezone: string; frequency: SeriesFrequency; count: number; available_count: number;
  occurrences: SeriesOccurrence[];
}

export interface AppointmentSeries {
  id: number; branch_id: number; client_id: number | null; frequency: SeriesFrequency; occurrences: number;
  first_date: string; local_time: string; created_by: number | null; created_at: string; appointments: Appointment[];
  skipped?: SeriesOccurrence[]; canceled_ids?: number[];
}

export interface ClientProfile {
  client: {
    id: number; first_name: string; last_name: string | null; name: string; phone: string | null;
    whatsapp: string | null; email: string | null; notes: string | null; status: string; created_at: string | null;
  };
  stats: {
    total: number; visits: number; completed: number; no_show: number; canceled: number; upcoming: number;
    first_visit_at: string | null; last_visit_at: string | null; spent_by_currency: Record<string, string>;
    favorite_service: { name: string; count: number } | null;
    favorite_professional: { id: number; display_name: string | null; count: number } | null;
  };
  next_appointment: Appointment | null; appointments: Appointment[]; appointments_truncated: boolean;
}

export interface ClientUpdate {
  first_name?: string; last_name?: string | null; phone?: string | null; whatsapp?: string | null;
  email?: string | null; notes?: string | null;
}

export interface ReschedulePayload { start_at: string; professional_id?: number; reason?: string; }

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending_confirmation: 'Por confirmar',
  pending_payment: 'Apartada (pago pendiente)',
  confirmed: 'Confirmada',
  checked_in: 'Cliente llegó',
  in_progress: 'En curso',
  completed: 'Completada',
  canceled: 'Cancelada',
  no_show: 'No se presentó',
  expired: 'Apartado vencido',
};

/** Texto del botón para pasar a cada estado (la lista de transiciones permitidas la da el servidor). */
export const TRANSITION_ACTIONS: Partial<Record<AppointmentStatus, string>> = {
  confirmed: 'Confirmar',
  checked_in: 'Registrar llegada',
  in_progress: 'Iniciar',
  completed: 'Marcar completada',
  no_show: 'No se presentó',
};

export const STATUS_BADGES: Record<AppointmentStatus, string> = {
  pending_confirmation: 'bg-amber-100 text-amber-800',
  pending_payment: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-blue-100 text-blue-800',
  checked_in: 'bg-indigo-100 text-indigo-800',
  in_progress: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-emerald-100 text-emerald-800',
  canceled: 'bg-slate-200 text-slate-700',
  no_show: 'bg-rose-100 text-rose-800',
  expired: 'bg-slate-200 text-slate-700',
};

export const HISTORY_EVENTS: Record<AppointmentHistory['event'], string> = {
  created: 'Creada',
  status_changed: 'Cambio de estado',
  rescheduled: 'Reprogramada',
};

export const APPOINTMENT_ERRORS: Record<string, string> = {
  ...AVAILABILITY_ERRORS,
  slot_unavailable: 'Ese horario ya no está disponible (alguien más lo reservó). Elige otro.',
  booking_busy_retry: 'Hay muchas reservas al mismo tiempo; inténtalo de nuevo en unos segundos.',
  start_at_required: 'Elige un horario.',
  invalid_start_at: 'El horario no es válido; elígelo de la disponibilidad.',
  client_required: 'Elige un cliente existente o captura uno nuevo.',
  client_not_found: 'El cliente no existe o no está activo.',
  client_contact_required: 'Captura el teléfono o el correo del cliente nuevo.',
  invalid_email: 'El correo no es válido.',
  invalid_phone: 'El teléfono no es válido.',
  invalid_status: 'Estado no válido.',
  hold_requires_pending_payment: 'El tiempo de apartado solo aplica a citas apartadas con pago pendiente.',
  invalid_transition: 'Ese cambio de estado no está permitido; recarga la cita.',
  too_early: 'Solo se puede marcar después de la hora de inicio.',
  hold_expired: 'El apartado ya venció; la cita no se puede confirmar ni reprogramar.',
  use_cancel_endpoint: 'Usa «Cancelar cita» e indica el motivo.',
  appointment_not_found: 'La cita no existe o no pertenece a tu empresa.',
  invalid_date_range: 'Revisa el rango de fechas.',
  date_range_too_long: 'Consulta como máximo 62 días.',
  required_field: 'Falta un dato obligatorio.',
  invalid_field: 'Un dato no es válido.',
  invalid_fields: 'La solicitud tiene datos no permitidos.',
  invalid_idempotency_key: 'No se pudo enviar la solicitud; recarga la página.',
  idempotency_key_conflict: 'La solicitud ya se registró con otros datos; recarga la página.',
  idempotency_retry_required: 'La reserva se está procesando; espera unos segundos y revisa la lista de citas.',
  invalid_frequency: 'Elige cada cuánto se repite.',
  invalid_number: 'Revisa el número capturado.',
  invalid_boolean: 'Un dato no es válido.',
  series_unavailable: 'Algunas fechas de la serie no están libres; revisa la vista previa o permite omitirlas.',
  series_too_long: 'La serie no puede pasar de un año.',
  series_not_found: 'La serie no existe o no pertenece a tu empresa.',
  nothing_to_cancel: 'La serie no tiene citas futuras que se puedan cancelar.',
  // AGENDA-PAYMENTS-01
  invalid_amount: 'Captura un importe mayor a cero con hasta 2 decimales.',
  invalid_payment_method: 'Elige cómo se pagó.',
  invalid_payment_kind: 'Elige si es anticipo o pago.',
  invalid_datetime: 'La fecha del pago no es válida.',
  payment_exceeds_balance: 'El importe es mayor que el saldo pendiente de la cita.',
  appointment_expired: 'La cita venció; no se pueden registrar cobros.',
  payment_not_found: 'El cobro no existe o no pertenece a esta cita.',
  payment_not_cancellable: 'Solo se puede anular un cobro manual recibido y sin reembolsos.',
  online_payment_not_cancellable: 'Un pago en línea no se anula: reembólsalo.',
  payment_not_refundable: 'Solo se pueden reembolsar cobros recibidos.',
  refund_exceeds_payment: 'El reembolso es mayor que lo que queda por reembolsar de ese cobro.',
  online_refund_unavailable: 'El reembolso en línea no está disponible: hazlo desde tu cuenta de Mercado Pago y luego usa «Revisar en Mercado Pago».',
  payment_link_not_found: 'El enlace de pago no existe.',
  not_connected: 'Tu cuenta de Mercado Pago no está conectada.',
  payment_connection_invalid: 'La conexión con Mercado Pago dejó de ser válida; vuelve a conectarla en Cobros en línea.',
  payment_provider_rejected: 'Mercado Pago rechazó la operación.',
  payment_provider_unavailable: 'Mercado Pago no responde; inténtalo en unos minutos.',
  payment_not_found_at_provider: 'Mercado Pago no encontró ese pago.',
  branch_not_found: 'La sucursal no existe.',
  invalid_date: 'La fecha no es válida.',
  // AGENDA-NOTIF-01
  whatsapp_unavailable: 'WhatsApp todavía no está disponible en EasiAcc Agenda.',
  appointment_not_active: 'Solo se reenvían los datos de citas vigentes y futuras.',
  notifications_disabled: 'Los avisos a clientes están apagados; actívalos en «Avisos a clientes».',
  resend_limit_reached: 'Ya se reenviaron los datos 3 veces hoy.',
  field_too_long: 'El texto es demasiado largo.',
  // AGENDA-DASH-01
  professional_not_found: 'El profesional no existe.',
  export_too_large: 'Hay demasiadas filas para exportar (máximo 5,000); acorta el periodo.',
};

// ------------------------------------------------------------------------------- AGENDA-WAITLIST-01: lista de espera
export type WaitlistStatus = 'waiting' | 'booked' | 'canceled' | 'expired';

export const WAITLIST_STATUS_LABELS: Record<WaitlistStatus, string> = {
  waiting: 'En espera', booked: 'Agendada', canceled: 'Retirada', expired: 'Vencida',
};

export const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export interface WaitlistEntry {
  id: number; status: WaitlistStatus;
  branch: { id: number; name: string; timezone: string };
  service: { id: number; name: string } | null; variant: { id: number; name: string } | null;
  professional: { id: number; display_name: string } | null; client: AppointmentClient | null;
  date_from: string; date_to: string; time_from: string | null; time_to: string | null; weekdays: number[] | null;
  notes: string | null; appointment_id: number | null; contacted_at: string | null; close_reason: string | null;
  closed_at: string | null; created_at: string;
}

export interface WaitlistWindow {
  date_from: string; date_to: string; time_from?: string | null; time_to?: string | null; weekdays?: number[] | null;
  notes?: string | null; professional_id?: number | null;
}

export interface NewWaitlistEntry extends WaitlistWindow {
  branch_id: number; service_id: number; variant_id?: number | null;
  client_id?: number; client?: { first_name: string; last_name?: string; phone?: string; email?: string };
}

export interface WaitlistSlot {
  start_at: string; start_local: string;
  professionals: { id: number; display_name: string; color: string; duration_minutes: number; end_local: string }[];
}

export interface WaitlistMatches {
  entry_id: number; timezone: string; from: string; to?: string; more?: boolean;
  days: { date: string; slots: WaitlistSlot[] }[];
}

export interface WaitlistCandidates { appointment_id: number; slot_free: boolean; items: WaitlistEntry[]; }

export const WAITLIST_ERRORS: Record<string, string> = {
  waitlist_entry_not_found: 'La entrada no existe o no pertenece a tu empresa.',
  waitlist_entry_closed: 'La entrada ya no está en espera; recarga la lista.',
  waitlist_duplicate: 'Ese cliente ya está en espera de este servicio en esta sucursal.',
  waitlist_limit_reached: 'El cliente ya tiene 10 entradas en espera.',
  outside_waitlist_window: 'El horario está fuera de las fechas u horas que pidió el cliente.',
  professional_mismatch: 'El cliente pidió otro profesional.',
  professional_not_eligible: 'Ese profesional no ofrece el servicio en la sucursal.',
  invalid_range: 'La fecha final debe ser igual o posterior a la inicial.',
  range_too_long: 'El rango puede ser de hasta 90 días.',
  date_in_past: 'El rango ya terminó; elige fechas futuras.',
  invalid_time: 'Usa horas en formato 24 h (HH:MM).',
  invalid_time_range: 'La hora final debe ser posterior a la inicial.',
  invalid_weekdays: 'Elige al menos un día.',
  invalid_date: 'Fecha no válida.',
};

export function appointmentErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && (APPOINTMENT_ERRORS[code] ?? WAITLIST_ERRORS[code])) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class AgendaAppointmentsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  list(q: AppointmentQuery = {}): Observable<AppointmentList> {
    let params = new HttpParams();
    if (q.from) params = params.set('from', q.from);
    if (q.to) params = params.set('to', q.to);
    if (q.branchId) params = params.set('branch_id', String(q.branchId));
    if (q.professionalId) params = params.set('professional_id', String(q.professionalId));
    if (q.clientId) params = params.set('client_id', String(q.clientId));
    if (q.statuses?.length) params = params.set('status', q.statuses.join(','));
    if (q.serviceId) params = params.set('service_id', String(q.serviceId));
    if (q.q?.trim()) params = params.set('q', q.q.trim());
    return this.http.get<AppointmentList>(`${this.baseUrl}/appointments`, { params });
  }

  get(id: number): Observable<Appointment> {
    return this.http.get<Appointment>(`${this.baseUrl}/appointments/${id}`);
  }

  /** La llave de idempotencia evita una segunda cita si la misma solicitud se reenvía (doble clic, red lenta). */
  create(payload: CreateAppointment, idempotencyKey: string): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.baseUrl}/appointments`, payload,
      { headers: { 'Idempotency-Key': idempotencyKey } });
  }

  changeStatus(id: number, status: AppointmentStatus, reason?: string): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.baseUrl}/appointments/${id}/status`,
      reason ? { status, reason } : { status });
  }

  cancel(id: number, reason: string): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.baseUrl}/appointments/${id}/cancel`, { reason });
  }

  reschedule(id: number, payload: ReschedulePayload): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.baseUrl}/appointments/${id}/reschedule`, payload);
  }

  searchClients(q: string): Observable<AppointmentClient[]> {
    return this.http.get<{ items: AppointmentClient[] }>(`${this.baseUrl}/clients`, { params: { q } })
      .pipe(map(r => r.items));
  }

  // ------------------------------------------------------------------------- AGENDA-CALENDAR-02

  previewSeries(payload: CreateSeries): Observable<SeriesPreview> {
    return this.http.post<SeriesPreview>(`${this.baseUrl}/appointments/recurring/preview`, payload);
  }

  createSeries(payload: CreateSeries, idempotencyKey: string): Observable<AppointmentSeries> {
    return this.http.post<AppointmentSeries>(`${this.baseUrl}/appointments/recurring`, payload,
      { headers: { 'Idempotency-Key': idempotencyKey } });
  }

  getSeries(id: number): Observable<AppointmentSeries> {
    return this.http.get<AppointmentSeries>(`${this.baseUrl}/series/${id}`);
  }

  cancelSeries(id: number, reason: string): Observable<AppointmentSeries> {
    return this.http.post<AppointmentSeries>(`${this.baseUrl}/series/${id}/cancel`, { reason });
  }

  clientProfile(id: number): Observable<ClientProfile> {
    return this.http.get<ClientProfile>(`${this.baseUrl}/clients/${id}`);
  }

  updateClient(id: number, payload: ClientUpdate): Observable<ClientProfile> {
    return this.http.patch<ClientProfile>(`${this.baseUrl}/clients/${id}`, payload);
  }

  /** Archivos .ics: se descargan con la sesión (token y empresa), no con un enlace público. */
  appointmentIcs(id: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/appointments/${id}/ics`, { responseType: 'blob' });
  }

  payments(appointmentId: number): Observable<AppointmentPayments> {
    return this.http.get<AppointmentPayments>(`${this.baseUrl}/appointments/${appointmentId}/payments`);
  }

  recordPayment(appointmentId: number, payload: NewPayment): Observable<AppointmentPayment> {
    return this.http.post<AppointmentPayment>(`${this.baseUrl}/appointments/${appointmentId}/payments`, payload);
  }

  cancelPayment(appointmentId: number, paymentId: number, reason: string): Observable<AppointmentPayment> {
    return this.http.post<AppointmentPayment>(
      `${this.baseUrl}/appointments/${appointmentId}/payments/${paymentId}/cancel`, { reason });
  }

  refundPayment(appointmentId: number, paymentId: number, reason: string, amount?: string): Observable<AppointmentPayment> {
    return this.http.post<AppointmentPayment>(`${this.baseUrl}/appointments/${appointmentId}/payments/${paymentId}/refund`,
      amount ? { amount, reason } : { reason });
  }

  syncPaymentLink(linkId: number): Observable<PaymentLink> {
    return this.http.post<PaymentLink>(`${this.baseUrl}/payment-links/${linkId}/sync`, {});
  }

  paymentsReport(from: string, to: string, branchId?: number | null, method?: string | null): Observable<PaymentsReport> {
    let params = new HttpParams().set('from', from).set('to', to);
    if (branchId) params = params.set('branch_id', String(branchId));
    if (method) params = params.set('method', method);
    return this.http.get<PaymentsReport>(`${this.baseUrl}/payments`, { params });
  }

  // AGENDA-NOTIF-01
  notificationSettings(): Observable<NotificationSettings> {
    return this.http.get<NotificationSettings>(`${this.baseUrl}/notification-settings`);
  }

  updateNotificationSettings(payload: NotificationSettingsUpdate): Observable<NotificationSettings> {
    return this.http.patch<NotificationSettings>(`${this.baseUrl}/notification-settings`, payload);
  }

  notifications(appointmentId: number): Observable<AppointmentNotifications> {
    return this.http.get<AppointmentNotifications>(`${this.baseUrl}/appointments/${appointmentId}/notifications`);
  }

  resendNotification(appointmentId: number): Observable<{ notifications: AppointmentNotification[] }> {
    return this.http.post<{ notifications: AppointmentNotification[] }>(
      `${this.baseUrl}/appointments/${appointmentId}/notifications/resend`, {});
  }

  // AGENDA-WAITLIST-01: lista de espera (el servidor calcula qué horarios encajan y agenda con el mismo motor).
  waitlist(status: WaitlistStatus | 'all' = 'waiting', filters: { branchId?: number | null; q?: string } = {}):
    Observable<{ items: WaitlistEntry[]; truncated: boolean }> {
    let params = new HttpParams().set('status', status);
    if (filters.branchId) params = params.set('branch_id', String(filters.branchId));
    if (filters.q?.trim()) params = params.set('q', filters.q.trim());
    return this.http.get<{ items: WaitlistEntry[]; truncated: boolean }>(`${this.baseUrl}/waitlist`, { params });
  }

  addToWaitlist(payload: NewWaitlistEntry): Observable<WaitlistEntry> {
    return this.http.post<WaitlistEntry>(`${this.baseUrl}/waitlist`, payload);
  }

  updateWaitlist(id: number, payload: Partial<WaitlistWindow>): Observable<WaitlistEntry> {
    return this.http.patch<WaitlistEntry>(`${this.baseUrl}/waitlist/${id}`, payload);
  }

  waitlistContacted(id: number): Observable<WaitlistEntry> {
    return this.http.post<WaitlistEntry>(`${this.baseUrl}/waitlist/${id}/contacted`, {});
  }

  cancelWaitlist(id: number, reason: string): Observable<WaitlistEntry> {
    return this.http.post<WaitlistEntry>(`${this.baseUrl}/waitlist/${id}/cancel`, { reason });
  }

  waitlistMatches(id: number, from?: string): Observable<WaitlistMatches> {
    const params = from ? new HttpParams().set('from', from) : undefined;
    return this.http.get<WaitlistMatches>(`${this.baseUrl}/waitlist/${id}/matches`, { params });
  }

  bookFromWaitlist(id: number, payload: { start_at: string; professional_id?: number }, idempotencyKey: string):
    Observable<{ entry: WaitlistEntry; appointment: Appointment }> {
    return this.http.post<{ entry: WaitlistEntry; appointment: Appointment }>(`${this.baseUrl}/waitlist/${id}/book`,
      payload, { headers: { 'Idempotency-Key': idempotencyKey } });
  }

  waitlistCandidates(appointmentId: number): Observable<WaitlistCandidates> {
    return this.http.get<WaitlistCandidates>(`${this.baseUrl}/appointments/${appointmentId}/waitlist-candidates`);
  }

  calendarIcs(branchId: number, from: string, to: string, professionalId?: number | null): Observable<Blob> {
    let params = new HttpParams().set('branch_id', String(branchId)).set('from', from).set('to', to);
    if (professionalId) params = params.set('professional_id', String(professionalId));
    return this.http.get(`${this.baseUrl}/calendar.ics`, { params, responseType: 'blob' });
  }
}

/** Guarda un archivo descargado con la sesión (crea un enlace temporal). */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
