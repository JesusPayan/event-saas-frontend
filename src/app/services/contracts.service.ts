
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

export interface GeneratedContract {
  id: number;
  quote_id: number;
  contract_number: string;
  status: 'draft' | 'active' | 'completed' | 'cancelled';
  client_id: number;
  event_id: number;
  currency: string;
  total: string;
  terms_conditions?: string | null;
}

// CTR-01: plantillas de contrato
export interface ContractTemplate {
  id: number;
  name: string;
  description: string | null;
  body: string;
  is_default: boolean;
  active: boolean;
  updated_at: string | null;
}

export interface TemplateVariable { key: string; description: string; }

export interface ContractTemplateInput {
  name?: string;
  description?: string | null;
  body?: string;
  is_default?: boolean;
  active?: boolean;
}

export interface ContractTermsResult {
  contract_id: number;
  terms_conditions: string | null;
  requires_new_document: boolean;
}

export interface ContractDocument {
  id: number;
  contract_id: number;
  version: number;
  sha256: string;
  byte_size: number;
  mime_type: string;
  is_final: boolean;
  created_at: string | null;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class ContractsService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = '/api/v1/contracts';

  /** CTR-01: ``templateId`` opcional; sin él aplica la predeterminada o los términos de la cotización. */
  createFromQuote(quoteId: number, templateId?: number | null) {
    return this.http.post<GeneratedContract>(
      this.endpoint,
      templateId ? { quote_id: quoteId, template_id: templateId } : { quote_id: quoteId }
    );
  }

  // ----- CTR-01 -----
  templates(includeInactive = false) {
    return this.http.get<{ items: ContractTemplate[]; variables: TemplateVariable[] }>(
      '/api/v1/contract-templates', { params: includeInactive ? { include_inactive: '1' } : {} });
  }

  createTemplate(payload: ContractTemplateInput) {
    return this.http.post<ContractTemplate>('/api/v1/contract-templates', payload);
  }

  updateTemplate(id: number, payload: ContractTemplateInput) {
    return this.http.patch<ContractTemplate>(`/api/v1/contract-templates/${id}`, payload);
  }

  archiveTemplate(id: number) {
    return this.http.delete<ContractTemplate>(`/api/v1/contract-templates/${id}`);
  }

  previewTemplate(id: number, contractId: number) {
    return this.http.get<{ terms_conditions: string }>(`/api/v1/contract-templates/${id}/preview`,
      { params: { contract_id: contractId } });
  }

  setTerms(contractId: number, payload: { template_id: number } | { terms_conditions: string }) {
    return this.http.put<ContractTermsResult>(`${this.endpoint}/${contractId}/terms`, payload);
  }

  getById(contractId: number) {
    return this.http.get<GeneratedContract>(
      `${this.endpoint}/${contractId}`
    );
  }

  finalizeDocument(contractId: number) {
    return this.http.post<ContractDocument>(
      `${this.endpoint}/${contractId}/documents/finalize`,
      {}
    );
  }
}
