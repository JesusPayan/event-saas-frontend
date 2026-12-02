import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import {
  CatalogItem, CatalogSources, Faq, Media, WEBSITE_ERRORS, WebsiteService,
} from '../../services/website.service';

interface ItemForm {
  id: number | null; source_type: 'offer' | 'inventory'; source_id: number | null; public_name: string;
  public_description: string; category_label: string; public_price: string; price_prefix: string; unit_label: string;
  is_package: boolean; package_includes: string; featured: boolean; quotable: boolean; max_quantity: number | null;
  sort_order: number; published: boolean; media_ids: number[];
}

/** WEB-01: qué productos, servicios y paquetes se muestran en la página (sin duplicar inventario) + preguntas frecuentes. */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, RouterLink, DecimalPipe],
  templateUrl: './website-catalog.component.html' })
export class WebsiteCatalogComponent {
  private readonly api = inject(WebsiteService);
  readonly items = signal<CatalogItem[]>([]);
  readonly sources = signal<CatalogSources | null>(null);
  readonly faqs = signal<Faq[]>([]);
  readonly media = signal<Media[]>([]);
  readonly form = signal<ItemForm | null>(null);
  readonly faqForm = signal<Partial<Faq> | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly sourceFilter = signal('');
  readonly available = computed(() => {
    const s = this.sources();
    const q = this.sourceFilter().trim().toLowerCase();
    if (!s) return [];
    return [
      ...s.offers.filter(o => !o.selected).map(o => ({ type: 'offer' as const, id: o.id, name: o.name, detail: o.category, price: o.internal_price })),
      ...s.inventory.filter(i => !i.selected).map(i => ({ type: 'inventory' as const, id: i.id, name: i.name, detail: 'Inventario', price: i.internal_price })),
    ].filter(x => !q || x.name.toLowerCase().includes(q));
  });

  constructor() { void this.load(); }

  private fail(err: unknown, fallback: string): void {
    const e = err instanceof HttpErrorResponse ? err.error : null;
    this.error.set((WEBSITE_ERRORS[e?.error] ?? fallback) + (e?.field ? ` (${e.field})` : ''));
  }

  async load(): Promise<void> {
    try {
      const [catalog, faqs, media] = await Promise.all([firstValueFrom(this.api.catalog()),
        firstValueFrom(this.api.faqs()), firstValueFrom(this.api.media('item'))]);
      this.items.set(catalog.items);
      this.sources.set(catalog.sources);
      this.faqs.set(faqs.items);
      this.media.set(media.items);
    } catch (err) {
      this.fail(err, 'No se pudo cargar el catálogo.');
    }
  }

  startAdd(src: { type: 'offer' | 'inventory'; id: number; name: string; price: string | null }): void {
    this.error.set('');
    this.form.set({ id: null, source_type: src.type, source_id: src.id, public_name: src.name, public_description: '',
      category_label: '', public_price: '', price_prefix: '', unit_label: '', is_package: false,
      package_includes: '', featured: false, quotable: true, max_quantity: null, sort_order: this.items().length,
      published: true, media_ids: [] });
  }

  edit(item: CatalogItem): void {
    this.error.set('');
    this.form.set({ id: item.id, source_type: item.source_type, source_id: item.offer_id ?? item.inventory_item_id,
      public_name: item.name, public_description: item.description ?? '', category_label: item.category ?? '',
      public_price: item.price ?? '', price_prefix: item.price_prefix ?? '', unit_label: item.unit ?? '',
      is_package: item.is_package, package_includes: item.includes ?? '', featured: item.featured,
      quotable: item.quotable, max_quantity: item.max_quantity, sort_order: item.sort_order, published: item.published,
      media_ids: [...item.media_ids] });
  }

  patch(changes: Partial<ItemForm>): void { const f = this.form(); if (f) this.form.set({ ...f, ...changes }); }

  toggleMedia(id: number): void {
    const f = this.form();
    if (!f) return;
    const ids = f.media_ids.includes(id) ? f.media_ids.filter(x => x !== id) : [...f.media_ids, id].slice(0, 4);
    this.patch({ media_ids: ids });
  }

  async uploadItemImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const { media } = await firstValueFrom(this.api.upload(file, 'item'));
      this.media.update(list => [media, ...list]);
      this.toggleMedia(media.id);
    } catch (err) {
      this.fail(err, 'No fue posible subir la imagen.');
    }
  }

  async saveItem(): Promise<void> {
    const f = this.form();
    if (!f) return;
    this.busy.set(true);
    this.error.set('');
    const body: Record<string, unknown> = {
      public_name: f.public_name.trim(), public_description: f.public_description.trim() || null,
      category_label: f.category_label.trim() || null, public_price: String(f.public_price).trim() || null,
      price_prefix: f.price_prefix.trim() || null, unit_label: f.unit_label.trim() || null, is_package: f.is_package,
      package_includes: f.package_includes.trim() || null, featured: f.featured, quotable: f.quotable,
      max_quantity: f.max_quantity ? Number(f.max_quantity) : null, sort_order: Number(f.sort_order) || 0,
      published: f.published, media_ids: f.media_ids,
    };
    try {
      if (f.id === null) {
        await firstValueFrom(this.api.addItem({ ...body, source_type: f.source_type,
          [f.source_type === 'offer' ? 'offer_id' : 'inventory_item_id']: f.source_id }));
      } else {
        await firstValueFrom(this.api.updateItem(f.id, body));
      }
      this.form.set(null);
      this.message.set('Catálogo actualizado. Los cambios del catálogo se ven de inmediato en tu página publicada.');
      await this.load();
    } catch (err) {
      this.fail(err, 'No fue posible guardar.');
    } finally {
      this.busy.set(false);
    }
  }

  async togglePublished(item: CatalogItem): Promise<void> {
    try {
      await firstValueFrom(this.api.updateItem(item.id, { published: !item.published }));
      await this.load();
    } catch (err) { this.fail(err, 'No fue posible actualizar.'); }
  }

  async remove(item: CatalogItem): Promise<void> {
    if (!confirm(`¿Quitar «${item.name}» de tu página? No se borra de tu inventario ni de tu catálogo interno.`)) return;
    try {
      await firstValueFrom(this.api.deleteItem(item.id));
      await this.load();
    } catch (err) { this.fail(err, 'No fue posible quitarlo.'); }
  }

  editFaq(faq?: Faq): void { this.faqForm.set(faq ? { ...faq } : { question: '', answer: '', published: true, sort_order: this.faqs().length }); }
  patchFaq(changes: Partial<Faq>): void { const f = this.faqForm(); if (f) this.faqForm.set({ ...f, ...changes }); }

  async saveFaq(): Promise<void> {
    const f = this.faqForm();
    if (!f) return;
    try {
      await firstValueFrom(this.api.saveFaq({ question: f.question, answer: f.answer, published: f.published,
        sort_order: Number(f.sort_order) || 0 }, f.id));
      this.faqForm.set(null);
      this.faqs.set((await firstValueFrom(this.api.faqs())).items);
    } catch (err) { this.fail(err, 'No fue posible guardar la pregunta.'); }
  }

  async deleteFaq(faq: Faq): Promise<void> {
    if (!confirm('¿Eliminar esta pregunta?')) return;
    await firstValueFrom(this.api.deleteFaq(faq.id));
    this.faqs.set((await firstValueFrom(this.api.faqs())).items);
  }
}
