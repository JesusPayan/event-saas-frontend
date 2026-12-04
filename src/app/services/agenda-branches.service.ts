import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

/** AGENDA-CORE-02: sucursales, horarios, excepciones y recursos de EasiAcc Agenda. El servidor valida todo. */

export type RecordStatus = 'active' | 'inactive';
export type ResourceType = 'room' | 'chair' | 'station' | 'equipment' | 'other';
export type ExceptionKind = 'closed' | 'special_hours';

export interface ScheduleInterval { weekday: number; opens_at: string; closes_at: string; }

export interface AgendaBranch {
  id: number;
  name: string;
  slug: string;
  status: RecordStatus;
  timezone: string;
  phone: string | null;
  email: string | null;
  address_line: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  schedule?: ScheduleInterval[];
}

export type AgendaBranchInput = Partial<Omit<AgendaBranch, 'id' | 'created_at' | 'updated_at' | 'schedule'>>;

export interface ScheduleException {
  id: number;
  branch_id: number;
  starts_on: string;
  ends_on: string;
  kind: ExceptionKind;
  opens_at: string | null;
  closes_at: string | null;
  reason: string | null;
  created_at: string;
}

export interface ScheduleExceptionInput {
  starts_on: string;
  ends_on?: string;
  kind: ExceptionKind;
  opens_at?: string;
  closes_at?: string;
  reason?: string;
}

export interface BranchHoursDay {
  date: string;
  weekday: number;
  open: boolean;
  source: 'weekly' | 'weekly_closed' | 'exception_closed' | 'exception_special_hours' | 'branch_inactive';
  intervals: { opens_at: string; closes_at: string }[];
  exception_id: number | null;
  reason: string | null;
}

export interface BranchHours { branch_id: number; timezone: string; days: BranchHoursDay[]; }

export interface AgendaResource {
  id: number;
  branch_id: number;
  name: string;
  resource_type: ResourceType;
  capacity: number;
  status: RecordStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type AgendaResourceInput = Partial<Pick<AgendaResource, 'branch_id' | 'name' | 'resource_type' | 'capacity' | 'status' | 'notes'>>;

export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  room: 'Sala o cabina', chair: 'Silla', station: 'Estación', equipment: 'Equipo', other: 'Otro',
};

/** Zonas sugeridas (el servidor acepta cualquier zona IANA válida). */
export const TIMEZONES: { value: string; label: string }[] = [
  { value: 'America/Mexico_City', label: 'Centro (Ciudad de México, Guadalajara, Monterrey)' },
  { value: 'America/Mazatlan', label: 'Pacífico (Sinaloa, Nayarit, Baja California Sur)' },
  { value: 'America/Hermosillo', label: 'Sonora' },
  { value: 'America/Tijuana', label: 'Noroeste (Baja California)' },
  { value: 'America/Cancun', label: 'Sureste (Quintana Roo)' },
  { value: 'America/Chihuahua', label: 'Chihuahua' },
  { value: 'America/Ciudad_Juarez', label: 'Ciudad Juárez' },
  { value: 'America/Matamoros', label: 'Frontera norte (Matamoros)' },
];

