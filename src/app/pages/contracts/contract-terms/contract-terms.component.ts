import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { ContractTemplate, ContractsService, GeneratedContract } from '../../../services/contracts.service';

const ERRORS: Record<string, string> = {
  contract_not_editable: 'Solo se pueden modificar los términos de contratos en borrador.',
  contract_has_signature_requests: 'El contrato ya tiene invitaciones de firma; sus términos no se pueden modificar.',
  contract_template_inactive: 'La plantilla está archivada.',
  invalid_terms: 'El texto no puede exceder 20,000 caracteres.'
};

/** CTR-01: términos del contrato (aplicar plantilla o editar el texto) antes de generar el documento de firma. */
@Component({
  selector: 'app-contract-terms',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
@if (contract(); as c) {
  <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-slate-900">Términos del contrato</h2>
        <p class="mt-1 text-sm text-slate-500">
          @if (editable()) { Puedes aplicar una plantilla o editar el texto mientras el contrato esté en borrador. }
          @else { Los términos quedan fijos una vez enviado a firma o activado. }
        </p>
      </div>
      @if (editable() && !editingText()) {
        <button type="button" class="text-sm font-medium text-blue-700 hover:underline" (click)="startEdit()">Editar texto</button>
      }
    </div>

    @if (error()) { <p role="alert" class="mt-3 text-sm text-red-700">{{ error() }}</p> }
    @if (message()) { <p role="status" class="mt-3 text-sm text-emerald-700">{{ message() }}</p> }

    @if (editable() && templates().length && !editingText()) {
      <div class="mt-4 flex flex-wrap items-end gap-3">
        <label class="block text-sm font-medium text-slate-700">Plantilla
          <select class="mt-1 block rounded-lg border border-slate-300 p-2 text-sm" name="templateId"
            [ngModel]="templateId()" (ngModelChange)="templateId.set($event); preview.set(null)">
            <option [ngValue]="null">Selecciona…</option>
            @for (t of templates(); track t.id) { <option [ngValue]="t.id">{{ t.name }}</option> }
          </select>
        </label>
        <button type="button" class="btn-secondary" (click)="loadPreview()" [disabled]="!templateId() || busy()">Vista previa</button>
        <button type="button" class="btn-primary" (click)="applyTemplate()" [disabled]="!templateId() || busy()">Aplicar plantilla</button>
        <a routerLink="/contracts/templates" class="text-sm text-blue-700 hover:underline">Administrar plantillas</a>
      </div>
    }

    @if (editingText()) {
      <textarea class="mt-4 w-full rounded-lg border border-slate-300 p-3 text-sm" rows="12" name="terms"
        [(ngModel)]="draft" maxlength="20000"></textarea>
      <div class="mt-3 flex justify-end gap-3">
        <button type="button" class="btn-secondary" (click)="editingText.set(false)" [disabled]="busy()">Cancelar</button>
        <button type="button" class="btn-primary" (click)="saveText()" [disabled]="busy()">Guardar términos</button>
      </div>
    } @else {
      <div class="mt-4 max-h-80 overflow-y-auto whitespace-pre-line rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
        {{ preview() ?? (c.terms_conditions || 'Sin términos registrados.') }}
      </div>
      @if (preview()) { <p class="mt-2 text-xs text-amber-700">Vista previa: aún no se aplica al contrato.</p> }
    }
  </section>
}
`
})
export class ContractTermsComponent implements OnInit {
  private readonly api = inject(ContractsService);
  private readonly auth = inject(AuthService);
  readonly contractId = input.required<number>();

  readonly contract = signal<GeneratedContract | null>(null);
  readonly templates = signal<ContractTemplate[]>([]);
  readonly templateId = signal<number | null>(null);
  readonly preview = signal<string | null>(null);
  readonly editingText = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly editable = computed(() => this.contract()?.status === 'draft' && this.auth.hasPermission('contracts.update'));
  draft = '';

  ngOnInit(): void {
    this.api.getById(this.contractId()).subscribe({ next: c => this.contract.set(c), error: () => this.contract.set(null) });
    this.api.templates().subscribe({ next: r => this.templates.set(r.items), error: () => this.templates.set([]) });
  }

  startEdit(): void {
    this.draft = this.contract()?.terms_conditions ?? '';
    this.preview.set(null);
    this.editingText.set(true);
  }

  loadPreview(): void {
    const id = this.templateId();
    if (!id) return;
    this.api.previewTemplate(id, this.contractId()).subscribe({
      next: r => this.preview.set(r.terms_conditions),
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  applyTemplate(): void {
    const id = this.templateId();
    if (!id || !this.editable()) return;
    if (!confirm('¿Reemplazar los términos actuales con la plantilla?')) return;
    this.save({ template_id: id });
  }

  saveText(): void {
    if (!this.editable()) return;
    this.save({ terms_conditions: this.draft });
  }

  private save(payload: { template_id: number } | { terms_conditions: string }): void {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.api.setTerms(this.contractId(), payload).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: r => {
        this.contract.update(c => c ? { ...c, terms_conditions: r.terms_conditions } : c);
        this.preview.set(null);
        this.editingText.set(false);
        this.message.set(r.requires_new_document
          ? 'Términos guardados. Genera una nueva versión del documento antes de enviarlo a firma.'
          : 'Términos guardados.');
      },
      error: (err: HttpErrorResponse) => this.error.set(this.describe(err))
    });
  }

  private describe(err: HttpErrorResponse): string {
    const code = typeof err.error?.error === 'string' ? err.error.error : '';
    if (ERRORS[code]) return ERRORS[code];
    if (err.status === 403) return 'No tienes permisos para esta operación.';
    return 'Ocurrió un error de comunicación.';
  }
}
