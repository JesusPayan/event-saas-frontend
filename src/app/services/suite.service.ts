import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, tap } from 'rxjs';

/**
 * AGENDA-CORE-01: EasiAcc Suite (catálogo de aplicaciones y terminología).
 * El servidor decide siempre el acceso; aquí solo se muestra o se oculta.
 */
export type SuiteAppStatus = 'available' | 'preview' | 'coming_soon';

export interface SuiteAppSubscription {
  plan_code: string | null; plan_name: string | null; status: string;
  current_period_end: string | null; trial_ends_at: string | null;
}

export interface SuiteApp {
  code: string; name: string; description: string; icon: string;
  status: SuiteAppStatus;
  /** Ruta del frontend; solo viene si hay acceso. */
  route: string | null;
  access: { allowed: boolean; reason: string };
  subscription: SuiteAppSubscription | null;
  purchasable: boolean;
}

export interface SuiteTerm {
  singular: string; plural: string; default_singular: string; default_plural: string; customized: boolean;
}

export interface SuiteTerminology { app: string; terms: Record<string, SuiteTerm>; presets: string[]; }

export type TerminologyUpdate =
  | { preset: string }
  | { terms: Record<string, { singular: string; plural: string } | null> };

/** Motivos del servidor traducidos para la interfaz. */
export const APP_ACCESS_REASONS: Record<string, string> = {
  allowed: 'Disponible',
  app_coming_soon: 'Próximamente',
  app_unavailable: 'No disponible por ahora',
  not_subscribed: 'Sin contratar',
  subscription_inactive: 'Suscripción inactiva',
  period_expired: 'Periodo vencido',
  period_not_started: 'El periodo aún no inicia',
  trial_expired: 'Prueba vencida',
  feature_disabled: 'No incluida en tu plan',
  limit_reached: 'Límite del plan alcanzado',
};

@Injectable({ providedIn: 'root' })
export class SuiteService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/suite';

  /** Apps de la empresa actual (se recargan al cambiar de empresa). */
  readonly apps = signal<SuiteApp[]>([]);
  readonly loaded = signal(false);

  loadApps(): Observable<SuiteApp[]> {
    return this.http.get<{ items: SuiteApp[] }>(`${this.baseUrl}/apps`).pipe(
      map(r => r.items),
      tap(items => { this.apps.set(items); this.loaded.set(true); }),
      catchError(() => { this.apps.set([]); this.loaded.set(false); return of([]); }),
    );
  }

  reset(): void { this.apps.set([]); this.loaded.set(false); }

  access(code: string): Observable<{ app: string; allowed: boolean; reason: string }> {
    return this.http.get<{ app: string; allowed: boolean; reason: string }>(
      `${this.baseUrl}/apps/${encodeURIComponent(code)}/access`);
  }

  getAgendaTerminology(): Observable<SuiteTerminology> {
    return this.http.get<SuiteTerminology>(`${this.baseUrl}/terminology/agenda`);
  }

  updateAgendaTerminology(payload: TerminologyUpdate): Observable<SuiteTerminology> {
    return this.http.put<SuiteTerminology>(`${this.baseUrl}/terminology/agenda`, payload);
  }

  reasonLabel(reason: string): string { return APP_ACCESS_REASONS[reason] ?? 'No disponible'; }
}
