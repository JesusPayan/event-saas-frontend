import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

/** INV-ADV-01: paquetes de inventario (kits) y su reserva por evento. */
export interface BundleComponent {
  inventory_item_id: number;
  sku?: string;
  name?: string;
  quantity: number;
  is_active?: boolean;
}

export interface InventoryBundle {
  id: number;
  code: string;
  name: string;
  description: string | null;
  rental_price: string | null;
  is_active: boolean;
  components: BundleComponent[];
}

export interface BundlePayload {
  code?: string;
  name?: string;
  description?: string | null;
  rental_price?: string | null;
  is_active?: boolean;
  components?: { inventory_item_id: number; quantity: number }[];
}

export interface BundleAvailability {
  bundle_id: number;
  code: string;
  name: string;
  is_active: boolean;
  /** Con evento: total de paquetes que puede tener ese evento, contando los ya reservados. */
  bundles_available: number;
  bundles_reserved_in_event?: number;
  components: {
    inventory_item_id: number; sku: string; name: string; quantity_per_bundle: number;
    quantity_available: number; bundles_possible: number; is_active: boolean;
  }[];
}

export interface EventBundleReservation {
  id: number;
  event_id: number;
  bundle_id: number;
  bundle_code: string;
  bundle_name: string;
  quantity: number;
  status: 'reserved' | 'cancelled';
}

/** Mensajes para los códigos de error del servidor. */
export const BUNDLE_ERRORS: Record<string, string> = {
  validation_error: 'Revisa los datos del paquete: código, nombre y al menos un componente sin repetir.',
  duplicate_code: 'Ya existe un paquete con ese código.',
  item_not_found: 'Uno de los artículos ya no existe.',
  bundle_not_found: 'No encontramos el paquete.',
  bundle_in_use: 'El paquete tiene reservas activas; libéralas antes de cambiar sus componentes.',
  bundle_inactive: 'El paquete está inactivo.',
  item_inactive: 'Uno de los artículos del paquete está inactivo.',
  insufficient_inventory: 'No hay suficientes componentes disponibles para esa cantidad de paquetes.',
  component_on_hold: 'Uno de los componentes tiene un apartado temporal en este evento; confírmalo o cancélalo primero.',
  quantity_below_dispatched: 'No se puede reducir por debajo de lo ya entregado.',
  event_not_reservable: 'El evento está cancelado o terminado.',
  bundle_not_reserved: 'El paquete no está reservado en este evento.',
};

@Injectable({ providedIn: 'root' })
export class InventoryBundlesService {
  private readonly http = inject(HttpClient);
  private readonly api = '/api/v1';

  list(includeInactive = false) {
    const params = includeInactive ? new HttpParams().set('include_inactive', '1') : undefined;
    return this.http.get<{ items: InventoryBundle[] }>(`${this.api}/inventory/bundles`, { params });
  }
  get(id: number) { return this.http.get<InventoryBundle>(`${this.api}/inventory/bundles/${id}`); }
  create(payload: BundlePayload) { return this.http.post<InventoryBundle>(`${this.api}/inventory/bundles`, payload); }
  update(id: number, payload: BundlePayload) {
    return this.http.patch<InventoryBundle>(`${this.api}/inventory/bundles/${id}`, payload);
  }
  availabilityForEvent(id: number, eventId: number) {
    return this.http.get<BundleAvailability>(`${this.api}/inventory/bundles/${id}/availability`,
      { params: new HttpParams().set('event_id', String(eventId)) });
  }
  eventReservations(eventId: number) {
    return this.http.get<{ items: EventBundleReservation[] }>(`${this.api}/events/${eventId}/bundle-reservations`);
  }
  reserve(eventId: number, bundleId: number, quantity: number) {
    return this.http.post<EventBundleReservation>(`${this.api}/events/${eventId}/bundle-reservations`,
      { bundle_id: bundleId, quantity });
  }
  release(eventId: number, bundleId: number) {
    return this.http.patch<EventBundleReservation>(
      `${this.api}/events/${eventId}/bundle-reservations/${bundleId}/cancel`, {});
  }
}
