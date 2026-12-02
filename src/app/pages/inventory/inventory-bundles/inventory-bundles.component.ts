import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header';
import { AuthService } from '../../../services/auth.service';
import { InventoryItem, InventoryReservationsService } from '../../../services/inventory-reservations.service';
import {
  BUNDLE_ERRORS, BundlePayload, InventoryBundle, InventoryBundlesService,
} from '../../../services/inventory-bundles.service';

interface ComponentRow { inventory_item_id: number | null; quantity: number; }
interface BundleForm {
  id: number | null; code: string; name: string; description: string; rental_price: string | null;
  is_active: boolean; components: ComponentRow[];
}

/**
 * INV-ADV-01: paquetes de inventario. Un paquete no tiene existencias propias: al reservarlo en un
 * evento se reservan sus componentes. El servidor valida todo; aquí solo se captura y se muestra.
 */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, FormsModule],
  templateUrl: './inventory-bundles.component.html',
})
export class InventoryBundlesComponent {
  private readonly api = inject(InventoryBundlesService);
  private readonly itemsApi = inject(InventoryReservationsService);
  readonly auth = inject(AuthService);

  readonly bundles = signal<InventoryBundle[]>([]);
  readonly items = signal<InventoryItem[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly showInactive = signal(false);
  readonly form = signal<BundleForm | null>(null);

  readonly canCreate = computed(() => this.auth.hasPermission('inventory.create'));
  readonly canUpdate = computed(() => this.auth.hasPermission('inventory.update'));

  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const [bundles, items] = await Promise.all([
        firstValueFrom(this.api.list(this.showInactive())),
        firstValueFrom(this.itemsApi.getItems(1, 100)),
      ]);
      this.bundles.set(bundles.items);
      this.items.set(items.items.filter(i => i.is_active));
    } catch {
      this.error.set('No se pudieron cargar los paquetes.');
    } finally {
      this.loading.set(false);
    }
  }

  toggleInactive(value: boolean): void {
    this.showInactive.set(value);
    void this.load();
  }

  openCreate(): void {
    this.message.set('');
    this.form.set({ id: null, code: '', name: '', description: '', rental_price: null, is_active: true,
      components: [{ inventory_item_id: null, quantity: 1 }] });
  }

  openEdit(b: InventoryBundle): void {
    this.message.set('');
    this.form.set({ id: b.id, code: b.code, name: b.name, description: b.description ?? '',
      rental_price: b.rental_price, is_active: b.is_active,
      components: b.components.map(c => ({ inventory_item_id: c.inventory_item_id, quantity: c.quantity })) });
  }

  close(): void { this.form.set(null); }

  addRow(): void {
    this.form.update(f => f ? { ...f, components: [...f.components, { inventory_item_id: null, quantity: 1 }] } : f);
  }

  removeRow(index: number): void {
    this.form.update(f => f ? { ...f, components: f.components.filter((_, i) => i !== index) } : f);
  }

  componentsSummary(b: InventoryBundle): string {
    return b.components.map(c => `${c.quantity} × ${c.name ?? c.sku}`).join(', ');
  }

  async save(): Promise<void> {
    const f = this.form();
    if (!f || this.saving()) return;
    const rows = f.components.filter(c => c.inventory_item_id !== null);
    if (!f.code.trim() || !f.name.trim() || rows.length === 0
        || rows.some(c => !Number.isInteger(c.quantity) || c.quantity <= 0)) {
      this.error.set('Captura código, nombre y al menos un componente con cantidad entera mayor a cero.');
      return;
    }
    if (new Set(rows.map(c => c.inventory_item_id)).size !== rows.length) {
      this.error.set('Cada artículo debe aparecer una sola vez en el paquete.');
      return;
    }
    const payload: BundlePayload = {
      code: f.code.trim(), name: f.name.trim(), description: f.description.trim() || null,
      rental_price: f.rental_price === null || f.rental_price === '' ? null : String(f.rental_price),
      is_active: f.is_active,
      components: rows.map(c => ({ inventory_item_id: c.inventory_item_id as number, quantity: c.quantity })),
    };
    this.saving.set(true);
    this.error.set('');
    try {
      await firstValueFrom(f.id === null ? this.api.create(payload) : this.api.update(f.id, payload));
      this.message.set(f.id === null ? 'Paquete creado.' : 'Paquete actualizado.');
      this.form.set(null);
      await this.load();
    } catch (err: unknown) {
      const code = (err as HttpErrorResponse)?.error?.error as string | undefined;
      this.error.set((code && BUNDLE_ERRORS[code]) || 'No se pudo guardar el paquete.');
    } finally {
      this.saving.set(false);
    }
  }
}
