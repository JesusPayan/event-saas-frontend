
import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
  signal,
  computed
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin, finalize } from 'rxjs';

import {
  InventoryReservationsService,
  InventoryItem,
  InventoryAvailability,
  InventoryReservation
} from '../../../../services/inventory-reservations.service';

import { AuthService } from '../../../../services/auth.service';
import {
  BUNDLE_ERRORS,
  BundleAvailability,
  EventBundleReservation,
  InventoryBundle,
  InventoryBundlesService
} from '../../../../services/inventory-bundles.service';

/** INV-ADV-02: duraciones de apartado temporal ofrecidas (minutos). */
export const HOLD_OPTIONS = [
  { minutes: 60, label: '1 hora' },
  { minutes: 24 * 60, label: '24 horas' },
  { minutes: 72 * 60, label: '3 días' },
  { minutes: 7 * 24 * 60, label: '7 días' },
];
import { EventStatus } from '../../../../models/event.model';

import { EventInventoryMovementsComponent }
  from '../../event-inventory-movements/event-inventory-movements.component';

@Component({
  selector: 'app-event-inventory-reservations',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    EventInventoryMovementsComponent
  ],
  templateUrl: './event-inventory-reservations.component.html'
})
export class EventInventoryReservationsComponent
  implements OnChanges {

  @Input({ required: true }) eventId!: number;
  @Input({ required: true }) startsAt!: string;
  @Input({ required: true }) endsAt!: string;
  @Input({ required: true }) eventStatus!: EventStatus;

  private readonly service = inject(InventoryReservationsService);
  private readonly bundlesApi = inject(InventoryBundlesService);
  readonly auth = inject(AuthService);
  readonly holdOptions = HOLD_OPTIONS;

  /** Apartado temporal: null = reserva confirmada. */
  readonly holdMinutes = signal<number | null>(null);

  // INV-ADV-01: kits
  readonly bundles = signal<InventoryBundle[]>([]);
  readonly eventBundles = signal<EventBundleReservation[]>([]);
  readonly selectedBundleId = signal<number | null>(null);
  readonly bundleQuantity = signal(1);
  readonly bundleAvailability = signal<BundleAvailability | null>(null);
  private bundleVersion = 0;

  readonly currentBundle = computed(() =>
    this.eventBundles().find(b => b.bundle_id === this.selectedBundleId() && b.status === 'reserved'));
  /** El servidor ya calcula el total posible para este evento (incluye lo que tiene reservado). */
  readonly bundleMax = computed(() => this.bundleAvailability()?.bundles_available ?? 0);
  readonly canSaveBundle = computed(() =>
    this.canCreate() && !this.saving() && this.selectedBundleId() !== null && this.bundleAvailability() !== null
    && Number.isInteger(this.bundleQuantity()) && this.bundleQuantity() > 0
    && this.bundleQuantity() <= this.bundleMax());

  readonly items = signal<InventoryItem[]>([]);
  readonly reservations = signal<InventoryReservation[]>([]);
  readonly availability = signal<InventoryAvailability | null>(null);

  readonly loading = signal(false);
  readonly checking = signal(false);
  readonly saving = signal(false);

  readonly error = signal('');
  readonly success = signal('');

  readonly selectedItemId = signal<number | null>(null);
  readonly quantity = signal(1);
  readonly expandedReservationId = signal<number | null>(null);

  private loadVersion = 0;
  private availabilityVersion = 0;

  readonly activeReservations = computed(() =>
    this.reservations().filter(r => r.status === 'reserved' || this.isActiveHold(r))
  );

  /** Ya confirmada: no se puede volver apartado. */
  readonly holdAllowed = computed(() => this.currentReservation()?.status !== 'reserved');

  readonly currentReservation = computed(() =>
    this.activeReservations().find(
      r => r.inventory_item_id === this.selectedItemId()
    )
  );

  readonly availableForEvent = computed(() => {
    const available = this.availability()?.quantity_available ?? 0;
    const reserved = this.currentReservation()?.quantity ?? 0;
    return available + reserved;
  });

  readonly canCreate = computed(() =>
    this.auth.hasPermission('inventory.create') &&
    this.eventStatus !== 'cancelled' &&
    this.eventStatus !== 'completed'
  );

  readonly canCancel = computed(() =>
    this.auth.hasPermission('inventory.update') &&
    this.eventStatus !== 'cancelled' &&
    this.eventStatus !== 'completed' &&
    !this.saving()
  );

  readonly canSave = computed(() =>
    this.canCreate() &&
    !this.loading() &&
    !this.checking() &&
    !this.saving() &&
    this.selectedItemId() !== null &&
    this.availability() !== null &&
    this.availability()?.is_active !== false &&
    Number.isInteger(this.quantity()) &&
    this.quantity() > 0 &&
    this.quantity() <= this.availableForEvent()
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['eventId']) {
      this.selectedItemId.set(null);
      this.availability.set(null);
      this.reservations.set([]);
      this.expandedReservationId.set(null);
      this.loadData();
    } else if (changes['startsAt'] || changes['endsAt']) {
      this.refreshAvailability();
      this.refreshBundleAvailability();
    }
  }

  loadData(): void {
    if (!this.eventId) return;

    const version = ++this.loadVersion;
    const currentEventId = this.eventId;

    this.loading.set(true);
    this.error.set('');

    forkJoin({
      items: this.service.getItems(),
      reservations: this.service.getReservations(currentEventId),
      bundles: this.bundlesApi.list(),
      eventBundles: this.bundlesApi.eventReservations(currentEventId)
    })
      .pipe(finalize(() => {
        if (version === this.loadVersion) {
          this.loading.set(false);
        }
      }))
      .subscribe({
        next: result => {
          if (
            version !== this.loadVersion ||
            currentEventId !== this.eventId
          ) return;

          this.items.set(
            result.items.items.filter(item => item.is_active)
          );

          this.reservations.set(result.reservations);
          this.bundles.set(result.bundles.items);
          this.eventBundles.set(result.eventBundles.items);
          this.refreshAvailability();
          this.refreshBundleAvailability();
        },
        error: err => {
          if (version !== this.loadVersion) return;
          console.error('Error cargando inventario:', err);
          this.error.set('No se pudo cargar el inventario del evento.');
        }
      });
  }

  onItemChange(value: number | null): void {
    this.selectedItemId.set(value);
    this.quantity.set(this.currentReservation()?.quantity ?? 1);
    this.error.set('');
    this.success.set('');
    this.refreshAvailability();
  }

  refreshAvailability(): void {
    const version = ++this.availabilityVersion;
    const itemId = this.selectedItemId();

    this.availability.set(null);
    this.checking.set(false);

    if (
      itemId === null ||
      !this.startsAt ||
      !this.endsAt
    ) return;

    this.checking.set(true);

    this.service.getAvailability(
      itemId,
      this.startsAt,
      this.endsAt
    ).subscribe({
      next: result => {
        if (version !== this.availabilityVersion) return;
        this.availability.set(result);
        this.checking.set(false);
      },
      error: err => {
        if (version !== this.availabilityVersion) return;
        console.error('Error consultando disponibilidad:', err);
        this.error.set('No se pudo consultar la disponibilidad.');
        this.checking.set(false);
      }
    });
  }

  save(): void {
    if (!this.canSave()) return;

    const itemId = this.selectedItemId();
    if (itemId === null) return;

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    const hold = this.holdAllowed() ? this.holdMinutes() : null;

    this.service.saveReservation(
      this.eventId,
      itemId,
      this.quantity(),
      hold
    )
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: saved => {
          this.success.set(saved.status === 'held'
            ? 'Apartado guardado. Confírmalo antes de que venza para conservar las unidades.'
            : 'Reservación guardada correctamente.');
          this.holdMinutes.set(null);
          this.loadData();
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(
            err.error?.error === 'reservation_already_confirmed'
              ? 'La reservación ya está confirmada; no se puede convertir en apartado.'
              : err.status === 409
                ? 'No hay suficiente inventario para esta reservación.'
                : err.status === 403
                  ? 'No tienes permisos para guardar reservaciones.'
                  : 'No se pudo guardar la reservación.'
          );
          this.refreshAvailability();
        }
      });
  }

  cancel(reservation: InventoryReservation): void {
    if (!this.canCancel() || (reservation.status !== 'reserved' && reservation.status !== 'held')) return;

    if (!window.confirm(
      `¿Cancelar la reservación de ${reservation.quantity} unidades?`
    )) return;

    this.saving.set(true);
    this.error.set('');
    this.success.set('');

    this.service.cancelReservation(this.eventId, reservation.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Reservación cancelada correctamente.');
          this.loadData();
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(
            err.status === 409
              ? 'La reservación tiene movimientos pendientes.'
              : 'No se pudo cancelar la reservación.'
          );
        }
      });
  }

  toggleMovements(reservationId: number): void {
    this.expandedReservationId.update(current =>
      current === reservationId ? null : reservationId
    );
  }

  itemName(itemId: number): string {
    return this.items().find(item => item.id === itemId)?.name
      ?? `Artículo #${itemId}`;
  }

  itemSku(itemId: number): string {
    return this.items().find(item => item.id === itemId)?.sku ?? '';
  }

  // ---------------------------------------------------------------- INV-ADV-02 apartados

  isActiveHold(r: InventoryReservation): boolean {
    return r.status === 'held' && !!r.expires_at && new Date(r.expires_at).getTime() > Date.now();
  }

  statusLabel(r: InventoryReservation): string {
    if (r.status === 'reserved') return 'Reservado';
    if (r.status === 'held') return this.isActiveHold(r) ? 'Apartado' : 'Apartado vencido';
    if (r.status === 'expired') return 'Apartado vencido';
    return 'Cancelado';
  }

  confirmHold(r: InventoryReservation): void {
    if (!this.canCreate() || !this.isActiveHold(r)) return;
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    this.service.confirmHold(this.eventId, r.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Apartado confirmado como reservación.');
          this.loadData();
        },
        error: (err: HttpErrorResponse) => {
          const code = err.error?.error;
          this.error.set(code === 'hold_expired'
            ? 'El apartado ya venció; vuelve a reservar si aún hay disponibilidad.'
            : code === 'insufficient_inventory'
              ? 'Ya no hay suficiente inventario para confirmar el apartado.'
              : 'No se pudo confirmar el apartado.');
          this.loadData();
        }
      });
  }

  // ---------------------------------------------------------------- INV-ADV-01 kits

  onBundleChange(value: number | null): void {
    this.selectedBundleId.set(value);
    this.bundleQuantity.set(this.currentBundle()?.quantity ?? 1);
    this.error.set('');
    this.success.set('');
    this.refreshBundleAvailability();
  }

  refreshBundleAvailability(): void {
    const version = ++this.bundleVersion;
    const bundleId = this.selectedBundleId();
    this.bundleAvailability.set(null);
    if (bundleId === null || !this.eventId) return;
    this.bundlesApi.availabilityForEvent(bundleId, this.eventId).subscribe({
      next: result => { if (version === this.bundleVersion) this.bundleAvailability.set(result); },
      error: () => { if (version === this.bundleVersion) this.error.set('No se pudo consultar la disponibilidad del kit.'); }
    });
  }

  saveBundle(): void {
    const bundleId = this.selectedBundleId();
    if (!this.canSaveBundle() || bundleId === null) return;
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    this.bundlesApi.reserve(this.eventId, bundleId, this.bundleQuantity())
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Kit reservado: sus componentes se agregaron a las reservaciones del evento.');
          this.loadData();
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(this.bundleError(err));
          this.refreshBundleAvailability();
        }
      });
  }

  releaseBundle(b: EventBundleReservation): void {
    if (!this.canCancel() || b.status !== 'reserved') return;
    if (!window.confirm(`¿Liberar ${b.quantity} kit(s) «${b.bundle_name}»? Se restarán sus componentes.`)) return;
    this.saving.set(true);
    this.error.set('');
    this.success.set('');
    this.bundlesApi.release(this.eventId, b.bundle_id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Kit liberado.');
          this.loadData();
        },
        error: (err: HttpErrorResponse) => this.error.set(this.bundleError(err))
      });
  }

  bundleError(err: HttpErrorResponse): string {
    const code = err.error?.error as string | undefined;
    if (code && BUNDLE_ERRORS[code]) {
      const sku = err.error?.sku ? ` (${err.error.sku}: disponibles ${err.error.available})` : '';
      return BUNDLE_ERRORS[code] + (code === 'insufficient_inventory' ? sku : '');
    }
    return err.status === 403 ? 'No tienes permisos para esta acción.' : 'No se pudo guardar el kit.';
  }

  // ---------------------------------------------------------------- LOG-ADV-01 listas

  readonly downloading = signal<'preparation' | 'loading' | null>(null);

  downloadPickList(kind: 'preparation' | 'loading'): void {
    if (this.downloading()) return;
    this.downloading.set(kind);
    this.error.set('');
    this.service.downloadPickList(this.eventId, kind)
      .pipe(finalize(() => this.downloading.set(null)))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${kind === 'preparation' ? 'preparacion' : 'carga'}-evento-${this.eventId}.pdf`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: (err: HttpErrorResponse) => this.error.set(err.status === 403
          ? 'No tienes permiso para consultar el inventario.' : 'No se pudo generar la lista.')
      });
  }
}
