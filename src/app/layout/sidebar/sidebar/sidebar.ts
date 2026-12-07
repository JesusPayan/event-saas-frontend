import {
  computed,
  Component,
  ElementRef,
  inject,
  signal,
  OnDestroy
} from '@angular/core';

import {
  Router,
  RouterLink,
  RouterLinkActive,
  NavigationEnd
} from '@angular/router';

import { filter, Subscription } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { BrandLogoComponent } from '../../../shared/components/brand-logo/brand-logo';
import { appForUrl } from '../../../core/suite';

import {
  LucideAngularModule,
  LayoutDashboard,
  Layers,
  Receipt,
  Users,
  CalendarDays,
  Calendar,
  FileText,
  FileSignature,
  Package,
  Truck,
  ChevronDown,
  ChevronRight,
  Boxes,
  BookOpen,
  Share2,
  Landmark,
  Settings,
  Building2,
  CreditCard,
  BadgeDollarSign,
  Briefcase,
  Puzzle,
  FolderTree,
  ShieldCheck,
  ScrollText,
  Megaphone,
  ArrowLeftRight,
  LayoutGrid,
  Globe,
  TrendingUp,
  Kanban,
  Clock,
  Hourglass,
  HandCoins,
  ChartColumn
} from 'lucide-angular';

/** Grupos plegables del menú. */
export type NavGroup = 'inventory' | 'website' | 'admin' | 'platform';

/** Rutas que pertenecen a cada grupo plegable (para abrirlo cuando contiene la página actual). */
export const NAV_GROUP_ROUTES: Record<NavGroup, string[]> = {
  inventory: ['/inventory'],
  website: ['/website'],
  admin: ['/settings', '/members', '/providers', '/company/receipt-settings', '/billing'],
  platform: ['/platform'],
};

const STORAGE_KEY = 'easiacc.nav.groups';

function readStored(): Partial<Record<NavGroup, boolean>> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as Partial<Record<NavGroup, boolean>> : {};
  } catch {
    return {};
  }
}

/** UX-NAV-01: menú lateral agrupado por uso diario. */
@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    LucideAngularModule,
    BrandLogoComponent
  ],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css'
})
export class SidebarComponent implements OnDestroy {

  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly routerSubscription: Subscription;

  /** Usuario de un proveedor externo: solo ve sus partidas. */
  readonly providerOnly = computed(() =>
    this.auth.hasPermission('provider.items') && !this.auth.hasPermission('events.read'));
  readonly hasTenant = computed(() => this.auth.tenant() !== null);

  readonly showSales = computed(() =>
    this.auth.hasPermission('quotes.read') || this.auth.hasPermission('contracts.read')
    || this.auth.hasPermission('catalog.read'));
  readonly showInventory = computed(() =>
    this.auth.hasPermission('inventory.read') && this.auth.hasModule('INVENTORY'));
  readonly showLogistics = computed(() =>
    (this.auth.hasPermission('inventory.read') || this.auth.hasPermission('inventory.create'))
    && this.auth.hasModule('LOGISTICS'));
  readonly showWebsite = computed(() => this.hasTenant() && !this.providerOnly() &&
    (this.auth.hasPermission('website.manage') || this.auth.hasPermission('website.requests')));
  readonly showSubscription = computed(() =>
    this.auth.hasPermission('tenant.read') && !this.providerOnly() && !this.auth.delegatedAccess());
  readonly showAdmin = computed(() => this.hasTenant() && !this.providerOnly() && (
    this.auth.hasPermission('members.read') || this.auth.hasPermission('tenant.read')));
  readonly showPlatform = computed(() => this.auth.platformPermissions().length > 0
    && !(this.auth.platformRoles().length === 1 && this.auth.platformRoles()[0] === 'promoter'));

  readonly icons = {
    dashboard: LayoutDashboard,
    clients: Users,
    events: CalendarDays,
    calendar: Calendar,
    quotes: FileText,
    pipeline: Kanban,
    catalog: BookOpen,
    network: Share2,
    contracts: FileSignature,
    inventory: Package,
    logistics: Truck,
    items: Boxes,
    finance: Landmark,
    metrics: TrendingUp,
    settings: Settings,
    platform: LayoutGrid,
    website: Globe,
    organizations: Building2,
    subscription: CreditCard,
    prices: BadgeDollarSign,
    plans: Layers,
    invoices: Receipt,
    businessTypes: Briefcase,
    modules: Puzzle,
    categories: FolderTree,
    roles: ShieldCheck,
    audit: ScrollText,
    promoter: Megaphone,
    switchCompany: ArrowLeftRight,
    down: ChevronDown,
    right: ChevronRight,
    agenda: Clock,
    waitlist: Hourglass,
    commissions: HandCoins,
    reports: ChartColumn,
  };

  /** Preferencias del usuario (persisten). Sin preferencia, el grupo se abre solo si contiene la página actual. */
  private readonly userGroups = signal<Partial<Record<NavGroup, boolean>>>(readStored());
  private readonly routeGroup = signal<NavGroup | null>(null);
  /** AGENDA-CORE-01: app de la suite de la página actual (define el menú operativo). */
  readonly currentApp = signal<string>('events');
  readonly mobileOpen = signal(false);

  constructor() {
    this.syncRoute(this.router.url);
    this.routerSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe(event => {
        this.syncRoute(event.urlAfterRedirects);
        this.mobileOpen.set(false);
        this.revealActive();
      });
  }

  isOpen(group: NavGroup): boolean {
    const pref = this.userGroups()[group];
    return pref !== undefined ? pref : this.routeGroup() === group;
  }

  toggle(group: NavGroup): void {
    const next = !this.isOpen(group);
    this.userGroups.update(g => ({ ...g, [group]: next }));
    this.persist();
  }

  /** El grupo de la página actual se abre aunque el usuario lo hubiera cerrado antes. */
  private syncRoute(url: string): void {
    const path = url.split(/[?#]/)[0];
    this.currentApp.set(appForUrl(path));
    const match = (Object.entries(NAV_GROUP_ROUTES) as [NavGroup, string[]][])
      .find(([, prefixes]) => prefixes.some(p => path === p || path.startsWith(p + '/')));
    const group = match ? match[0] : null;
    this.routeGroup.set(group);
    if (group && this.userGroups()[group] === false) {
      this.userGroups.update(g => { const copy = { ...g }; delete copy[group]; return copy; });
      this.persist();
    }
  }

  private persist(): void {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.userGroups())); } catch { /* sin almacenamiento */ }
  }

  /** Lleva la opción activa a la vista dentro del menú. */
  private revealActive(): void {
    setTimeout(() => {
      const active = (this.host.nativeElement as HTMLElement).querySelector('nav a.active');
      active?.scrollIntoView({ block: 'nearest' });
    });
  }

  toggleMobile(): void {
    this.mobileOpen.update(value => !value);
  }

  closeMobile(): void {
    this.mobileOpen.set(false);
  }

  ngOnDestroy(): void {
    this.routerSubscription.unsubscribe();
  }
}
