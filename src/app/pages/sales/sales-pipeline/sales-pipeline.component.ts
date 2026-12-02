import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header';
import { AuthService } from '../../../services/auth.service';
import {
  OpportunityPayload, PIPELINE_ERRORS, PipelineBoard, PipelineCard, SOURCE_LABELS, SalesPipelineService, Stage,
} from '../../../services/sales-pipeline.service';

interface NewOpportunity {
  full_name: string; email: string; phone: string; title: string; event_date: string;
  estimated_value: string; probability: number | null; source: string; stage: Stage;
}

/**
 * SALES-ADV-01: tablero Kanban de oportunidades. Valores, probabilidades y totales vienen del servidor;
 * mover una tarjeta cambia la etapa en el servidor y recarga el tablero.
 */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, FormsModule, RouterLink, DatePipe],
  templateUrl: './sales-pipeline.component.html',
})
export class SalesPipelineComponent {
  private readonly api = inject(SalesPipelineService);
  readonly auth = inject(AuthService);

  readonly board = signal<PipelineBoard | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly dragging = signal<PipelineCard | null>(null);
  readonly lostTarget = signal<PipelineCard | null>(null);
  readonly creating = signal<NewOpportunity | null>(null);
  readonly sourceLabels = SOURCE_LABELS;
  readonly sources = Object.keys(SOURCE_LABELS);
  lostReason = '';
  filters = { assigned: '', origin: '', search: '' };

  readonly canEdit = computed(() => this.auth.hasPermission('quotes.create'));
  readonly stages = computed(() => (this.board()?.columns ?? []).map(c => ({ stage: c.stage, label: c.label })));

  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.board.set(await firstValueFrom(this.api.board(this.filters)));
    } catch {
      this.error.set('No se pudo cargar el pipeline de ventas.');
    } finally {
      this.loading.set(false);
    }
  }

  money(value: string | null | undefined): string {
    return '$' + Number(value ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  valueHint(card: PipelineCard): string {
    return { estimated: 'Valor estimado', quote: 'Total de la cotización', budget: 'Presupuesto del cliente',
      none: 'Sin valor capturado' }[card.value_source];
  }

  link(card: PipelineCard): string[] | null {
    if (card.quote_id) return ['/quotes', String(card.quote_id)];
    // El detalle de solicitudes es de «Mi página web»; las oportunidades del equipo se gestionan aquí.
    if (card.origin === 'web' && this.auth.hasPermission('website.requests')) return ['/website/requests', String(card.id)];
    return null;
  }

  // ---- mover de etapa (arrastrar o selector)
  onDragStart(card: PipelineCard): void { if (this.canEdit()) this.dragging.set(card); }
  onDragOver(event: DragEvent): void { if (this.dragging()) event.preventDefault(); }
  onDrop(stage: Stage): void {
    const card = this.dragging();
    this.dragging.set(null);
    if (card) this.move(card, stage);
  }

  move(card: PipelineCard, stage: Stage): void {
    if (!this.canEdit() || card.stage === stage) return;
    if (stage === 'lost') {
      this.lostReason = '';
      this.lostTarget.set(card);
      return;
    }
    void this.save(card.id, { status: stage }, 'Oportunidad movida.');
  }

  confirmLost(): void {
    const card = this.lostTarget();
    if (!card) return;
    this.lostTarget.set(null);
    void this.save(card.id, { status: 'lost', lost_reason: this.lostReason.trim() }, 'Oportunidad marcada como perdida.');
  }

  setProbability(card: PipelineCard, raw: string): void {
    const value = raw === '' ? null : Number(raw);
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 100)) {
      this.error.set('La probabilidad debe ser un entero entre 0 y 100.');
      return;
    }
    void this.save(card.id, { probability: value }, 'Probabilidad actualizada.');
  }

  setValue(card: PipelineCard, raw: string): void {
    const value = raw.trim() === '' ? null : raw.trim();
    if (value !== null && !/^\d{1,12}(\.\d{1,2})?$/.test(value)) {
      this.error.set('El valor debe ser un importe con hasta dos decimales.');
      return;
    }
    void this.save(card.id, { estimated_value: value }, 'Valor actualizado.');
  }

  private async save(id: number, body: Parameters<SalesPipelineService['update']>[1], ok: string): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await firstValueFrom(this.api.update(id, body));
      this.message.set(ok);
      await this.load();
    } catch (err) {
      this.error.set(this.errorText(err));
    } finally {
      this.busy.set(false);
    }
  }

  // ---- nueva oportunidad
  openCreate(): void {
    this.message.set('');
    this.creating.set({ full_name: '', email: '', phone: '', title: '', event_date: '', estimated_value: '',
      probability: null, source: 'direct', stage: 'new' });
  }

  async create(): Promise<void> {
    const f = this.creating();
    if (!f) return;
    if (f.full_name.trim().length < 2) {
      this.error.set('Escribe el nombre del prospecto.');
      return;
    }
    const body: OpportunityPayload = {
      full_name: f.full_name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null,
      title: f.title.trim() || null, event_date: f.event_date || null,
      estimated_value: f.estimated_value.toString().trim() || null, probability: f.probability ?? null,
      source: f.source, stage: f.stage,
    };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.create(body));
      this.creating.set(null);
      this.message.set('Oportunidad registrada.');
      await this.load();
    } catch (err) {
      this.error.set(this.errorText(err));
    } finally {
      this.busy.set(false);
    }
  }

  private errorText(err: unknown): string {
    const e = err as HttpErrorResponse;
    const code = e?.error?.error as string | undefined;
    if (e?.status === 403) return 'No tienes permiso para modificar el pipeline.';
    return (code && PIPELINE_ERRORS[code]) || 'No se pudo guardar el cambio.';
  }
}
