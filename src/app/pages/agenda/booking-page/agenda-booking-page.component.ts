import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { saveBlob } from '../../../services/agenda-appointments.service';
import {
  AgendaPublicService, BookingPageConfig, BookingPageUpdate, publicErrorMessage,
} from '../../../services/agenda-public.service';

/**
 * AGENDA-PUBLIC-01: página pública de reservas (dirección, publicar, textos, confirmación automática, precios y QR).
 * Qué se ofrece en línea se decide en cada servicio y profesional («Reserva en línea»); el servidor lo valida todo.
 */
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
            Los servicios con anticipo siempre requieren tu confirmación (el cobro en línea aún no está disponible).</span>
        </label>
        <label class="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="prices" class="mt-1" [(ngModel)]="form.show_prices" />
          <span><strong>Mostrar precios</strong> de servicios y anticipos.</span>
        </label>
        <label class="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" name="enabled" class="mt-1" [(ngModel)]="form.enabled" />
          <span><strong>Publicar la página.</strong> Mientras esté apagada, el enlace muestra «no disponible». Tus clientes
            pueden seguir cancelando sus citas desde su enlace privado.</span>
        </label>
      </fieldset>
      <p class="text-sm text-slate-500">Qué se ofrece: servicios y profesionales activos con «Reserva en línea», en sucursales activas
        (<a routerLink="/agenda/services" class="underline">Servicios</a>, <a routerLink="/agenda/professionals" class="underline">Profesionales</a>).
        Horarios según las <a routerLink="/agenda/settings/booking" class="underline">reglas de reserva</a>; tus clientes pueden
        cancelar o reprogramar hasta la anticipación mínima.</p>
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
  form = { slug: '', headline: '', welcome_text: '', auto_confirm: false, show_prices: true, enabled: false };

  ngOnInit(): void {
    this.api.getConfig().subscribe({
      next: c => this.apply(c),
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

  private apply(c: BookingPageConfig): void {
    this.config.set(c);
    this.form = { slug: c.slug, headline: c.headline ?? '', welcome_text: c.welcome_text ?? '',
      auto_confirm: c.auto_confirm, show_prices: c.show_prices, enabled: c.enabled };
  }

  save(): void {
    const f = this.form;
    const payload: BookingPageUpdate = {
      slug: f.slug.trim().toLowerCase(), headline: f.headline.trim() || null, welcome_text: f.welcome_text.trim() || null,
      auto_confirm: f.auto_confirm, show_prices: f.show_prices, enabled: f.enabled,
    };
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    this.api.updateConfig(payload).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: c => { this.apply(c); this.message.set(c.enabled ? 'Página guardada y publicada.' : 'Página guardada.'); },
      error: e => this.error.set(publicErrorMessage(e)),
    });
  }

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
