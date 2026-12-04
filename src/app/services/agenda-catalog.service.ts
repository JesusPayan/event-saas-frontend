import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { BRANCH_ERRORS, RecordStatus, ResourceType } from './agenda-branches.service';

/** AGENDA-CATALOG-01: servicios y profesionales de EasiAcc Agenda. El servidor valida todo. */

export type Currency = 'MXN' | 'USD';
export type DepositType = 'none' | 'fixed' | 'percent';
export type TimeOffKind = 'vacation' | 'sick' | 'personal' | 'training' | 'other';

export interface ServiceCategory { id: number; name: string; sort_order: number; service_count?: number; }

export interface ServiceVariant {
  id?: number;
  name: string;
  duration_minutes: number;
  price: string;
  deposit_amount?: string;
  status: RecordStatus;
  sort_order?: number;
}

export interface ResourceRequirement { resource_type: ResourceType; quantity: number; }

export interface AgendaServiceItem {
  id: number;
  name: string;
  description: string | null;
  category_id: number | null;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  price: string;
  currency: Currency;
  deposit_type: DepositType;
  deposit_value: string;
  deposit_amount: string;
  max_clients: number;
  online_booking: boolean;
  status: RecordStatus;
  sort_order: number;
  branch_ids: number[];
  resources?: ResourceRequirement[];
  variants?: ServiceVariant[];
  professional_ids?: number[];
}

export interface AgendaServiceInput {
  name?: string; description?: string | null; category_id?: number | null; duration_minutes?: number;
  buffer_before_minutes?: number; buffer_after_minutes?: number; price?: string; currency?: Currency;
  deposit_type?: DepositType; deposit_value?: string; max_clients?: number; online_booking?: boolean;
  status?: RecordStatus; branch_ids?: number[]; resources?: ResourceRequirement[]; variants?: ServiceVariant[];
}

export interface ProfessionalService { service_id: number; custom_price: string | null; custom_duration_minutes: number | null; }

export interface ProfessionalInterval { branch_id: number; weekday: number; opens_at: string; closes_at: string; }

export interface AgendaProfessional {
  id: number;
  display_name: string;
  user_id: number | null;
  email: string | null;
  phone: string | null;
  bio: string | null;
  color: string;
  online_booking: boolean;
  status: RecordStatus;
  sort_order: number;
  branch_ids: number[];
  services?: ProfessionalService[];
  schedule?: ProfessionalInterval[];
}

export interface AgendaProfessionalInput {
  display_name?: string; user_id?: number | null; email?: string | null; phone?: string | null; bio?: string | null;
  color?: string; online_booking?: boolean; status?: RecordStatus; branch_ids?: number[]; services?: ProfessionalService[];
}

export interface TimeOff {
  id: number; professional_id: number; kind: TimeOffKind; starts_on: string; ends_on: string;
  starts_time: string | null; ends_time: string | null; all_day: boolean; reason: string | null;
}

export interface TimeOffInput {
  kind: TimeOffKind; starts_on: string; ends_on?: string; starts_time?: string; ends_time?: string; reason?: string;
}

export interface ProfessionalHoursDay {
  date: string; weekday: number; open: boolean; reason: string;
  intervals: { opens_at: string; closes_at: string }[]; time_off_ids: number[];
}

export interface ProfessionalHours { professional_id: number; branch_id: number; timezone: string; days: ProfessionalHoursDay[]; }

export const DEPOSIT_LABELS: Record<DepositType, string> = {
  none: 'Sin anticipo', fixed: 'Monto fijo', percent: 'Porcentaje del precio',
};

export const TIME_OFF_LABELS: Record<TimeOffKind, string> = {
  vacation: 'Vacaciones', sick: 'Incapacidad', personal: 'Asunto personal', training: 'Capacitación', other: 'Otro',
};

export const HOURS_REASON_LABELS: Record<string, string> = {
  available: 'Disponible', partial_time_off: 'Ausencia parcial', time_off: 'Ausente', not_scheduled: 'No trabaja ese día',
  no_overlap_with_branch: 'Su horario no coincide con el de la sucursal', professional_inactive: 'Desactivado',
  weekly_closed: 'Sucursal cerrada', exception_closed: 'Sucursal cerrada (día especial)',
  exception_special_hours: 'Horario especial de la sucursal', branch_inactive: 'Sucursal desactivada', weekly: 'Disponible',
};

export const CATALOG_ERRORS: Record<string, string> = {
  ...BRANCH_ERRORS,
  invalid_amount: 'Captura un importe válido (0 a 999,999.99, con hasta 2 decimales).',
  invalid_duration: 'La duración debe estar entre 5 y 720 minutos, en múltiplos de 5.',
  invalid_buffer: 'La preparación y limpieza van de 0 a 240 minutos, en múltiplos de 5.',
  invalid_number: 'Un número está fuera de rango.',
  invalid_currency: 'Moneda no válida (MXN o USD).',
  invalid_deposit: 'Revisa el anticipo: monto mayor a 0 o porcentaje de 1 a 100.',
  deposit_exceeds_price: 'El anticipo fijo no puede ser mayor que el precio del servicio ni de sus variantes activas.',
  duplicate_resource_type: 'Cada tipo de recurso solo puede aparecer una vez.',
  duplicate_variant_name: 'Hay variantes con el mismo nombre.',
  too_many_variants: 'Máximo 20 variantes por servicio.',
  variant_not_found: 'Una variante ya no existe; recarga la página.',
  service_not_found: 'El servicio no existe o no pertenece a tu empresa.',
  service_name_taken: 'Ya existe un servicio con ese nombre.',
  category_not_found: 'La categoría no existe.',
  category_name_taken: 'Ya existe una categoría con ese nombre.',
  category_in_use: 'La categoría tiene servicios; muévelos antes de eliminarla.',
  professional_not_found: 'El profesional no existe o no pertenece a tu empresa.',
  professional_name_taken: 'Ya existe un profesional con ese nombre.',
  user_not_member: 'El usuario no es miembro activo de la empresa.',
  user_already_linked: 'Ese usuario ya está vinculado a otro profesional.',
  invalid_color: 'Elige un color válido.',
  branch_not_assigned: 'El profesional no está asignado a esa sucursal.',
  branch_has_schedule: 'Quita primero el horario en esa sucursal.',
  branch_id_required: 'Elige una sucursal.',
  time_off_not_found: 'La ausencia ya no existe.',
  billing_entitlement_denied: 'Tu plan de EasiAcc Agenda no permite más registros activos de este tipo.',
};

