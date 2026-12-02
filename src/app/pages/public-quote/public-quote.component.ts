import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { BrandLogoComponent } from '../../shared/components/brand-logo/brand-logo';
import { tokenFromFragment } from '../password-reset/password-reset.component';
import { PORTAL_ERRORS, PublicQuote, QuotePortalService } from '../../services/quote-portal.service';

/**
 * CUSTOMER-PORTAL-01: cotización para el cliente final, sin sesión. El token llega en el #fragmento
 * (no se envía al servidor web) y se quita de la barra de direcciones al cargar.
 */
@Component({
  standalone: true,
  imports: [BrandLogoComponent, FormsModule, DatePipe],
  templateUrl: './public-quote.component.html',
})
export class PublicQuoteComponent {
  private readonly api = inject(QuotePortalService);
  private readonly token = tokenFromFragment(inject(ActivatedRoute).snapshot.fragment);

  readonly quote = signal<PublicQuote | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly done = signal('');
  readonly mode = signal<'none' | 'accept' | 'changes'>('none');
  fullName = '';
  acceptTerms = false;
  message = '';

  constructor() {
    try { history.replaceState(null, '', location.pathname); } catch { /* sin historial */ }
    void this.load();
  }

  /** ``silent``: recarga tras una acción sin ocultar la cotización ni mostrar «Cargando». */
  async load(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    this.error.set('');
    if (!this.token) {
      this.error.set(PORTAL_ERRORS['link_invalid']);
      this.loading.set(false);
      return;
    }
    try {
      this.quote.set(await firstValueFrom(this.api.view(this.token)));
    } catch (err) {
      this.error.set(this.text(err));
    } finally {
      this.loading.set(false);
    }
  }

  money(value: string | null | undefined): string {
    return '$' + Number(value ?? 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async downloadPdf(): Promise<void> {
    try {
      const blob = await firstValueFrom(this.api.pdf(this.token));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cotizacion-${this.quote()?.quote_number ?? ''}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      this.error.set(this.text(err));
    }
  }

  async accept(): Promise<void> {
    const q = this.quote();
    if (!q || this.fullName.trim().length < 3 || !this.acceptTerms) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.accept(this.token, this.fullName.trim(), q.fingerprint));
      this.done.set(`¡Gracias, ${this.fullName.trim()}! Aceptaste la cotización ${q.quote_number}. ${q.company} se pondrá en contacto contigo.`);
      this.mode.set('none');
      await this.load(true);
    } catch (err) {
      this.error.set(this.text(err));
      if ((err as HttpErrorResponse)?.error?.error === 'quote_changed') await this.load(true);
    } finally {
      this.busy.set(false);
    }
  }

  async requestChanges(): Promise<void> {
    const q = this.quote();
    if (!q || this.fullName.trim().length < 3 || this.message.trim().length < 5) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.requestChanges(this.token, this.fullName.trim(), this.message.trim()));
      this.done.set(`Enviamos tu solicitud a ${q.company}. Te contactarán con la cotización actualizada.`);
      this.mode.set('none');
      this.message = '';
      await this.load(true);
    } catch (err) {
      this.error.set(this.text(err));
    } finally {
      this.busy.set(false);
    }
  }

  private text(err: unknown): string {
    const e = err as HttpErrorResponse;
    const code = e?.error?.error as string | undefined;
    if (e?.status === 429) return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';
    return (code && PORTAL_ERRORS[code]) || 'No pudimos completar la acción. Intenta de nuevo más tarde.';
  }
}
