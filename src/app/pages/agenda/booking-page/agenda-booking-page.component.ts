import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { saveBlob } from '../../../services/agenda-appointments.service';
import {
  AgendaPublicService, BookingPageConfig, BookingPageUpdate, noticeLabel, publicErrorMessage,
} from '../../../services/agenda-public.service';

/**
 * AGENDA-PUBLIC-01: página pública de reservas (dirección, publicar, textos, confirmación automática, precios y QR).
 * Qué se ofrece en línea se decide en cada servicio y profesional («Reserva en línea»); el servidor lo valida todo.
 * AGENDA-PUBLIC-02: políticas de cancelación y aviso de privacidad del negocio (obligatorio para publicar). El negocio
 * es responsable de su aviso; EasiAcc no lo redacta.
 */
const NOTICE_OPTIONS = [0, 60, 120, 180, 360, 720, 1440, 2880, 4320, 10080];
@Component({
  selector: 'app-agenda-booking-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header>
    <h1 class="page-title">Página de reservas</h1>
    <p class="page-subtitle">Tus clientes eligen sucursal, servicio, profesional y horario, y reservan sin llamarte.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (config(); as c) {
    <div class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="rounded-full px-2 py-0.5 text-xs font-semibold"
          [class]="c.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'">
          {{ c.enabled ? 'Publicada' : (c.configured ? 'Sin publicar' : 'Aún no configurada') }}</span>
        @if (c.enabled) { <a class="text-sm font-semibold text-blue-700 underline" [href]="c.url" target="_blank" rel="noopener">Abrir página ↗</a> }
      </div>
      <p class="break-all text-sm text-slate-700"><span class="form-label inline">Enlace:</span> {{ c.url }}</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-secondary" (click)="copy(c.url)">Copiar enlace</button>
        <button type="button" class="btn-secondary" [disabled]="!c.configured" (click)="downloadQr('png')">Descargar QR (PNG)</button>
        <button type="button" class="btn-secondary" [disabled]="!c.configured" (click)="downloadQr('svg')">QR para imprenta (SVG)</button>
      </div>
      <p class="form-hint">Comparte el enlace en WhatsApp, redes sociales o tu sitio web; imprime el QR para tu mostrador.</p>
    </div>

    <form class="card space-y-5" (ngSubmit)="save()">
      <fieldset class="space-y-5" [disabled]="!canManage() || saving()">
        <legend class="sr-only">Configuración de la página</legend>
        <div>
          <label class="form-label" for="bp-slug">Dirección de la página</label>
          <input id="bp-slug" name="slug" class="form-control max-w-md" maxlength="60" [(ngModel)]="form.slug" />
          <p class="form-hint">Minúsculas, números y guiones; por ejemplo «barberia-centro». Si la cambias, el enlace anterior deja de funcionar.</p>
        </div>
        <div>
          <label class="form-label" for="bp-headline">Título</label>
          <input id="bp-headline" name="headline" class="form-control" maxlength="120" [(ngModel)]="form.headline" />
        </div>
        <div>
          <label class="form-label" for="bp-welcome">Mensaje de bienvenida</label>
          <textarea id="bp-welcome" name="welcome" rows="3" maxlength="500" class="form-control" [(ngModel)]="form.welcome_text"></textarea>
        </div>
        <label class="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="auto" class="mt-1" [(ngModel)]="form.auto_confirm" />
          <span><strong>Confirmar automáticamente.</strong> Si no, las reservas en línea llegan como «Pendiente de confirmar».
            Con anticipo en línea, la cita se confirma al pagarse (o queda pendiente de tu confirmación si esta opción está apagada).</span>
        </label>
        <fieldset class="space-y-3 rounded-lg border border-slate-200 p-4">
          <legend class="px-1 text-sm font-semibold text-slate-900">Anticipos</legend>
          <label class="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="online_deposits" class="mt-1" [(ngModel)]="form.online_deposits"
              [disabled]="!c.online_payments_available && !form.online_deposits" />
            <span><strong>Cobrar el anticipo en línea</strong> con tu cuenta de Mercado Pago. El horario queda apartado mientras el
              cliente paga; si no paga a tiempo, se libera.</span>
          </label>
          @if (!c.online_payments_available) {
            <p class="form-hint">No disponible: el cobro en línea debe estar activo en la plataforma y tu cuenta de Mercado Pago conectada
              (<a routerLink="/settings/payments" class="underline">Cobros en línea</a>). Mientras tanto, los servicios con anticipo
              llegan como «Pendiente de confirmar» y cobras en tu negocio.</p>
          }
          <div>
            <label class="form-label" for="bp-hold">Tiempo para pagar el anticipo</label>
            <select id="bp-hold" name="hold" class="form-control max-w-xs" [(ngModel)]="form.deposit_hold_minutes">
              @for (m of holdOptions; track m) { <option [ngValue]="m">{{ m < 60 ? m + ' minutos' : (m / 60) + (m === 60 ? ' hora' : ' horas') }}</option> }
            </select>
          </div>
        </fieldset>
        <label class="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="prices" class="mt-1" [(ngModel)]="form.show_prices" />
          <span><strong>Mostrar precios</strong> de servicios y anticipos.</span>
        </label>
        <fieldset class="space-y-4 rounded-lg border border-slate-200 p-4">
          <legend class="px-1 text-sm font-semibold text-slate-900">Políticas y privacidad</legend>
          <div>
            <label class="form-label" for="bp-notice">Cancelar o cambiar en línea hasta</label>
            <select id="bp-notice" name="notice" class="form-control max-w-xs" [(ngModel)]="form.cancel_notice_minutes">
              <option [ngValue]="null">La anticipación mínima de reserva ({{ noticeText(minAdvance(c)) }})</option>
              @for (m of noticeOptions; track m) { <option [ngValue]="m">{{ noticeText(m) }}</option> }
            </select>
            <p class="form-hint">Pasado ese momento, tus clientes deben comunicarse contigo para cambiar o cancelar.</p>
          </div>
          <div>
            <label class="form-label" for="bp-resch">Cambios de horario en línea por cita</label>
            <select id="bp-resch" name="resch" class="form-control max-w-xs" [(ngModel)]="form.max_online_reschedules">
              @for (n of rescheduleOptions; track n) { <option [ngValue]="n">{{ n === 0 ? 'Ninguno (solo cancelar)' : n }}</option> }
            </select>
            <p class="form-hint">Los cambios que hagas tú desde el panel no cuentan.</p>
          </div>
          <div>
            <label class="form-label" for="bp-policy">Política de cancelación (opcional)</label>
            <textarea id="bp-policy" name="policy" rows="3" maxlength="3000" class="form-control" [(ngModel)]="form.policy_text"
              placeholder="Por ejemplo: qué pasa con el anticipo si cancelas tarde o no llegas."></textarea>
          </div>
          <div>
            <label class="form-label" for="bp-privacy-url">Enlace a tu aviso de privacidad</label>
            <input id="bp-privacy-url" name="privacy_url" type="url" inputmode="url" class="form-control" maxlength="300"
              placeholder="https://" [(ngModel)]="form.privacy_url" />
          </div>
          <div>
            <label class="form-label" for="bp-privacy-text">…o el texto de tu aviso de privacidad</label>
            <textarea id="bp-privacy-text" name="privacy_text" rows="5" maxlength="10000" class="form-control" [(ngModel)]="form.privacy_text"></textarea>
            <p class="form-hint">Tu negocio es el responsable de los datos que tus clientes te dan al reservar; EasiAcc no redacta
              tu aviso. Te recomendamos que lo revise un especialista.</p>
          </div>
          @if (!hasNotice()) {
            <p class="rounded-md bg-amber-50 p-2 text-sm text-amber-800" role="note">Para publicar la página necesitas un aviso de privacidad (enlace https o texto).</p>
          }
          <p class="form-hint">Tus clientes aceptan la política y el aviso al reservar. Cada cita guarda la versión aceptada; si
            los cambias, las citas ya reservadas conservan la que aceptaron.</p>
        </fieldset>
        <label class="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="enabled" class="mt-1" [(ngModel)]="form.enabled" />
          <span><strong>Publicar la página.</strong> Mientras esté apagada, el enlace muestra «no disponible». Tus clientes
            pueden seguir cancelando sus citas desde su enlace privado.</span>
        </label>
      </fieldset>
      <p class="text-sm text-slate-500">Qué se ofrece: servicios y profesionales activos con «Reserva en línea», en sucursales activas
        (<a routerLink="/agenda/services" class="underline">Servicios</a>, <a routerLink="/agenda/professionals" class="underline">Profesionales</a>).
        Horarios según las <a routerLink="/agenda/settings/booking" class="underline">reglas de reserva</a>.</p>
      @if (canManage()) {
        <div class="flex justify-end"><button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar' }}</button></div>
      }
    </form>
  } @else if (!error()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  }
</section>
`,
})
export class AgendaBookingPageComponent implements OnInit {
  private readonly api = inject(AgendaPublicService);
  private readonly auth = inject(AuthService);

  readonly config = signal<BookingPageConfig | null>(null);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.settings.manage') && !this.auth.delegatedAccess());
  noticeOptions = NOTICE_OPTIONS;
  readonly rescheduleOptions = [0, 1, 2, 3, 4, 5];
  form = {
    slug: '', headline: '', welcome_text: '', auto_confirm: false, show_prices: true, enabled: false,
    privacy_url: '', privacy_text: '', policy_text: '', cancel_notice_minutes: null as number | null, max_online_reschedules: 2,
    online_deposits: false, deposit_hold_minutes: 30,
  };
  holdOptions = [15, 30, 60, 120, 240, 720, 1440];

  ngOnInit(): void {
    this.api.getConfig().subscribe({
      next: c => this.apply(c),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  private apply(c: BookingPageConfig): void {
    this.config.set(c);
    this.form = { slug: c.slug, headline: c.headline ?? '', welcome_text: c.welcome_text ?? '',
      auto_confirm: c.auto_confirm, show_prices: c.show_prices, enabled: c.enabled,
      privacy_url: c.privacy_url ?? '', privacy_text: c.privacy_text ?? '', policy_text: c.policy_text ?? '',
      cancel_notice_minutes: c.cancel_notice_minutes, max_online_reschedules: c.max_online_reschedules,
      online_deposits: c.online_deposits, deposit_hold_minutes: c.deposit_hold_minutes };
    if (!this.holdOptions.includes(c.deposit_hold_minutes)) {
      this.holdOptions = [...this.holdOptions, c.deposit_hold_minutes].sort((a, b) => a - b);
    }
    if (c.cancel_notice_minutes !== null && !NOTICE_OPTIONS.includes(c.cancel_notice_minutes)) {
      this.noticeOptions = [...NOTICE_OPTIONS, c.cancel_notice_minutes].sort((a, b) => a - b);
    }
  }

  save(): void {
    const f = this.form;
    const payload: BookingPageUpdate = {
      slug: f.slug.trim().toLowerCase(), headline: f.headline.trim() || null, welcome_text: f.welcome_text.trim() || null,
      auto_confirm: f.auto_confirm, show_prices: f.show_prices, enabled: f.enabled,
      privacy_url: f.privacy_url.trim() || null, privacy_text: f.privacy_text.trim() || null,
      policy_text: f.policy_text.trim() || null, cancel_notice_minutes: f.cancel_notice_minutes,
      max_online_reschedules: f.max_online_reschedules, deposit_hold_minutes: f.deposit_hold_minutes,
      // Solo se envía si cambió: encenderlo exige que el cobro en línea esté disponible.
      ...(f.online_deposits !== this.config()?.online_deposits ? { online_deposits: f.online_deposits } : {}),
    };
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    this.api.updateConfig(payload).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: c => { this.apply(c); this.message.set(c.enabled ? 'Página guardada y publicada.' : 'Página guardada.'); },
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  hasNotice(): boolean { return !!(this.form.privacy_url.trim() || this.form.privacy_text.trim()); }

  /** Aviso usado cuando no se fija uno propio: la anticipación mínima de las reglas de reserva. */
  minAdvance(c: BookingPageConfig): number { return c.min_advance_minutes; }

  noticeText(minutes: number): string { return noticeLabel(minutes); }

  copy(url: string): void {
    navigator.clipboard?.writeText(url).then(() => this.message.set('Enlace copiado.'), () => undefined);
  }

  downloadQr(format: 'png' | 'svg'): void {
    const slug = this.config()?.slug ?? 'reservas';
    this.api.qr(format).subscribe({
      next: blob => saveBlob(blob, `reservas-${slug}.${format}`),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }
}
