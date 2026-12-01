import { Component, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import { Media, WEBSITE_ERRORS, Website, WebsiteService } from '../../services/website.service';

/** WEB-01: galería de eventos realizados (se optimiza y se quitan metadatos al subir). */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, RouterLink, DecimalPipe],
  templateUrl: './website-gallery.component.html' })
export class WebsiteGalleryComponent {
  private readonly api = inject(WebsiteService);
  readonly items = signal<Media[]>([]);
  readonly site = signal<Website | null>(null);
  readonly uploading = signal(0);
  readonly error = signal('');

  constructor() { void this.load(); }

  async load(): Promise<void> {
    const [media, site] = await Promise.all([firstValueFrom(this.api.media('gallery')), firstValueFrom(this.api.get())]);
    this.items.set(media.items);
    this.site.set(site.website);
  }

  async upload(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).slice(0, 10);
    input.value = '';
    this.error.set('');
    for (const file of files) {
      this.uploading.update(n => n + 1);
      try {
        await firstValueFrom(this.api.upload(file, 'gallery'));
      } catch (err) {
        const code = err instanceof HttpErrorResponse ? err.error?.error : '';
        this.error.set(`${file.name}: ${WEBSITE_ERRORS[code] ?? 'No se pudo subir.'}`);
      } finally {
        this.uploading.update(n => n - 1);
      }
    }
    await this.load();
  }

  async save(m: Media, changes: Partial<Media>): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.updateMedia(m.id, changes));
      this.items.update(list => list.map(x => x.id === m.id ? r.media : x));
    } catch {
      this.error.set('No fue posible guardar el cambio.');
    }
  }

  async remove(m: Media): Promise<void> {
    if (!confirm('¿Eliminar esta fotografía?')) return;
    try {
      await firstValueFrom(this.api.deleteMedia(m.id));
      await this.load();
    } catch (err) {
      const code = err instanceof HttpErrorResponse ? err.error?.error : '';
      this.error.set(WEBSITE_ERRORS[code] ?? 'No fue posible eliminarla.');
    }
  }

  usedMb(): number { return (this.site()?.storage.used_bytes ?? 0) / 1048576; }
  limitMb(): number { return (this.site()?.storage.limit_bytes ?? 0) / 1048576; }
}
