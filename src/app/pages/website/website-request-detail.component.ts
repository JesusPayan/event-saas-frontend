import { Component, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import { AuthService } from '../../services/auth.service';
import {
  REQUEST_STATUS_LABELS, RequestDetail, SOURCE_LABELS, WEBSITE_ERRORS, WebsiteService,
} from '../../services/website.service';

const ACTIVITY_LABELS: Partial<Record<string, string>> = { note: 'Nota', call: 'Llamada', followup: 'Seguimiento',
  whatsapp: 'WhatsApp', email: 'Correo', status: 'Cambio', system: 'Sistema' };

/** WEB-01: atención de una solicitud: contacto, seguimiento, cliente y paso a cotización. */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './website-request-detail.component.html' })
export class WebsiteRequestDetailComponent {
  private readonly api = inject(WebsiteService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);
  private readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));
  readonly req = signal<RequestDetail | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly statusLabels = REQUEST_STATUS_LABELS;
  readonly sourceLabels = SOURCE_LABELS;
  readonly activityLabels = ACTIVITY_LABELS;
  readonly statuses = Object.keys(REQUEST_STATUS_LABELS);
  status = '';
  lostReason = '';
  nextContact = '';
  activityKind = 'note';
  activityBody = '';

  constructor() { void this.load(); }

  private fail(err: unknown, fallback: string): void {
    const code = err instanceof HttpErrorResponse ? err.error?.error : '';
    this.error.set(WEBSITE_ERRORS[code] ?? fallback);
  }

  private apply(r: RequestDetail): void {
    this.req.set(r);
    this.status = r.status;
    this.lostReason = r.lost_reason ?? '';
    this.nextContact = r.next_contact_at ? r.next_contact_at.slice(0, 16) : '';
  }

  async load(): Promise<void> {
    try {
      this.apply((await firstValueFrom(this.api.request(this.id))).request);
    } catch (err) {
      this.fail(err, 'No se encontró la solicitud.');
    }
  }

  whatsappLink(r: RequestDetail): string | null {
    const digits = (r.lead.whatsapp || r.lead.phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const number = digits.length === 10 ? `52${digits}` : digits;
    const text = `Hola ${r.lead.full_name.split(' ')[0]}, gracias por tu solicitud ${r.folio}.`;
    return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
  }

  async saveStatus(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const body: Record<string, unknown> = { status: this.status,
        next_contact_at: this.nextContact ? new Date(this.nextContact).toISOString() : null };
      if (this.status === 'lost') body['lost_reason'] = this.lostReason;
      this.apply((await firstValueFrom(this.api.updateRequest(this.id, body))).request);
      this.message.set('Solicitud actualizada.');
    } catch (err) {
      this.fail(err, 'No fue posible actualizar.');
    } finally {
      this.busy.set(false);
    }
  }

  async assignToMe(): Promise<void> {
    const me = this.auth.me()?.id;
    if (!me) return;
    try {
      this.apply((await firstValueFrom(this.api.updateRequest(this.id, { assigned_to: me }))).request);
    } catch (err) { this.fail(err, 'No fue posible asignar.'); }
  }

  async addActivity(): Promise<void> {
    if (!this.activityBody.trim()) return;
    try {
      this.apply((await firstValueFrom(this.api.addActivity(this.id, this.activityKind, this.activityBody.trim()))).request);
      this.activityBody = '';
    } catch (err) { this.fail(err, 'No fue posible registrar.'); }
  }

  async linkClient(clientId: number | null): Promise<void> {
    this.busy.set(true);
    try {
      const r = await firstValueFrom(this.api.convertToClient(this.id, clientId));
      this.apply(r.request);
      this.message.set(r.created ? 'Cliente creado.' : 'Prospecto ligado al cliente existente.');
    } catch (err) {
      this.fail(err, 'No fue posible convertir en cliente.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Abre el formulario de cotización existente, precargado con la solicitud. */
  createQuote(): void { void this.router.navigate(['/quotes/new'], { queryParams: { fromRequest: this.id } }); }
}
