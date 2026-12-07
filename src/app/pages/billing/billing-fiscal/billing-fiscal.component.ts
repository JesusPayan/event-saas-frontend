import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import {
  BillingInvoice, BillingService, FiscalProfile, INVOICE_STATUS_LABELS, Page, SatCatalogs,
} from '../billing.service';

const ERRORS: Record<string, string> = {
  required: 'Este dato es obligatorio.',
  invalid_value: 'Revisa el texto (sin < ni >).',
  invalid_rfc: 'RFC inválido: 12 caracteres (persona moral) o 13 (persona física), sin guiones.',
  generic_rfc_not_supported: 'Por ahora no se puede facturar a un RFC genérico.',
  invalid_tax_regime: 'Elige un régimen fiscal.',
  tax_regime_not_allowed_for_rfc: 'Ese régimen no corresponde al tipo de persona del RFC.',
  invalid_postal_code: 'El código postal debe tener 5 dígitos.',
  invalid_cfdi_use: 'Elige un uso del CFDI.',
  cfdi_use_not_allowed_for_regime: 'Ese uso del CFDI no se permite con el régimen elegido.',
  invalid_email: 'Correo inválido.',
};

const EMPTY: FiscalProfile = { rfc: '', legal_name: '', tax_regime: '', postal_code: '', cfdi_use: 'G03', email: '' };

/**
 * CFDI-01: datos fiscales de la empresa para las facturas de su suscripción a EasiAcc y lista de sus facturas
 * (`billing.manage`). Todo lo valida el servidor; aquí solo se filtran las opciones por tipo de persona.
 */
