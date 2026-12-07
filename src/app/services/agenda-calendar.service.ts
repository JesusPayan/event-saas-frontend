import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { APPOINTMENT_ERRORS, Appointment, NewClient } from './agenda-appointments.service';

/**
 * AGENDA-CALENDAR-01: calendario de EasiAcc Agenda (vista, bloqueos y walk-ins). El servidor decide si un horario
 * está libre; mover una cita usa la reprogramación de `AgendaAppointmentsService`.
 */

export interface HoursInterval { opens_at: string; closes_at: string; }
export type HoursByDate = Record<string, HoursInterval[]>;

export interface CalendarAppointment extends Appointment { resource_ids: number[]; can_move: boolean; }

export interface CalendarBlock {
  id: number; branch_id: number; professional_id: number | null; resource_id: number | null;
  starts_at: string; ends_at: string; date_local: string; start_local: string; end_local: string;
  reason: string | null; created_by: number | null; created_at: string;
}

export interface CalendarProfessional { id: number; display_name: string; color: string; status: string; }
export interface CalendarResource { id: number; name: string; resource_type: string; capacity: number; status: string; }

export interface CalendarView {
  branch_id: number; timezone: string; from: string; to: string; slot_interval_minutes: number; generated_at: string;
  professionals: CalendarProfessional[]; resources: CalendarResource[];
  appointments: CalendarAppointment[]; blocks: CalendarBlock[];
  hours: { branch: HoursByDate; professionals: Record<string, HoursByDate> } | null;
}

export interface BlockPayload {
  branch_id: number; professional_id?: number; resource_id?: number; starts_at: string; ends_at: string; reason?: string;
}

export interface WalkInPayload {
  branch_id: number; service_id: number; variant_id?: number; professional_id?: number; client_id?: number;
  client?: NewClient; notes?: string; status?: 'checked_in' | 'in_progress';
}

export const CALENDAR_ERRORS: Record<string, string> = {
  ...APPOINTMENT_ERRORS,
  slot_unavailable: 'Ese horario no está disponible (fuera de horario, ocupado o bloqueado). Elige otro.',
  block_target_required: 'Elige un profesional o un recurso.',
  block_overlaps_appointments: 'Ese horario tiene citas; muévelas o cancélalas antes de bloquearlo.',
  block_too_long: 'Un bloqueo puede durar como máximo 31 días.',
  block_not_found: 'El bloqueo ya no existe; recarga el calendario.',
  invalid_datetime: 'Revisa la fecha y la hora.',
  resource_not_found: 'El recurso no existe o no es de esta sucursal.',
  invalid_boolean: 'Un dato de la consulta no es válido.',
};

export function calendarErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && CALENDAR_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

// ------------------------------------------------------------------------------------------- horas locales

/** Fecha local (AAAA-MM-DD) y minutos desde medianoche de un instante en la zona IANA `tz`. */
export function zonedParts(iso: string, tz: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/** Instante UTC (ISO con `Z`, sin segundos) de una hora local de `tz`. Corrige el desfase dos veces (cambio de horario). */
export function zonedToUtcIso(date: string, minutes: number, tz: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const wanted = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess).toISOString(), tz);
    const [py, pm, pd] = p.date.split('-').map(Number);
    guess += wanted - Date.UTC(py, pm - 1, pd, Math.floor(p.minutes / 60), p.minutes % 60);
  }
  return new Date(guess).toISOString().replace(/:\d\d\.\d{3}Z$/, ':00Z');
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = lunes … 6 = domingo (misma convención que el backend). */
export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

@Injectable({ providedIn: 'root' })
export class AgendaCalendarService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  view(branchId: number, from: string, to: string, includeCanceled = false): Observable<CalendarView> {
    let params = new HttpParams().set('branch_id', String(branchId)).set('from', from).set('to', to);
    if (includeCanceled) params = params.set('include_canceled', 'true');
    return this.http.get<CalendarView>(`${this.baseUrl}/calendar`, { params });
  }

  createBlock(payload: BlockPayload): Observable<CalendarBlock> {
    return this.http.post<CalendarBlock>(`${this.baseUrl}/blocks`, payload);
  }

  deleteBlock(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/blocks/${id}`);
  }

  walkIn(payload: WalkInPayload, idempotencyKey: string): Observable<Appointment> {
    return this.http.post<Appointment>(`${this.baseUrl}/appointments/walk-in`, payload,
      { headers: { 'Idempotency-Key': idempotencyKey } });
  }
}
