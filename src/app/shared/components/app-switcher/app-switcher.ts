import { Component, ElementRef, HostListener, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { LucideAngularModule, LayoutGrid } from 'lucide-angular';

import { AuthService } from '../../../services/auth.service';
import { SuiteService } from '../../../services/suite.service';
import { appForUrl } from '../../../core/suite';

/**
 * AGENDA-CORE-01: selector de aplicaciones de EasiAcc Suite (encabezado).
 * Cambia entre Events y Agenda con la misma sesión; solo lista las apps a las que el servidor da acceso.
 */
@Component({
  selector: 'app-app-switcher',
  standalone: true,
  imports: [RouterLink, LucideAngularModule],
  template: `
@if (auth.tenant()) {
<div class="relative">
  <button type="button" class="flex h-10 items-center gap-2 rounded-lg border border-slate-200 !bg-white px-3 !text-slate-700 hover:!bg-slate-50"
    aria-haspopup="menu" [attr.aria-expanded]="open()" aria-controls="app-switcher-menu" (click)="toggle()">
    <lucide-icon [img]="gridIcon" [size]="18" aria-hidden="true" />
    <span class="hidden text-xs font-semibold md:inline">{{ currentName() }}</span>
    <span class="sr-only md:hidden">Cambiar de aplicación</span>
  </button>
  @if (open()) {
  <div id="app-switcher-menu" role="menu" aria-label="Aplicaciones de EasiAcc"
    class="absolute right-0 z-50 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
    <p class="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Aplicaciones</p>
    <ul>
      @for (app of openApps(); track app.code) {
        <li>
          <a role="menuitem" [routerLink]="app.route" (click)="close()"
            class="block rounded-lg px-2 py-2 hover:bg-slate-50" [class.bg-blue-50]="app.code === current()"
            [attr.aria-current]="app.code === current() ? 'true' : null">
            <span class="block text-sm font-medium text-slate-800">{{ app.name }}
              @if (app.status === 'preview') { <span class="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Vista previa</span> }
            </span>
            <span class="block text-xs text-slate-500">{{ app.description }}</span>
          </a>
        </li>
      } @empty {
        <li class="px-2 py-3 text-sm text-slate-500">{{ suite.loaded() ? 'Sin aplicaciones disponibles.' : 'Cargando…' }}</li>
      }
    </ul>
    <a routerLink="/suite" role="menuitem" (click)="close()"
      class="mt-1 block rounded-lg border-t border-slate-100 px-2 py-2 text-sm font-medium text-blue-700 hover:bg-slate-50">
      Ver todas las aplicaciones
    </a>
  </div>
  }
</div>
}
`,
})
export class AppSwitcherComponent {
  readonly auth = inject(AuthService);
  readonly suite = inject(SuiteService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly gridIcon = LayoutGrid;
  readonly open = signal(false);

  private readonly url = toSignal(this.router.events.pipe(
    filter(e => e instanceof NavigationEnd), map(e => (e as NavigationEnd).urlAfterRedirects)),
    { initialValue: this.router.url });

  readonly current = computed(() => appForUrl(this.url()));
  readonly openApps = computed(() => this.suite.apps().filter(a => a.access.allowed && a.route));
  readonly currentName = computed(() =>
    this.suite.apps().find(a => a.code === this.current())?.name ?? 'Aplicaciones');

  /** Recarga el catálogo al cambiar de empresa (el acceso depende de su suscripción). */
  private readonly watchTenant = effect(() => {
    const tenant = this.auth.tenant();
    this.open.set(false);
    if (tenant) { this.suite.loadApps().subscribe(); } else { this.suite.reset(); }
  });

  toggle(): void { this.open.update(v => !v); }
  close(): void { this.open.set(false); }

  @HostListener('document:keydown.escape') onEscape(): void { this.close(); }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.open() && !(this.host.nativeElement as HTMLElement).contains(event.target as Node)) this.close();
  }
}
