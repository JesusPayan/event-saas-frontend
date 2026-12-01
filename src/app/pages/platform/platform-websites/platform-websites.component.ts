import { Component, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header';
import { AuthService } from '../../../services/auth.service';
import { PUBLIC_STATE_LABELS, PlatformWebsite, WEBSITE_ERRORS, WebsiteService } from '../../../services/website.service';

type Action = 'suspend' | 'reactivate' | 'grant' | 'revoke-grant';
const ACTION_LABELS: Record<Action, string> = { suspend: 'Suspender página', reactivate: 'Reactivar página',
  grant: 'Otorgar acceso especial', 'revoke-grant': 'Retirar acceso especial' };

/** WEB-01: páginas web de las empresas (adopción, consumo, suspensión y accesos especiales). */
@Component({ standalone: true, imports: [PageHeaderComponent, FormsModule, DatePipe, DecimalPipe],
  templateUrl: './platform-websites.component.html' })
export class PlatformWebsitesComponent {
  private readonly api = inject(WebsiteService);
  readonly auth = inject(AuthService);
  readonly items = signal<PlatformWebsite[]>([]);
  readonly summary = signal<Partial<Record<string, number>>>({});
  readonly target = signal<{ site: PlatformWebsite; action: Action } | null>(null);
  readonly error = signal('');
  readonly message = signal('');
  readonly busy = signal(false);
  readonly stateLabels = PUBLIC_STATE_LABELS;
  readonly actionLabels = ACTION_LABELS;
  reason = '';
  days = 30;

  constructor() { void this.load(); }

  async load(): Promise<void> {
    try {
      const r = await firstValueFrom(this.api.platformList());
      this.items.set(r.items);
      this.summary.set(r.summary);
    } catch {
      this.error.set('No se pudieron cargar las páginas.');
    }
  }

  open(site: PlatformWebsite, action: Action): void { this.reason = ''; this.days = 30; this.error.set(''); this.target.set({ site, action }); }

  async apply(): Promise<void> {
    const t = this.target();
    if (!t) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.platformAction(t.site.tenant_id, t.action,
        t.action === 'grant' ? { reason: this.reason, days: Number(this.days) } : { reason: this.reason }));
      this.message.set(`${ACTION_LABELS[t.action]}: ${t.site.tenant_name}.`);
      this.target.set(null);
      await this.load();
    } catch (err) {
      const code = err instanceof HttpErrorResponse ? err.error?.error : '';
      this.error.set(WEBSITE_ERRORS[code] ?? 'No fue posible aplicar la acción.');
    } finally {
      this.busy.set(false);
    }
  }

  mb(bytes: number): number { return bytes / 1048576; }
}
