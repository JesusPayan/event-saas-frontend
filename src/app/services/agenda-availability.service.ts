import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { CATALOG_ERRORS, Currency } from './agenda-catalog.service';

/** AGENDA-BOOKING-01: motor de disponibilidad y reglas de reserva de EasiAcc Agenda. El servidor calcula todo. */

export interface BookingSettings { slot_interval_minutes: number; min_advance_minutes: number; max_advance_days: number; }

export interface SlotProfessional {
  id: number; display_name: string; color: string; duration_minutes: number; end_at: string; end_local: string;
  price: string; deposit_amount: string; spots_left: number;
}

export interface AvailabilitySlot { start_at: string; start_local: string; professionals: SlotProfessional[]; }

export interface AvailabilityDay { date: string; weekday: number; reason: string | null; slots: AvailabilitySlot[]; }

export interface Availability {
  branch_id: number; timezone: string; service_id: number; variant_id: number | null; professional_id: number | null;
  currency: Currency; slot_interval_minutes: number; buffer_before_minutes: number; buffer_after_minutes: number;
  apply_policy: boolean; online_only: boolean; eligible_professionals: number; generated_at: string; days: AvailabilityDay[];
}

export interface AvailabilityQuery {
  branchId: number; serviceId: number; variantId?: number | null; professionalId?: number | null;
  from?: string | null; days?: number; applyPolicy?: boolean; onlineOnly?: boolean;
}

export const DAY_REASON_LABELS: Record<string, string> = {
  weekly_closed: 'La sucursal no abre ese día.',
  exception_closed: 'La sucursal está cerrada (día especial).',
  branch_inactive: 'La sucursal está desactivada.',
  no_eligible_professionals: 'Ningún profesional activo de esta sucursal realiza el servicio.',
  no_professionals_working: 'Ningún profesional trabaja ese día (horario o ausencias).',
  outside_booking_window: 'Fuera de las reglas de reserva (anticipación mínima o días máximos) o ya pasó.',
  fully_booked: 'Todo ocupado.',
  resources_unavailable: 'No hay recursos libres (sillas, cabinas, salas…) para el servicio.',
};

export const AVAILABILITY_ERRORS: Record<string, string> = {
  ...CATALOG_ERRORS,
  branch_id_required: 'Elige una sucursal.',
  service_id_required: 'Elige un servicio.',
  invalid_id: 'Un dato de la consulta no es válido.',
  invalid_boolean: 'Un dato de la consulta no es válido.',
  invalid_days: 'Consulta de 1 a 14 días.',
  service_inactive: 'El servicio está desactivado.',
  service_not_offered_in_branch: 'El servicio no se ofrece en esa sucursal.',
  service_not_bookable_online: 'El servicio no acepta reservas en línea.',
  variant_inactive: 'La variante está desactivada.',
  professional_not_eligible: 'Ese profesional no realiza el servicio en esa sucursal o está desactivado.',
};

export function availabilityErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && AVAILABILITY_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class AgendaAvailabilityService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  availability(q: AvailabilityQuery): Observable<Availability> {
    let params = new HttpParams().set('branch_id', String(q.branchId)).set('service_id', String(q.serviceId))
      .set('days', String(q.days ?? 1));
    if (q.variantId) params = params.set('variant_id', String(q.variantId));
    if (q.professionalId) params = params.set('professional_id', String(q.professionalId));
    if (q.from) params = params.set('from', q.from);
    if (q.applyPolicy === false) params = params.set('apply_policy', 'false');
    if (q.onlineOnly) params = params.set('online_only', 'true');
    return this.http.get<Availability>(`${this.baseUrl}/availability`, { params });
  }

  getBookingSettings(): Observable<BookingSettings> {
    return this.http.get<BookingSettings>(`${this.baseUrl}/settings/booking`);
  }

  saveBookingSettings(payload: Partial<BookingSettings>): Observable<BookingSettings> {
    return this.http.put<BookingSettings>(`${this.baseUrl}/settings/booking`, payload);
  }
}
