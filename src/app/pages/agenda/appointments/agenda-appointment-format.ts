/** AGENDA-BOOKING-02: utilidades de presentación de citas (no calculan disponibilidad ni precios). */

/** Fecha local (AAAA-MM-DD) de un instante en la zona IANA de la sucursal. */
export function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone })
    .format(new Date(iso));
}

export function money(value: string | null, currency: string | null): string {
  if (value === null) return '—';
  return Number(value).toLocaleString('es-MX', { style: 'currency', currency: currency || 'MXN' });
}

export function dateTimeLabel(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso));
}
