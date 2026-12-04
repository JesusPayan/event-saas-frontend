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
  source: string;
  // Solo en detalle
  notes?: string | null; cancel_reason?: string | null; created_at?: string;
  allowed_transitions?: AppointmentStatus[]; can_reschedule?: boolean;
  resources?: { id: number; name: string; resource_type: string }[]; history?: AppointmentHistory[];
}

export interface AppointmentList { from: string; to: string; timezone: string; items: Appointment[]; }

export interface AppointmentQuery {
  from?: string | null; to?: string | null; branchId?: number | null; professionalId?: number | null;
  clientId?: number | null; statuses?: string[];
}

export interface NewClient { first_name: string; last_name?: string; phone?: string; email?: string; }

export interface CreateAppointment {
  branch_id: number; service_id: number; variant_id?: number; professional_id?: number; start_at: string;
  client_id?: number; client?: NewClient; notes?: string;
  status?: 'confirmed' | 'pending_confirmation' | 'pending_payment'; hold_minutes?: number;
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
};

export function appointmentErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && APPOINTMENT_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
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
}
