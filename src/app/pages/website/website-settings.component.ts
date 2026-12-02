import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import { Media, WEBSITE_ERRORS, Website, WebsiteContent, WebsiteService } from '../../services/website.service';

type Tab = 'general' | 'design' | 'texts' | 'contact' | 'seo' | 'legal' | 'form';
const FONT_LABELS: Partial<Record<string, string>> = { modern: 'Moderna', elegant: 'Elegante', classic: 'Clásica', rounded: 'Redondeada' };

/** WEB-01: configuración, diseño y vista previa de la página (borrador → publicar). */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, RouterLink],
  templateUrl: './website-settings.component.html' })
export class WebsiteSettingsComponent {
  private readonly api = inject(WebsiteService);
  private readonly sanitizer = inject(DomSanitizer);
  readonly site = signal<Website | null>(null);
  readonly brandMedia = signal<Media[]>([]);
  readonly tab = signal<Tab>('general');
  readonly device = signal<'desktop' | 'mobile'>('desktop');
  readonly preview = signal<SafeHtml | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly errorField = signal('');
  readonly message = signal('');
  readonly confirmSlug = signal(false);
  readonly fontLabels = FONT_LABELS;
  readonly socialLabels: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
    youtube: 'YouTube', website: 'Otro sitio web' };
  readonly tabs: { key: Tab; label: string }[] = [
    { key: 'general', label: 'General' }, { key: 'design', label: 'Diseño' }, { key: 'texts', label: 'Textos' },
    { key: 'contact', label: 'Contacto y redes' }, { key: 'seo', label: 'SEO' }, { key: 'legal', label: 'Aviso legal' },
    { key: 'form', label: 'Formulario y avisos' },
  ];
  content!: WebsiteContent;
  slug = '';
  emailsText = '';

  constructor() { void this.load(); }

  private fail(err: unknown, fallback: string): void {
    const e = err instanceof HttpErrorResponse ? err.error : null;
    this.errorField.set(e?.field ?? '');
    this.error.set((WEBSITE_ERRORS[e?.error] ?? fallback) + (e?.field ? ` (${e.field})` : ''));
  }

  private apply(site: Website): void {
    this.site.set(site);
    this.content = structuredClone(site.content);
    this.slug = site.slug;
    this.emailsText = site.content.notifications.emails.join(', ');
  }

  async load(): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.get());
      if (r.website) {
        this.apply(r.website);
        this.brandMedia.set((await firstValueFrom(this.api.media('brand'))).items);
        await this.refreshPreview();
      }
    } catch (err) {
      this.fail(err, 'No se pudo cargar la configuración.');
    }
  }

  async refreshPreview(): Promise<void> {
    try {
      const html = await firstValueFrom(this.api.preview());
      // Se muestra en un iframe aislado (sandbox sin scripts); el HTML lo genera el servidor con escape.
      this.preview.set(this.sanitizer.bypassSecurityTrustHtml(html));
    } catch {
      this.preview.set(null);
    }
  }

  slugChanged(): boolean { return this.slug.trim() !== this.site()?.slug; }

  async save(confirmed = false): Promise<void> {
    const site = this.site();
    if (!site) return;
    if (this.slugChanged() && site.status === 'published' && !confirmed) {
      this.confirmSlug.set(true);
      return;
    }
    this.confirmSlug.set(false);
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    const content = structuredClone(this.content);
    content.notifications.emails = this.emailsText.split(/[\s,;]+/).map(e => e.trim()).filter(Boolean);
    try {
      const r = await firstValueFrom(this.api.update({
        ...(this.slugChanged() ? { slug: this.slug.trim().toLowerCase() } : {}), content }));
      this.apply(r.website);
      this.message.set(r.website.status === 'published' ? 'Borrador guardado. Publica para que los cambios se vean.' : 'Borrador guardado.');
      await this.refreshPreview();
    } catch (err) {
      this.fail(err, 'No fue posible guardar.');
    } finally {
      this.busy.set(false);
    }
  }

  async publish(): Promise<void> {
    await this.save(true);
    if (this.error()) return;
    this.busy.set(true);
    try {
      this.apply((await firstValueFrom(this.api.publish())).website);
      this.message.set('¡Publicado! Tus cambios ya están en tu página.');
    } catch (err) {
      this.fail(err, 'No fue posible publicar.');
    } finally {
      this.busy.set(false);
    }
  }

  moveSection(index: number, delta: number): void {
    const list = this.content.sections;
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
  }

  sectionLabel(key: string): string {
    return this.site()?.options.sections.find(s => s.key === key)?.label ?? key;
  }

  mediaUrl(id: number | null): string | null {
    return id ? this.brandMedia().find(m => m.id === id)?.url_sm ?? null : null;
  }

  async uploadBrand(event: Event, field: 'logo' | 'favicon' | 'cover' | 'og_image'): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { media } = await firstValueFrom(this.api.upload(file, 'brand'));
      this.brandMedia.update(list => [media, ...list]);
      if (field === 'og_image') this.content.seo.og_image = media.id;
      else this.content.brand[field] = media.id;
    } catch (err) {
      this.fail(err, 'No fue posible subir la imagen.');
    } finally {
      this.busy.set(false);
    }
  }
}
