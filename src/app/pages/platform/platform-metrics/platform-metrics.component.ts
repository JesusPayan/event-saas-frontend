import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header';
import { SaasMetrics, SaasMetricsService, SaasSeriesPoint } from '../../../services/saas-metrics.service';

const DEFINITION_LABELS: Record<string, string> = {
  mrr: 'MRR', arr: 'ARR', arpu: 'ARPU', churn_rate: 'Churn', trial_conversion_rate: 'Conversión de pruebas',
  ltv: 'LTV', cac: 'CAC', net_collected: 'Cobrado neto', gross_margin: 'Margen',
};

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * PLATFORM-ADV-01: métricas SaaS de EasiAcc. Todas las cifras vienen del servidor y se calculan con
 * datos registrados; un valor vacío significa «sin datos suficientes», nunca se estima en el navegador.
 */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, FormsModule, DatePipe],
  templateUrl: './platform-metrics.component.html',
})
export class PlatformMetricsComponent {
  private readonly api = inject(SaasMetricsService);

  month = currentMonth();
  readonly metrics = signal<SaasMetrics | null>(null);
  readonly series = signal<SaasSeriesPoint[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  readonly seriesMax = computed(() =>
    Math.max(0, ...this.series().map(p => Math.abs(Number(p.net_collected)))));
  readonly definitions = computed(() => Object.entries(this.metrics()?.definitions ?? {})
    .map(([code, text]) => ({ code, label: DEFINITION_LABELS[code] ?? code, text })));
  readonly expenseRows = computed(() => Object.entries(this.metrics()?.expenses_by_category ?? {})
    .map(([category, amount]) => ({ category, amount })));

  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await firstValueFrom(this.api.get(this.month || undefined));
      this.metrics.set(res.metrics);
      this.series.set(res.series);
    } catch (err: unknown) {
      const code = (err as { error?: { error?: string } })?.error?.error;
      this.error.set(code === 'invalid_month' ? 'El mes no es válido.' : 'No pudimos cargar las métricas.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Muestra «Sin datos» cuando el servidor no pudo calcular el valor. */
  money(value: string | null | undefined): string {
    if (value === null || value === undefined) return 'Sin datos';
    return '$' + Number(value).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  percent(value: number | null | undefined): string {
    return value === null || value === undefined ? 'Sin datos' : `${value.toLocaleString('es-MX')} %`;
  }

  barWidth(point: SaasSeriesPoint): number {
    const max = this.seriesMax();
    return max ? Math.round(Math.abs(Number(point.net_collected)) * 100 / max) : 0;
  }

  isNegative(point: SaasSeriesPoint): boolean { return Number(point.net_collected) < 0; }
}