export const BRANCH_ERRORS: Record<string, string> = {
  required_field: 'Completa los campos obligatorios.',
  field_too_long: 'Un campo excede la longitud permitida.',
  invalid_field: 'Un campo tiene un formato no válido.',
  invalid_fields: 'La solicitud contiene datos no válidos.',
  invalid_timezone: 'Elige una zona horaria válida.',
  invalid_email: 'El correo no es válido.',
  invalid_phone: 'El teléfono solo puede llevar números, espacios, +, guiones y paréntesis (7 a 30).',
  invalid_postal_code: 'El código postal no es válido.',
  invalid_country: 'El país debe ser un código de 2 letras (MX).',
  invalid_coordinates: 'Captura latitud y longitud juntas y dentro de rango.',
  invalid_slug: 'El identificador solo admite minúsculas, números y guiones.',
  invalid_status: 'Estado no válido.',
  branch_name_taken: 'Ya existe una sucursal con ese nombre.',
  slug_taken: 'Ese identificador ya lo usa otra sucursal.',
  branch_not_found: 'La sucursal no existe o no pertenece a tu empresa.',
  branch_inactive: 'La sucursal está desactivada.',
  invalid_time: 'Usa el formato de 24 horas HH:MM.',
  invalid_weekday: 'Día no válido.',
  invalid_interval: 'La hora de cierre debe ser posterior a la de apertura (sin cruzar la medianoche).',
  overlapping_intervals: 'Hay horarios que se traslapan en el mismo día.',
  too_many_intervals: 'Máximo 6 horarios por día.',
  invalid_date: 'Fecha no válida.',
  invalid_date_range: 'La fecha final debe ser igual o posterior a la inicial.',
  date_range_too_long: 'Una excepción puede abarcar hasta 366 días.',
  invalid_kind: 'Tipo de excepción no válido.',
  hours_not_allowed: 'Un día cerrado no lleva horario.',
  exception_in_past: 'La excepción no puede terminar antes de hoy.',
  exception_overlap: 'Ya hay una excepción en esas fechas.',
  exception_not_found: 'La excepción ya no existe.',
  invalid_days: 'Rango de días no válido.',
  resource_not_found: 'El recurso no existe o no pertenece a tu empresa.',
  resource_name_taken: 'Ya hay un recurso con ese nombre en la sucursal.',
  invalid_resource_type: 'Tipo de recurso no válido.',
  invalid_capacity: 'La capacidad debe estar entre 1 y 100.',
  branch_change_not_allowed: 'Un recurso no puede cambiar de sucursal.',
  invalid_branch_id: 'Sucursal no válida.',
  billing_entitlement_denied: 'Tu plan de EasiAcc Agenda no permite más sucursales activas.',
  app_access_denied: 'Tu empresa no tiene acceso a EasiAcc Agenda.',
  forbidden: 'No tienes permiso para esta acción.',
};

export function branchErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && BRANCH_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class AgendaBranchesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  listBranches(includeInactive = false): Observable<AgendaBranch[]> {
    const params = includeInactive ? new HttpParams().set('include_inactive', 'true') : undefined;
    return this.http.get<{ items: AgendaBranch[] }>(`${this.baseUrl}/branches`, { params }).pipe(map(r => r.items));
  }

  getBranch(id: number): Observable<AgendaBranch> {
    return this.http.get<AgendaBranch>(`${this.baseUrl}/branches/${id}`);
  }

  createBranch(payload: AgendaBranchInput): Observable<AgendaBranch> {
    return this.http.post<AgendaBranch>(`${this.baseUrl}/branches`, payload);
  }

  updateBranch(id: number, payload: AgendaBranchInput): Observable<AgendaBranch> {
    return this.http.patch<AgendaBranch>(`${this.baseUrl}/branches/${id}`, payload);
  }

  setSchedule(id: number, intervals: ScheduleInterval[]): Observable<ScheduleInterval[]> {
    return this.http.put<{ intervals: ScheduleInterval[] }>(`${this.baseUrl}/branches/${id}/schedule`, { intervals })
      .pipe(map(r => r.intervals));
  }

  hours(id: number, from?: string, days = 14): Observable<BranchHours> {
    let params = new HttpParams().set('days', String(days));
    if (from) params = params.set('from', from);
    return this.http.get<BranchHours>(`${this.baseUrl}/branches/${id}/hours`, { params });
  }

  listExceptions(id: number, from?: string): Observable<ScheduleException[]> {
    const params = from ? new HttpParams().set('from', from) : undefined;
    return this.http.get<{ items: ScheduleException[] }>(`${this.baseUrl}/branches/${id}/exceptions`, { params })
      .pipe(map(r => r.items));
  }

  createException(id: number, payload: ScheduleExceptionInput): Observable<ScheduleException> {
    return this.http.post<ScheduleException>(`${this.baseUrl}/branches/${id}/exceptions`, payload);
  }

  deleteException(id: number, exceptionId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/branches/${id}/exceptions/${exceptionId}`);
  }

  listResources(branchId?: number | null, includeInactive = false): Observable<AgendaResource[]> {
    let params = new HttpParams();
    if (branchId) params = params.set('branch_id', String(branchId));
    if (includeInactive) params = params.set('include_inactive', 'true');
    return this.http.get<{ items: AgendaResource[] }>(`${this.baseUrl}/resources`, { params }).pipe(map(r => r.items));
  }

  createResource(payload: AgendaResourceInput): Observable<AgendaResource> {
    return this.http.post<AgendaResource>(`${this.baseUrl}/resources`, payload);
  }

  updateResource(id: number, payload: AgendaResourceInput): Observable<AgendaResource> {
    return this.http.patch<AgendaResource>(`${this.baseUrl}/resources/${id}`, payload);
  }
}
