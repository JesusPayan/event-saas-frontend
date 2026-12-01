import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../shared/components/page-header/page-header';
import { REQUEST_STATUS_LABELS, RequestRow, SOURCE_LABELS, WebsiteService } from '../../services/website.service';

/** WEB-01: solicitudes de cotización recibidas desde la página web (prospectos). */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, RouterLink, DatePipe],
  templateUrl: './website-requests.component.html' })
export class WebsiteRequestsComponent {
  private readonly api = inject(WebsiteService);
  readonly items = signal<RequestRow[]>([]);
  readonly counts = signal<Record<string, number>>({});
  readonly total = signal(0);
  readonly page = signal(1);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly statusLabels = REQUEST_STATUS_LABELS;
  readonly sourceLabels = SOURCE_LABELS;
  readonly statuses = Object.keys(REQUEST_STATUS_LABELS);
  readonly sources = Object.keys(SOURCE_LABELS);
  filters = { status: 'open', source: '', search: '', assigned: '' };

  constructor() { void this.load(); }

  async load(page = 1): Promise<void> {
    this.loading.set(true);
    try {
      const r = await firstValueFrom(this.api.requests({ ...this.filters, page }));
      this.items.set(r.items);
      this.counts.set(r.counts);
      this.total.set(r.total);
      this.page.set(r.page);
    } catch {
      this.error.set('No se pudieron cargar las solicitudes.');
    } finally {
      this.loading.set(false);
    }
  }

  pendingCount(): number { return (this.counts()['new'] ?? 0) + (this.counts()['pending_contact'] ?? 0); }

  badge(status: string): string {
    return ({ new: 'bg-blue-100 text-blue-800', pending_contact: 'bg-amber-100 text-amber-800',
      won: 'bg-green-100 text-green-800', lost: 'bg-red-100 text-red-800', cancelled: 'bg-gray-100 text-gray-600' } as
      Record<string, string>)[status] ?? 'bg-slate-100 text-slate-700';
  }
}