@Component({
  selector: 'app-billing-fiscal',
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
<section class="mx-auto w-full max-w-4xl space-y-6">
  <header>
    <h1 class="page-title">Datos de facturación</h1>
    <p class="page-subtitle">Datos fiscales para las facturas (CFDI) de tu suscripción a EasiAcc. Cópialos de tu
      constancia de situación fiscal.</p>
  </header>

  @if (loadError()) { <p class="alert-error" role="alert">{{ loadError() }}</p> }
  @if (!loading() && !invoicingEnabled()) {
    <p class="card text-sm text-slate-700">La emisión de facturas todavía no está disponible. Puedes dejar tus datos
      listos; las facturas se generarán cuando se active.</p>
  }

  <form class="card space-y-4" (ngSubmit)="save()" aria-labelledby="bf-title" novalidate>
    <h2 id="bf-title" class="text-lg font-semibold text-slate-900">Datos fiscales</h2>
    @if (error()) { <p class="alert-error" role="alert">{{ error() }}</p> }
    @if (message()) { <p class="alert-success" role="status">{{ message() }}</p> }
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="form-label" for="bf-rfc">RFC
        <input id="bf-rfc" class="form-control uppercase" name="rfc" [(ngModel)]="form.rfc" (ngModelChange)="onRfcInput()" maxlength="13" required
               autocomplete="off" [attr.aria-invalid]="field() === 'rfc'" /></label>
      <label class="form-label" for="bf-name">Nombre o razón social
        <input id="bf-name" class="form-control" name="legal_name" [(ngModel)]="form.legal_name" maxlength="254" required
               [attr.aria-invalid]="field() === 'legal_name'" />
        <span class="text-xs font-normal text-slate-500">Como aparece en la constancia, sin «S.A. de C.V.».</span></label>
      <label class="form-label" for="bf-regime">Régimen fiscal
        <select id="bf-regime" class="form-control" name="tax_regime" [(ngModel)]="form.tax_regime" required
                [attr.aria-invalid]="field() === 'tax_regime'">
          <option value="">Elige…</option>
          @for (r of regimes(); track r.code) { <option [value]="r.code">{{ r.code }} — {{ r.name }}</option> }
        </select></label>
      <label class="form-label" for="bf-cp">Código postal fiscal
        <input id="bf-cp" class="form-control" name="postal_code" [(ngModel)]="form.postal_code" maxlength="5"
               inputmode="numeric" required [attr.aria-invalid]="field() === 'postal_code'" /></label>
      <label class="form-label" for="bf-use">Uso del CFDI
        <select id="bf-use" class="form-control" name="cfdi_use" [(ngModel)]="form.cfdi_use" required
                [attr.aria-invalid]="field() === 'cfdi_use'">
          @for (u of uses(); track u.code) { <option [value]="u.code">{{ u.code }} — {{ u.name }}</option> }
        </select></label>
      <label class="form-label" for="bf-email">Correo para recibir facturas (opcional)
        <input id="bf-email" class="form-control" type="email" name="email" [(ngModel)]="form.email" maxlength="254"
               [attr.aria-invalid]="field() === 'email'" /></label>
    </div>
    <button type="submit" class="btn-primary" [disabled]="busy()">Guardar datos fiscales</button>
  </form>

  <section class="card space-y-3" aria-labelledby="bf-inv">
    <h2 id="bf-inv" class="text-lg font-semibold text-slate-900">Facturas</h2>
    @if (invoices(); as p) {
      @if (p.items.length === 0) {
        <p class="text-sm text-slate-600">Aún no hay facturas.</p>
      } @else {
        <ul class="divide-y divide-slate-100 text-sm">
          @for (i of p.items; track i.id) {
            <li class="py-2">
              <p class="font-semibold text-slate-800">{{ i.description }} · {{ i.currency }} {{ i.amount }}</p>
              <p class="text-slate-600">{{ label(i.status) }} · {{ i.created_at | date: 'mediumDate' }}
                @if (i.uuid) { · Folio fiscal <span class="font-mono text-xs">{{ i.uuid }}</span> }
                @if (i.test_mode) { <span class="text-amber-700">(prueba, sin validez fiscal)</span> }</p>
            </li>
          }
        </ul>
      }
    }
  </section>
</section>
`,
})
export class BillingFiscalComponent {
  private readonly api = inject(BillingService);
  form: FiscalProfile = { ...EMPTY };
  readonly catalogs = signal<SatCatalogs | null>(null);
  readonly invoicingEnabled = signal(false);
  readonly invoices = signal<Page<BillingInvoice> | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly loadError = signal('');
  readonly field = signal('');
  readonly message = signal('');
  private readonly rfcLength = signal(0);

  /** Regímenes del tipo de persona según la longitud del RFC (12 = moral, 13 = física); todos si aún no se sabe. */
  readonly regimes = computed(() => {
    const all = this.catalogs()?.tax_regimes ?? [];
    const len = this.rfcLength();
    return len === 12 ? all.filter(r => r.moral) : len === 13 ? all.filter(r => r.fisica) : all;
  });
  readonly uses = computed(() => this.catalogs()?.cfdi_uses ?? []);

  constructor() {
    void this.load();
  }

  label(status: string): string {
    return INVOICE_STATUS_LABELS[status] ?? status;
  }

  async load(): Promise<void> {
    try {
      const [profile, invoices] = await Promise.all([
        firstValueFrom(this.api.fiscalProfile()), firstValueFrom(this.api.invoices()),
      ]);
      this.catalogs.set(profile.catalogs);
      this.invoicingEnabled.set(profile.invoicing_enabled);
      if (profile.profile) this.form = { ...profile.profile, email: profile.profile.email ?? '' };
      this.rfcLength.set(this.form.rfc.length);
      this.invoices.set(invoices);
    } catch (err) {
      this.loadError.set(err instanceof HttpErrorResponse && err.status === 403
        ? 'Necesitas permiso para administrar la suscripción.' : 'No fue posible cargar los datos de facturación.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.field.set('');
    this.message.set('');
    const body: FiscalProfile = {
      rfc: this.form.rfc.trim().toUpperCase(), legal_name: this.form.legal_name.trim(),
      tax_regime: this.form.tax_regime, postal_code: this.form.postal_code.trim(), cfdi_use: this.form.cfdi_use,
      email: this.form.email?.trim() || null,
    };
    try {
      const r = await firstValueFrom(this.api.saveFiscalProfile(body));
      this.form = { ...r.profile, email: r.profile.email ?? '' };
      this.rfcLength.set(this.form.rfc.length);
      this.message.set(r.changed.length ? 'Datos fiscales guardados.' : 'Sin cambios.');
      this.invoices.set(await firstValueFrom(this.api.invoices()));
    } catch (err) {
      const e = err instanceof HttpErrorResponse ? err.error : null;
      this.field.set(e?.field ?? '');
      this.error.set(ERRORS[e?.error] ?? 'No fue posible guardar los datos fiscales.');
    } finally {
      this.busy.set(false);
    }
  }

  onRfcInput(): void {
    this.rfcLength.set(this.form.rfc.trim().length);
  }
}
