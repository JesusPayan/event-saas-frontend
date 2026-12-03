import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ContractTemplate, ContractsService, TemplateVariable } from '../../../services/contracts.service';

const ERRORS: Record<string, string> = {
  duplicate_name: 'Ya existe una plantilla con ese nombre.',
  invalid_name: 'Escribe un nombre de hasta 120 caracteres.',
  invalid_body: 'El texto de la plantilla es obligatorio (máximo 20,000 caracteres).',
  too_many_templates: 'Alcanzaste el máximo de 50 plantillas.'
};

/** CTR-01: plantillas de cláusulas de contrato con variables. */
@Component({
  selector: 'app-contract-templates',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
<section class="mx-auto w-full max-w-6xl space-y-6">
  <header>
    <a routerLink="/contracts" class="text-sm font-medium text-blue-600 hover:text-blue-700">← Volver a contratos</a>
    <h1 class="page-title mt-2">Plantillas de contrato</h1>
    <p class="page-subtitle">Cláusulas reutilizables. Las variables se llenan con los datos de cada contrato al generarlo.</p>
  </header>

  @if (error()) { <div role="alert" class="alert-error">{{ error() }}</div> }
  @if (message()) { <div role="status" class="alert-success">{{ message() }}</div> }

  <div class="grid gap-6 lg:grid-cols-3">
    <div class="card space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-semibold text-slate-900">Plantillas</h2>
        @if (canManage()) { <button type="button" class="btn-secondary" (click)="startNew()">+ Nueva</button> }
      </div>
      @for (t of templates(); track t.id) {
        <button type="button" (click)="edit(t)" class="block w-full rounded-lg border p-3 text-left hover:border-blue-400"
          [class.border-blue-500]="editingId() === t.id" [class.border-slate-200]="editingId() !== t.id">
          <span class="block font-medium text-slate-900">{{ t.name }}</span>
          @if (t.is_default) { <span class="text-xs font-semibold text-emerald-700">Predeterminada</span> }
          @if (t.description) { <span class="block text-xs text-slate-500">{{ t.description }}</span> }
        </button>
      } @empty {
        <p class="text-sm text-slate-500">Aún no tienes plantillas.</p>
      }
    </div>

    @if (editing()) {
      <form class="card space-y-4 lg:col-span-2" (ngSubmit)="save()">
        <label class="form-label">Nombre *
          <input class="form-control" name="name" [(ngModel)]="name" maxlength="120" required [disabled]="!canManage()">
        </label>
        <label class="form-label">Descripción
          <input class="form-control" name="description" [(ngModel)]="description" maxlength="500" [disabled]="!canManage()">
        </label>
        <label class="form-label">Texto de la plantilla *
          <textarea #bodyArea class="form-control font-mono text-sm" name="body" rows="14" [(ngModel)]="body"
            maxlength="20000" [disabled]="!canManage()"></textarea>
        </label>
        @if (canManage()) {
          <div>
            <p class="mb-2 text-xs font-medium text-slate-600">Insertar variable</p>
            <div class="flex flex-wrap gap-2">
              @for (v of variables(); track v.key) {
                <button type="button" (click)="insert(v.key)" [title]="v.description"
                  class="rounded-full border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:border-blue-400">{{ '{{' + v.key + '}}' }}</button>
              }
            </div>
          </div>
          <label class="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="isDefault" [(ngModel)]="isDefault"> Usar como predeterminada al generar contratos
          </label>
          <div class="flex flex-wrap justify-between gap-3">
            @if (editingId()) {
              <button type="button" class="text-sm font-medium text-red-700 hover:underline" (click)="archive()" [disabled]="busy()">Archivar</button>
            } @else { <span></span> }
            <div class="flex gap-3">
              <button type="button" class="btn-secondary" (click)="editing.set(false)" [disabled]="busy()">Cancelar</button>
              <button type="submit" class="btn-primary" [disabled]="busy()">{{ busy() ? 'Guardando…' : 'Guardar plantilla' }}</button>
            </div>
          </div>
        }
        <p class="text-xs text-slate-500">EasiAcc no redacta cláusulas legales: revisa el contenido de tus contratos con tu asesor.</p>
      </form>
    } @else {
      <div class="card text-sm text-slate-500 lg:col-span-2">Selecciona una plantilla o crea una nueva.</div>
    }
  </div>
</section>
`
})
export class ContractTemplatesComponent implements OnInit {
  private readonly api = inject(ContractsService);
  private readonly auth = inject(AuthService);
  @ViewChild('bodyArea') bodyArea?: ElementRef<HTMLTextAreaElement>;

  readonly templates = signal<ContractTemplate[]>([]);
  readonly variables = signal<TemplateVariable[]>([]);
  readonly editing = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly canManage = computed(() => this.auth.hasPermission('contracts.update'));

  name = '';
  description = '';
  body = '';
  isDefault = false;

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.templates().subscribe({
      next: r => { this.templates.set(r.items); this.variables.set(r.variables); },
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  startNew(): void {
    this.editingId.set(null);
    this.name = '';
    this.description = '';
    this.body = 'El presente contrato {{contrato.numero}} se celebra entre {{empresa.nombre}} y {{cliente.nombre}} '
      + 'para el evento «{{evento.nombre}}» el {{evento.fecha}}, por un total de {{contrato.total}}.\n\n'
      + '{{cotizacion.condiciones}}\n\nCalendario de pagos:\n{{calendario_pagos}}';
    this.isDefault = false;
    this.editing.set(true);
  }

  edit(t: ContractTemplate): void {
    this.editingId.set(t.id);
    this.name = t.name;
    this.description = t.description ?? '';
    this.body = t.body;
    this.isDefault = t.is_default;
    this.editing.set(true);
  }

  /** Inserta la variable en la posición del cursor del texto. */
  insert(key: string): void {
    const token = `{{${key}}}`;
    const area = this.bodyArea?.nativeElement;
    const start = area?.selectionStart ?? this.body.length;
    const end = area?.selectionEnd ?? this.body.length;
    this.body = this.body.slice(0, start) + token + this.body.slice(end);
    setTimeout(() => { area?.focus(); area?.setSelectionRange(start + token.length, start + token.length); });
  }

  save(): void {
    if (!this.canManage() || this.busy()) return;
    const payload = { name: this.name.trim(), description: this.description.trim() || null, body: this.body,
      is_default: this.isDefault };
    const id = this.editingId();
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    (id ? this.api.updateTemplate(id, payload) : this.api.createTemplate(payload))
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: saved => { this.message.set('Plantilla guardada.'); this.editingId.set(saved.id); this.load(); },
        error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
      });
  }

  archive(): void {
    const id = this.editingId();
    if (!id || !this.canManage() || !confirm('¿Archivar esta plantilla? Los contratos ya generados no cambian.')) return;
    this.busy.set(true);
    this.api.archiveTemplate(id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.message.set('Plantilla archivada.'); this.editing.set(false); this.load(); },
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  private describe(err: HttpErrorResponse): string {
    const code = typeof err.error?.error === 'string' ? err.error.error : '';
    if (code === 'unknown_variables') {
      return `Variables no reconocidas: ${(err.error?.variables ?? []).join(', ')}.`;
    }
    if (ERRORS[code]) return ERRORS[code];
    if (err.status === 403) return 'No tienes permisos para esta operación.';
    return 'Ocurrió un error de comunicación.';
  }
}
