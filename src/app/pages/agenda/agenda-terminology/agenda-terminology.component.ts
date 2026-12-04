import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { SuiteService, SuiteTerminology, TerminologyUpdate } from '../../../services/suite.service';

const TERM_LABELS: Record<string, string> = {
  professional: 'Quien atiende', service: 'Lo que ofreces', appointment: 'Lo que se agenda',
  client: 'Quien reserva', branch: 'Ubicación', resource: 'Espacio o equipo',
};
const PRESET_LABELS: Record<string, string> = {
  barbershop: 'Barbería', beauty_salon: 'Salón de belleza / estética', spa: 'Spa o centro de masajes',
  nails: 'Salón de uñas', tattoo: 'Estudio de tatuajes', fitness: 'Entrenamiento personal', academy: 'Academia',
  auto_shop: 'Taller automotriz', space_rental: 'Renta de espacios',
};
const ERRORS: Record<string, string> = {
  invalid_term: 'Usa solo letras, espacios, punto o guion (máximo 40 caracteres).',
  unknown_term: 'Término no reconocido.', invalid_preset: 'Giro no reconocido.', invalid_fields: 'Solicitud inválida.',
  app_access_denied: 'Tu empresa no tiene acceso a EasiAcc Agenda.', forbidden: 'No tienes permiso para cambiar la terminología.',
};

interface Row { key: string; label: string; singular: string; plural: string; defaultSingular: string; defaultPlural: string; }

/** AGENDA-CORE-01: terminología configurable de EasiAcc Agenda (por empresa). */
@Component({
  selector: 'app-agenda-terminology',
  standalone: true,
  imports: [FormsModule],
  template: `
<section class="mx-auto w-full max-w-3xl space-y-6">
  <header>
    <h1 class="page-title">Terminología</h1>
    <p class="page-subtitle">Adapta los nombres que verán tu equipo y tus clientes en EasiAcc Agenda.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  @if (loading()) {
    <div class="card text-sm text-slate-500" aria-busy="true">Cargando…</div>
  } @else if (data()) {
    @if (canManage() && presets().length) {
      <div class="card space-y-3">
        <label class="form-label" for="preset">Sugerencias por giro</label>
        <div class="flex flex-wrap gap-2">
          <select id="preset" class="form-control max-w-xs" [(ngModel)]="preset" name="preset">
            <option value="">Elige un giro…</option>
            @for (p of presets(); track p) { <option [value]="p">{{ presetLabel(p) }}</option> }
          </select>
          <button type="button" class="btn-secondary" (click)="applyPreset()" [disabled]="!preset || saving()">Aplicar sugerencia</button>
        </div>
        <p class="form-hint">Solo cambia los términos que define el giro; puedes ajustarlos después.</p>
      </div>
    }

    <form class="card space-y-4" (ngSubmit)="save()">
      <div class="hidden grid-cols-[1fr_1fr_1fr] gap-3 text-xs font-semibold uppercase text-slate-500 sm:grid">
        <span>Concepto</span><span>Singular</span><span>Plural</span>
      </div>
      @for (row of rows(); track row.key) {
        <div class="grid gap-2 border-b border-slate-100 pb-3 sm:grid-cols-[1fr_1fr_1fr] sm:items-center sm:gap-3">
          <div>
            <p class="text-sm font-medium text-slate-900">{{ row.label }}</p>
            <p class="text-xs text-slate-500">Predeterminado: {{ row.defaultSingular }} / {{ row.defaultPlural }}</p>
          </div>
          <div>
            <label class="sr-only" [for]="'s-' + row.key">{{ row.label }} en singular</label>
            <input class="form-control" [id]="'s-' + row.key" [name]="'s-' + row.key" maxlength="40" required
              [(ngModel)]="row.singular" [disabled]="!canManage()" />
          </div>
          <div>
            <label class="sr-only" [for]="'p-' + row.key">{{ row.label }} en plural</label>
            <input class="form-control" [id]="'p-' + row.key" [name]="'p-' + row.key" maxlength="40" required
              [(ngModel)]="row.plural" [disabled]="!canManage()" />
          </div>
        </div>
      }
      @if (canManage()) {
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn-secondary" (click)="restoreDefaults()" [disabled]="saving()">Restablecer todo</button>
          <button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar cambios' }}</button>
        </div>
      } @else {
        <p class="text-sm text-slate-500">Solo quien configura la agenda puede cambiar estos términos.</p>
      }
    </form>
  }
</section>
`,
})
export class AgendaTerminologyComponent implements OnInit {
  private readonly suite = inject(SuiteService);
  private readonly auth = inject(AuthService);

  readonly data = signal<SuiteTerminology | null>(null);
  readonly rows = signal<Row[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);
  readonly presets = computed(() => this.data()?.presets ?? []);
  readonly canManage = computed(() => this.auth.hasPermission('agenda.settings.manage') && !this.auth.delegatedAccess());
  preset = '';

  ngOnInit(): void {
    this.suite.getAgendaTerminology().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: d => this.apply(d),
      error: e => this.fail(e),
    });
  }

  presetLabel(code: string): string { return PRESET_LABELS[code] ?? code; }

  save(): void {
    const terms: Record<string, { singular: string; plural: string }> = {};
    for (const row of this.rows()) terms[row.key] = { singular: row.singular, plural: row.plural };
    this.send({ terms }, 'Terminología guardada.');
  }

  applyPreset(): void {
    if (this.preset) this.send({ preset: this.preset }, 'Sugerencia aplicada.');
  }

  restoreDefaults(): void {
    const terms: Record<string, null> = {};
    for (const row of this.rows()) terms[row.key] = null;
    this.send({ terms }, 'Se restablecieron los términos predeterminados.');
  }

  private send(payload: TerminologyUpdate, ok: string): void {
    this.saving.set(true);
    this.error.set(null);
    this.message.set(null);
    this.suite.updateAgendaTerminology(payload).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: d => { this.apply(d); this.message.set(ok); this.preset = ''; },
      error: e => this.fail(e),
    });
  }

  private apply(d: SuiteTerminology): void {
    this.data.set(d);
    this.rows.set(Object.entries(d.terms).map(([key, t]) => ({
      key, label: TERM_LABELS[key] ?? key, singular: t.singular, plural: t.plural,
      defaultSingular: t.default_singular, defaultPlural: t.default_plural,
    })));
  }

  private fail(e: HttpErrorResponse): void {
    const code = e.error?.error as string | undefined;
    this.error.set((code && ERRORS[code]) || 'No se pudo completar la operación. Inténtalo de nuevo.');
  }
}