export function catalogErrorMessage(e: { error?: { error?: string } } | null | undefined): string {
  const code = e?.error?.error;
  return (code && CATALOG_ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.';
}

/** Minutos a texto («1 h 30 min»). */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

@Injectable({ providedIn: 'root' })
export class AgendaCatalogService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/agenda';

  listCategories(): Observable<ServiceCategory[]> {
    return this.http.get<{ items: ServiceCategory[] }>(`${this.baseUrl}/service-categories`).pipe(map(r => r.items));
  }

  createCategory(name: string): Observable<ServiceCategory> {
    return this.http.post<ServiceCategory>(`${this.baseUrl}/service-categories`, { name });
  }

  renameCategory(id: number, name: string): Observable<ServiceCategory> {
    return this.http.patch<ServiceCategory>(`${this.baseUrl}/service-categories/${id}`, { name });
  }

  deleteCategory(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/service-categories/${id}`);
  }

  listServices(opts: { includeInactive?: boolean; branchId?: number | null; categoryId?: number | null } = {}): Observable<AgendaServiceItem[]> {
    let params = new HttpParams();
    if (opts.includeInactive) params = params.set('include_inactive', 'true');
    if (opts.branchId) params = params.set('branch_id', String(opts.branchId));
    if (opts.categoryId) params = params.set('category_id', String(opts.categoryId));
    return this.http.get<{ items: AgendaServiceItem[] }>(`${this.baseUrl}/services`, { params }).pipe(map(r => r.items));
  }

  getService(id: number): Observable<AgendaServiceItem> {
    return this.http.get<AgendaServiceItem>(`${this.baseUrl}/services/${id}`);
  }

  createService(payload: AgendaServiceInput): Observable<AgendaServiceItem> {
    return this.http.post<AgendaServiceItem>(`${this.baseUrl}/services`, payload);
  }

  updateService(id: number, payload: AgendaServiceInput): Observable<AgendaServiceItem> {
    return this.http.patch<AgendaServiceItem>(`${this.baseUrl}/services/${id}`, payload);
  }

  listProfessionals(opts: { includeInactive?: boolean; branchId?: number | null; serviceId?: number | null } = {}): Observable<AgendaProfessional[]> {
    let params = new HttpParams();
    if (opts.includeInactive) params = params.set('include_inactive', 'true');
    if (opts.branchId) params = params.set('branch_id', String(opts.branchId));
    if (opts.serviceId) params = params.set('service_id', String(opts.serviceId));
    return this.http.get<{ items: AgendaProfessional[] }>(`${this.baseUrl}/professionals`, { params }).pipe(map(r => r.items));
  }

  linkableMembers(): Observable<{ user_id: number; email: string }[]> {
    return this.http.get<{ items: { user_id: number; email: string }[] }>(`${this.baseUrl}/professionals/linkable-members`)
      .pipe(map(r => r.items));
  }

  getProfessional(id: number): Observable<AgendaProfessional> {
    return this.http.get<AgendaProfessional>(`${this.baseUrl}/professionals/${id}`);
  }

  createProfessional(payload: AgendaProfessionalInput): Observable<AgendaProfessional> {
    return this.http.post<AgendaProfessional>(`${this.baseUrl}/professionals`, payload);
  }

  updateProfessional(id: number, payload: AgendaProfessionalInput): Observable<AgendaProfessional> {
    return this.http.patch<AgendaProfessional>(`${this.baseUrl}/professionals/${id}`, payload);
  }

  setProfessionalSchedule(id: number, intervals: ProfessionalInterval[]): Observable<ProfessionalInterval[]> {
    return this.http.put<{ intervals: ProfessionalInterval[] }>(`${this.baseUrl}/professionals/${id}/schedule`, { intervals })
      .pipe(map(r => r.intervals));
  }

  listTimeOff(id: number, from?: string): Observable<TimeOff[]> {
    const params = from ? new HttpParams().set('from', from) : undefined;
    return this.http.get<{ items: TimeOff[] }>(`${this.baseUrl}/professionals/${id}/time-off`, { params }).pipe(map(r => r.items));
  }

  createTimeOff(id: number, payload: TimeOffInput): Observable<TimeOff> {
    return this.http.post<TimeOff>(`${this.baseUrl}/professionals/${id}/time-off`, payload);
  }

  deleteTimeOff(id: number, timeOffId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/professionals/${id}/time-off/${timeOffId}`);
  }

  professionalHours(id: number, branchId: number, days = 14): Observable<ProfessionalHours> {
    const params = new HttpParams().set('branch_id', String(branchId)).set('days', String(days));
    return this.http.get<ProfessionalHours>(`${this.baseUrl}/professionals/${id}/hours`, { params });
  }
}
