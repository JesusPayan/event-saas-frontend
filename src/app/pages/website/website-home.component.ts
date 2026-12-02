import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import { AuthService } from '../../services/auth.service';
import {
  Analytics, PUBLIC_STATE_LABELS, SOURCE_LABELS, WEBSITE_ERRORS, Website, WebsiteAccess, WebsiteService,
} from '../../services/website.service';

/** WEB-01: resumen de «Mi página web»: estado, publicación, compartir/QR e indicadores. */
@Component({ standalone: true, imports: [PageHeaderComponent, RouterLink, FormsModule, DatePipe, DecimalPipe],
  templateUrl: './website-home.component.html' })
export class WebsiteHomeComponent {
  private readonly api = inject(WebsiteService);
  readonly auth = inject(AuthService);
  readonly site = signal<Website | null>(null);
  readonly access = signal<WebsiteAccess | null>(null);
  readonly stats = signal<Analytics | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly confirmUnpublish = signal(false);
  readonly stateLabels = PUBLIC_STATE_LABELS;
  readonly sourceLabels = SOURCE_LABELS;
  period = '30d';
  from = '';
  to = '';

  readonly shareText = computed(() => {
    const s = this.site();
    return s ? `Conoce ${s.content.brand.business_name}: ${s.public_url}` : '';
  });
  readonly whatsappShare = computed(() => `https://wa.me/?text=${encodeURIComponent(this.shareText())}`);
  readonly facebookShare = computed(() =>
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(this.site()?.public_url ?? '')}`);

  constructor() { void this.load(); }

  private code(err: unknown): string { return err instanceof HttpErrorResponse ? (err.error?.error ?? '') : ''; }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.get());
      this.site.set(r.website);
      this.access.set(r.website?.access ?? r.access ?? null);
      if (r.website) await this.loadStats();
    } catch (err) {
      this.error.set(WEBSITE_ERRORS[this.code(err)] ?? 'No se pudo cargar tu página web.');
    } finally {
      this.loading.set(false);
    }
  }

  async loadStats(): Promise<void> {
    if (this.period === 'custom' && (!this.from || !this.to)) return;
    try {
      this.stats.set(await firstValueFrom(this.api.analytics(this.period, this.from, this.to)));
    } catch {
      this.stats.set(null);
    }
  }

  async publish(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      this.site.set((await firstValueFrom(this.api.publish())).website);
      this.message.set('¡Tu página está publicada!');
    } catch (err) {
      const e = err instanceof HttpErrorResponse ? err.error : null;
      this.error.set(WEBSITE_ERRORS[e?.error] ?? 'No fue posible publicar.');
    } finally {
      this.busy.set(false);
    }
  }

  async unpublish(): Promise<void> {
    this.busy.set(true);
    try {
      this.site.set((await firstValueFrom(this.api.unpublish())).website);
      this.message.set('Tu página quedó como borrador. Tus datos se conservan.');
      this.confirmUnpublish.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  async copy(): Promise<void> {
    try { await navigator.clipboard.writeText(this.site()?.public_url ?? ''); this.message.set('Enlace copiado.'); }
    catch { this.message.set('Copia el enlace manualmente.'); }
  }

  async downloadQr(format: 'png' | 'svg'): Promise<void> {
    const blob = await firstValueFrom(this.api.qr(format));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${this.site()?.slug}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  sources(s: Analytics): { key: string; value: number }[] {
    return Object.entries(s.request_sources).map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value);
  }

  storagePct(): number {
    const s = this.site()?.storage;
    return s ? Math.min(100, Math.round(s.used_bytes * 100 / s.limit_bytes)) : 0;
  }
}
