
import { Routes } from '@angular/router';

import {
  authGuard,
  tenantGuard,
  permissionGuard,
  landingGuard,
  platformGuard,
  moduleGuard,
  onboardingGuard,
  appGuard
} from './services/auth.guard';

import { AdminLayoutComponent } from './layout/sidebar/admin-layout/admin-layout.component';




export const routes: Routes = [
  // =====================================
  // SITIO COMERCIAL (público). Con sesión iniciada, '/' lleva al panel.
  // =====================================
  {
    path: '',
    pathMatch: 'full',
    canActivate: [landingGuard],
    loadComponent: () => import('./pages/landing/landing.component').then(m => m.LandingComponent)
  },
  {
    path: 'privacidad',
    data: { doc: 'privacy' },
    loadComponent: () => import('./pages/legal/legal-page.component').then(m => m.LegalPageComponent)
  },
  {
    path: 'terminos',
    data: { doc: 'terms' },
    loadComponent: () => import('./pages/legal/legal-page.component').then(m => m.LegalPageComponent)
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./pages/login-component/login.component')
        .then(m => m.LoginComponent)
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./pages/registrer-component/register.component')
        .then(m => m.RegisterComponent)
  },
  {
    path: 'tenants',
    loadComponent: () =>
      import('./pages/tenants-component/tenants.component')
        .then(m => m.TenantsComponent),
    canActivate: [authGuard]
  },
  {
    path: 'forbidden',
    loadComponent: () =>
      import('./pages/forbidden-component/forbidden.component')
        .then(m => m.ForbiddenComponent),
    canActivate: [authGuard]
  },

  // =====================================
  // PANEL DE PLATAFORMA (alcance global: no requiere elegir empresa)
  // =====================================
  {
    path: 'platform',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'organizations' },
      {
        path: 'organizations',
        loadComponent: () => import('./pages/platform/platform-organizations/platform-organizations.component')
          .then(m => m.PlatformOrganizationsComponent),
        canActivate: [platformGuard('platform.orgs.manage')]
      },
      {
        path: 'roles',
        loadComponent: () => import('./pages/platform/platform-roles/platform-roles.component')
          .then(m => m.PlatformRolesComponent),
        canActivate: [platformGuard('platform.roles.manage_admins', 'platform.roles.manage_promoters')]
      },
      {
        path: 'categories',
        loadComponent: () => import('./pages/platform/platform-categories/platform-categories.component')
          .then(m => m.PlatformCategoriesComponent),
        canActivate: [platformGuard('platform.catalog.manage')]
      },
      {
        path: 'business-types',
        loadComponent: () => import('./pages/platform/platform-business-types/platform-business-types.component')
          .then(m => m.PlatformBusinessTypesComponent),
        canActivate: [platformGuard('platform.catalog.manage')]
      },
      {
        path: 'modules',
        loadComponent: () => import('./pages/platform/platform-modules/platform-modules.component')
          .then(m => m.PlatformModulesComponent),
        canActivate: [platformGuard('platform.catalog.manage')]
      },
      {
        path: 'websites',
        loadComponent: () => import('./pages/platform/platform-websites/platform-websites.component')
          .then(m => m.PlatformWebsitesComponent),
        canActivate: [platformGuard('platform.orgs.manage')]
      },
      {
        path: 'finance',
        loadComponent: () => import('./pages/finance/finance-page.component').then(m => m.FinancePageComponent),
        canActivate: [platformGuard('platform.finance.read')],
        data: { scope: 'platform' }
      },
      {
        // PLATFORM-ADV-01: métricas SaaS (solo dueño: permiso de finanzas de plataforma)
        path: 'metrics',
        loadComponent: () => import('./pages/platform/platform-metrics/platform-metrics.component')
          .then(m => m.PlatformMetricsComponent),
        canActivate: [platformGuard('platform.finance.read')]
      },
      {
        path: 'audit',
        loadComponent: () => import('./pages/platform/platform-audit/platform-audit.component')
          .then(m => m.PlatformAuditComponent),
        canActivate: [platformGuard('platform.audit.read')]
      },
      {
        path: 'prices',
        loadComponent: () =>
          import('./pages/billing/billing-admin-prices/billing-admin-prices.component')
            .then(m => m.BillingAdminPricesComponent),
        canActivate: [platformGuard('platform.plans.manage')]
      },
      {
        path: 'subscriptions',
        loadComponent: () =>
          import('./pages/billing/billing-admin-subscriptions/billing-admin-subscriptions.component')
            .then(m => m.BillingAdminSubscriptionsComponent),
        canActivate: [platformGuard('platform.billing.operate')]
      },
      {
        // AGENDA-BILLING-01: planes de Events y Agenda (límites y primer precio).
        path: 'plans',
        loadComponent: () =>
          import('./pages/billing/billing-admin-plans/billing-admin-plans.component')
            .then(m => m.BillingAdminPlansComponent),
        canActivate: [platformGuard('platform.plans.manage')]
      },
      {
        // CFDI-01: facturas de los cobros de EasiAcc.
        path: 'invoices',
        loadComponent: () =>
          import('./pages/billing/billing-admin-invoices/billing-admin-invoices.component')
            .then(m => m.BillingAdminInvoicesComponent),
        canActivate: [platformGuard('platform.billing.operate')]
      },
    ]
  },
  {
    path: 'promoter',
    component: AdminLayoutComponent,
    canActivate: [authGuard, platformGuard('promoter.referrals')],
    children: [
      {
        path: '',
        loadComponent: () => import('./pages/platform/promoter-dashboard/promoter-dashboard.component')
          .then(m => m.PromoterDashboardComponent)
      },
    ]
  },
  // MOD-01: asistente de configuración inicial (pantalla completa, por empresa)
  {
    path: 'onboarding',
    loadComponent: () => import('./pages/onboarding/onboarding-wizard.component')
      .then(m => m.OnboardingWizardComponent),
    canActivate: [authGuard, tenantGuard, permissionGuard('members.manage')]
  },
  {
    path: 'platform-invite',
    loadComponent: () => import('./pages/platform/platform-invite/platform-invite.component')
      .then(m => m.PlatformInviteComponent)
  },

  // =====================================
  // LAYOUT ADMINISTRATIVO
  // =====================================
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard, tenantGuard],
    children: [
      // CAT-01: catálogo de productos y servicios
      {
        path: 'catalog',
        loadComponent: () => import('./pages/catalog/catalog-list/catalog-list.component')
          .then(m => m.CatalogListComponent),
        canActivate: [moduleGuard('COMMERCIAL_CATALOG'), permissionGuard('catalog.read')]
      },
      {
        path: 'catalog/new',
        loadComponent: () => import('./pages/catalog/catalog-offer-form/catalog-offer-form.component')
          .then(m => m.CatalogOfferFormComponent),
        canActivate: [moduleGuard('COMMERCIAL_CATALOG'), permissionGuard('catalog.manage')]
      },
      {
        path: 'catalog/:id/edit',
        loadComponent: () => import('./pages/catalog/catalog-offer-form/catalog-offer-form.component')
          .then(m => m.CatalogOfferFormComponent),
        canActivate: [moduleGuard('COMMERCIAL_CATALOG'), permissionGuard('catalog.manage')]
      },
      {
        path: 'providers',
        loadComponent: () => import('./pages/catalog/providers/providers.component')
          .then(m => m.ProvidersComponent),
        canActivate: [moduleGuard('SUPPLIERS'), permissionGuard('catalog.read')]
      },
      {
        path: 'network/requests',
        loadComponent: () => import('./pages/catalog/network-requests/network-requests.component')
          .then(m => m.NetworkRequestsComponent),
        canActivate: [moduleGuard('ORGANIZATION_NETWORK'), permissionGuard('catalog.read')]
      },
      {
        path: 'provider/items',
        loadComponent: () => import('./pages/catalog/provider-items/provider-items.component')
          .then(m => m.ProviderItemsComponent),
        canActivate: [moduleGuard('SUPPLIERS'), permissionGuard('provider.items')]
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard-component/dashboard.component')
            .then(m => m.DashboardComponent),
        canActivate: [onboardingGuard]
      },
      // AGENDA-CORE-01: EasiAcc Suite — portal de aplicaciones y EasiAcc Agenda (el servidor decide el acceso)
      {
        path: 'suite',
        loadComponent: () => import('./pages/suite/suite-page.component').then(m => m.SuitePageComponent)
      },
      {
        path: 'agenda',
        loadComponent: () => import('./pages/agenda/agenda-home/agenda-home.component').then(m => m.AgendaHomeComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      // AGENDA-CORE-02: sucursales, horarios y recursos
      {
        path: 'agenda/branches',
        loadComponent: () => import('./pages/agenda/branches/agenda-branches.component').then(m => m.AgendaBranchesComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/branches/new',
        loadComponent: () => import('./pages/agenda/branches/agenda-branch-detail.component')
          .then(m => m.AgendaBranchDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.branches.manage')]
      },
      {
        path: 'agenda/branches/:id',
        loadComponent: () => import('./pages/agenda/branches/agenda-branch-detail.component')
          .then(m => m.AgendaBranchDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/resources',
        loadComponent: () => import('./pages/agenda/resources/agenda-resources.component').then(m => m.AgendaResourcesComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/services',
        loadComponent: () => import('./pages/agenda/services/agenda-services.component').then(m => m.AgendaServicesComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/services/new',
        loadComponent: () => import('./pages/agenda/services/agenda-service-detail.component').then(m => m.AgendaServiceDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.services.manage')]
      },
      {
        path: 'agenda/services/:id',
        loadComponent: () => import('./pages/agenda/services/agenda-service-detail.component').then(m => m.AgendaServiceDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/professionals',
        loadComponent: () => import('./pages/agenda/professionals/agenda-professionals.component').then(m => m.AgendaProfessionalsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/professionals/new',
        loadComponent: () => import('./pages/agenda/professionals/agenda-professional-detail.component').then(m => m.AgendaProfessionalDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.professionals.manage')]
      },
      {
        path: 'agenda/professionals/:id',
        loadComponent: () => import('./pages/agenda/professionals/agenda-professional-detail.component').then(m => m.AgendaProfessionalDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/availability',
        loadComponent: () => import('./pages/agenda/availability/agenda-availability.component').then(m => m.AgendaAvailabilityComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/appointments',
        loadComponent: () => import('./pages/agenda/appointments/agenda-appointments.component').then(m => m.AgendaAppointmentsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/appointments/new',
        loadComponent: () => import('./pages/agenda/appointments/agenda-appointment-new.component').then(m => m.AgendaAppointmentNewComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.create')]
      },
      {
        path: 'agenda/appointments/:id',
        loadComponent: () => import('./pages/agenda/appointments/agenda-appointment-detail.component').then(m => m.AgendaAppointmentDetailComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/waitlist',
        loadComponent: () => import('./pages/agenda/waitlist/agenda-waitlist.component').then(m => m.AgendaWaitlistComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/reports',
        loadComponent: () => import('./pages/agenda/reports/agenda-reports.component').then(m => m.AgendaReportsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.reports.read')]
      },
      {
        path: 'agenda/commissions',
        loadComponent: () => import('./pages/agenda/commissions/agenda-commissions.component').then(m => m.AgendaCommissionsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.commissions.manage')]
      },
      {
        path: 'agenda/series/:id',
        loadComponent: () => import('./pages/agenda/appointments/agenda-series.component').then(m => m.AgendaSeriesComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/payments',
        loadComponent: () => import('./pages/agenda/payments/agenda-payments-report.component').then(m => m.AgendaPaymentsReportComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.reports.read')]
      },
      {
        path: 'agenda/clients',
        loadComponent: () => import('./pages/agenda/clients/agenda-clients.component').then(m => m.AgendaClientsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.customers.read')]
      },
      {
        path: 'agenda/clients/:id',
        loadComponent: () => import('./pages/agenda/clients/agenda-client-profile.component').then(m => m.AgendaClientProfileComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.customers.read')]
      },
      {
        path: 'agenda/calendar',
        loadComponent: () => import('./pages/agenda/calendar/agenda-calendar.component').then(m => m.AgendaCalendarComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/settings/booking',
        loadComponent: () => import('./pages/agenda/booking-settings/agenda-booking-settings.component').then(m => m.AgendaBookingSettingsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        // AGENDA-PUBLIC-01: página pública de reservas (configuración y QR)
        path: 'agenda/settings/booking-page',
        loadComponent: () => import('./pages/agenda/booking-page/agenda-booking-page.component').then(m => m.AgendaBookingPageComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        // AGENDA-NOTIF-01: avisos a clientes (correo, recordatorios y WhatsApp)
        path: 'agenda/settings/notifications',
        loadComponent: () => import('./pages/agenda/notifications/agenda-notification-settings.component')
          .then(m => m.AgendaNotificationSettingsComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      {
        path: 'agenda/settings/terminology',
        loadComponent: () => import('./pages/agenda/agenda-terminology/agenda-terminology.component')
          .then(m => m.AgendaTerminologyComponent),
        canActivate: [appGuard('agenda'), permissionGuard('agenda.read')]
      },
      // MOD-01: configuración de giros y módulos de la empresa
      {
        path: 'settings/modules',
        loadComponent: () => import('./pages/settings/business-settings/business-settings.component')
          .then(m => m.BusinessSettingsComponent),
        canActivate: [permissionGuard('tenant.read')]
      },
      { path: 'settings/business', pathMatch: 'full', redirectTo: 'settings/modules' },
      // PAY-01: conexión del Mercado Pago de la empresa (cobros en línea). El servidor valida bandera y permisos.
      {
        path: 'settings/payments',
        loadComponent: () => import('./pages/settings/online-payments/online-payments-settings.component')
          .then(m => m.OnlinePaymentsSettingsComponent),
        canActivate: [moduleGuard('COMMERCIAL_PAYMENTS'), permissionGuard('contracts.read')]
      },
      // WEB-01: EasiAcc Web (Mi página web). El acceso Premium lo valida el servidor.
      {
        path: 'website',
        loadComponent: () => import('./pages/website/website-home.component').then(m => m.WebsiteHomeComponent),
        canActivate: [permissionGuard('website.manage')]
      },
      {
        path: 'website/settings',
        loadComponent: () => import('./pages/website/website-settings.component').then(m => m.WebsiteSettingsComponent),
        canActivate: [permissionGuard('website.manage')]
      },
      {
        path: 'website/catalog',
        loadComponent: () => import('./pages/website/website-catalog.component').then(m => m.WebsiteCatalogComponent),
        canActivate: [permissionGuard('website.manage')]
      },
      {
        path: 'website/gallery',
        loadComponent: () => import('./pages/website/website-gallery.component').then(m => m.WebsiteGalleryComponent),
        canActivate: [permissionGuard('website.manage')]
      },
      {
        path: 'website/requests',
        loadComponent: () => import('./pages/website/website-requests.component').then(m => m.WebsiteRequestsComponent),
        canActivate: [permissionGuard('website.requests')]
      },
      {
        path: 'website/requests/:id',
        loadComponent: () => import('./pages/website/website-request-detail.component').then(m => m.WebsiteRequestDetailComponent),
        canActivate: [permissionGuard('website.requests')]
      },
      // FIN-01: finanzas de la empresa (consulta con finance.read; registro con finance.manage)
      {
        path: 'finance',
        loadComponent: () => import('./pages/finance/finance-page.component').then(m => m.FinancePageComponent),
        canActivate: [permissionGuard('finance.read')],
        data: { scope: 'tenant' }
      },
      {
        path: 'company/receipt-settings',
        loadComponent: () => 
          import('./pages/company-settings/company-receipt-settings.component')
        .then(m => m.CompanyReceiptSettingsComponent),
        canActivate: [moduleGuard('COMMERCIAL_CONTRACTS'), permissionGuard('contracts.read')]
      },
      {
        path: 'members',
        loadComponent: () =>
          import('./pages/members-component/members.component')
            .then(m => m.MembersComponent),
        canActivate: [permissionGuard('members.read')]
      },

      // =====================================
      // CLIENTES
      // =====================================
      {
        path: 'clients',
        loadComponent: () => import('./pages/clients/clients-component/clients.component').then(m => m.ClientsComponent),
        canActivate: [permissionGuard('clients.read')]
      },
      {
        path: 'clients/new',
        loadComponent: () => import('./pages/clients/client-form/client-form.component').then(m => m.ClientFormComponent),
        canActivate: [permissionGuard('clients.create')]
      },
      {
        path: 'clients/:id/edit',
        loadComponent: () => import('./pages/clients/client-form/client-form.component').then(m => m.ClientFormComponent),
        canActivate: [permissionGuard('clients.update')]
      },
      {
        path: 'clients/:id',
        loadComponent: () => import('./pages/clients/client-detail/client-detail.component').then(m => m.ClientDetailComponent),
        canActivate: [permissionGuard('clients.read')]
      },

      // =====================================
      // EVENTOS
      // =====================================
      {
        path: 'events',
        loadComponent: () => import('./pages/events/event-list/events.component').then(m => m.EventsComponent),
        canActivate: [permissionGuard('events.read')]
      },
      {
        path: 'events/new',
        loadComponent: () => import('./pages/events/event-detail/even-form/event-form.component').then(m => m.EventFormComponent),
        canActivate: [permissionGuard('events.create')]
      },
      {
        path: 'events/calendar',
        loadComponent: () => import('./pages/events/event-calendar/event-calendar.component').then(m => m.EventCalendarComponent),
        canActivate: [permissionGuard('events.read')]
      },
      {
        path: 'events/:id/edit',
        loadComponent: () => import('./pages/events/event-detail/even-form/event-form.component').then(m => m.EventFormComponent),
        canActivate: [permissionGuard('events.update')]
      },
      {
        path: 'events/:id',
        loadComponent: () => import('./pages/events/event-detail/event-detail.component').then(m => m.EventDetailComponent),
        canActivate: [permissionGuard('events.read')]
      },

      // =====================================
      // SPRINT 5.2 - COTIZACIONES
      // =====================================
     
// =====================================
// SPRINT 5.2 - COTIZACIONES
// =====================================

{
  // SALES-ADV-01: pipeline de ventas (Kanban)
  path: 'sales/pipeline',
  loadComponent: () => import('./pages/sales/sales-pipeline/sales-pipeline.component')
    .then(m => m.SalesPipelineComponent),
  canActivate: [moduleGuard('COMMERCIAL_QUOTES'), permissionGuard('quotes.read')]
},

{
  path: 'quotes',
  loadComponent: () =>
    import('./pages/quotes/quote-list/quote-list')
      .then(m => m.QuoteList),
  canActivate: [
    permissionGuard('quotes.read')
  ]
},

{
  path: 'quotes/new',
  loadComponent: () =>
    import('./pages/quotes/quote-form/quote-form')
      .then(m => m.QuoteForm),
  canActivate: [
    permissionGuard('quotes.create')
  ]
},

{
  // SALES-ADV-02: editar con versiones (borrador o enviada)
  path: 'quotes/:id/edit',
  loadComponent: () =>
    import('./pages/quotes/quote-form/quote-form')
      .then(m => m.QuoteForm),
  canActivate: [
    permissionGuard('quotes.create')
  ]
},

{
  path: 'quotes/:id',
  loadComponent: () =>
    import('./pages/quotes/quote-detail/quote-detail')
      .then(m => m.QuoteDetail),
  canActivate: [
    permissionGuard('quotes.read')
  ]
},

     
      // =====================================
      // INVENTARIO
      // =====================================
      {
        path: 'inventory',
        loadComponent: () => import('./pages/inventory/inventory.component').then(m => m.InventoryComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/new',
        loadComponent: () => import('./pages/inventory/inventory-form.component').then(m => m.InventoryFormComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.create')]
      },
      {
        // INV-ADV-01: paquetes de inventario
        path: 'inventory/bundles',
        loadComponent: () => import('./pages/inventory/inventory-bundles/inventory-bundles.component')
          .then(m => m.InventoryBundlesComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/categories',
        loadComponent: () => import('./pages/inventory/inventory-categories.component').then(m => m.InventoryCategoriesComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/operations',
        loadComponent: () =>
          import('./pages/inventory/inventory-operations/inventory-operations.component')
            .then(m => m.InventoryOperationsComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/incidents',
        loadComponent: () =>
          import('./pages/inventory/inventory-incidents/inventory-incidents.component')
            .then(m => m.InventoryIncidentsComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/charges',
        loadComponent: () =>
          import('./pages/inventory/inventory-charges/inventory-charges.component')
            .then(m => m.InventoryChargesComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/capacity',
        loadComponent: () =>
          import('./pages/inventory/inventory-capacity/inventory-capacity.component')
            .then(m => m.InventoryCapacityComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/replenishments',
        loadComponent: () =>
          import('./pages/inventory-replenishments/inventory-replenishments.component')
            .then(m => m.InventoryReplenishmentsComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      {
        path: 'inventory/capacity-alerts',
        loadComponent: () =>
          import('./pages/inventory-capacity-alerts/inventory-capacity-alerts.component')
            .then(m => m.InventoryCapacityAlertsComponent),
        canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
      },
      
      // =====================================
      // REPORTES DE INVENTARIO
      // =====================================
      {
  path: 'inventory/dashboard',
  loadComponent: () =>
    import('./pages/inventory/inventory-dashboard/inventory-dashboard.component')
      .then(m => m.InventoryDashboardComponent),
  canActivate: [moduleGuard('INVENTORY'), permissionGuard('inventory.read')]
},
{
  path: 'inventory/reports',
  loadComponent: () =>
    import(
      './pages/inventory/inventory-reports/inventory-reports.component'
    ).then(m => m.InventoryReportsComponent),
  canActivate: [moduleGuard('REPORTS'), 
    permissionGuard('inventory.read')
  ]
},
// =====================================
// INV-50-03 - LOGÍSTICA
// =====================================
{
  path: 'logistics',
  loadComponent: () =>
    import('./pages/logistics/logistics-list.component/logistics-list.component')
      .then(m => m.LogisticsListComponent),
  canActivate: [moduleGuard('LOGISTICS'), permissionGuard('inventory.read')]
},
{
  path: 'logistics/new',
  loadComponent: () =>
    import('./pages/logistics/logistics-create.component/logistics-create.component')
      .then(m => m.LogisticsCreateComponent),
  canActivate: [moduleGuard('LOGISTICS'), permissionGuard('inventory.create')]
},
{
  path: 'logistics/:id',
  loadComponent: () =>
    import('./pages/logistics/logistics-detail.component/logistics-detail.component')
      .then(m => m.LogisticsDetailComponent),
  canActivate: [moduleGuard('LOGISTICS'), permissionGuard('inventory.read')]
},

      // =====================================
      // EDITAR ARTICULO
      // =====================================
      {
        path: 'inventory/:id/edit',
        loadComponent: () => import('./pages/inventory/inventory-form.component').then(m => m.InventoryFormComponent),
        canActivate: [moduleGuard('INVENTORY'), 
          permissionGuard('inventory.update')
        ]
      },
{
  path: 'contracts',
  canActivate: [moduleGuard('COMMERCIAL_CONTRACTS'), 
    permissionGuard('contracts.read')
  ],
  children: [
    {
      path: '',
      pathMatch: 'full',
      loadComponent: () =>
        import(
          './pages/contracts/contracts-list.component'
        ).then(m => m.ContractsListComponent)
    },
    // CTR-01: plantillas de contrato
    {
      path: 'templates',
      loadComponent: () => import('./pages/contracts/contract-templates/contract-templates.component')
        .then(m => m.ContractTemplatesComponent)
    },
    {
      path: ':id/signatures',
      loadComponent: () =>
        import(
          './pages/contract-signatures/contract-signatures.component'
        ).then(m => m.ContractSignaturesComponent)
    },
    {
  path: ':id/payments',
  loadComponent: () =>
    import('./pages/contract-payments/contract-payments.component')
      .then(m => m.ContractPaymentsComponent),
  canActivate: [moduleGuard('COMMERCIAL_PAYMENTS'), permissionGuard('contracts.read')]
}
  ]
},

      // =====================================
      // BILL-03 - PLANES Y SUSCRIPCIONES (tenant)
      // =====================================
      {
        path: 'billing/plans',
        loadComponent: () =>
          import('./pages/billing/billing-plans/billing-plans.component')
            .then(m => m.BillingPlansComponent),
        canActivate: [permissionGuard('tenant.read')]
      },
      {
        path: 'billing/subscription',
        loadComponent: () =>
          import('./pages/billing/billing-subscription/billing-subscription.component')
            .then(m => m.BillingSubscriptionComponent),
        canActivate: [permissionGuard('tenant.read')]
      },
      {
        // CFDI-01: datos fiscales de la empresa y sus facturas.
        path: 'billing/fiscal',
        loadComponent: () =>
          import('./pages/billing/billing-fiscal/billing-fiscal.component')
            .then(m => m.BillingFiscalComponent),
        canActivate: [permissionGuard('billing.manage')]
      },
      {
        path: 'billing/return',
        loadComponent: () =>
          import('./pages/billing/billing-return/billing-return.component')
            .then(m => m.BillingReturnComponent),
        canActivate: [permissionGuard('tenant.read')]
      },

      {
        path: 'billing/admin/prices',
        pathMatch: 'full',
        redirectTo: '/platform/prices'
      }

    ] // Fin de children de AdminLayoutComponent
  }, // Fin de AdminLayoutComponent

  // =====================================
  // CUSTOMER-PORTAL-01: COTIZACIÓN PARA EL CLIENTE (pública; el token viaja en el #fragmento)
  // =====================================
  // PAY-01: retorno del cliente final desde Mercado Pago (pública, solo informativa)
  {
    path: 'pago/resultado',
    loadComponent: () => import('./pages/public-payment/public-payment-result.component')
      .then(m => m.PublicPaymentResultComponent)
  },
  // AGENDA-PUBLIC-01: portal público de reservas y «Mi cita» (el token viaja en el #fragmento). `cita` va antes que
  // `:slug` (el servidor reserva ese slug).
  {
    // AGENDA-PAYMENTS-01: regreso de Mercado Pago tras pagar un anticipo (el servidor reserva el slug «pago»).
    path: 'reservar/pago',
    loadComponent: () => import('./pages/public-payment/public-payment-result.component')
      .then(m => m.PublicPaymentResultComponent),
    data: { agenda: true }
  },
  {
    path: 'reservar/cita',
    loadComponent: () => import('./pages/public-booking/public-booking-manage.component').then(m => m.PublicBookingManageComponent)
  },
  {
    path: 'reservar/:slug',
    loadComponent: () => import('./pages/public-booking/public-booking.component').then(m => m.PublicBookingComponent)
  },
  {
    path: 'cotizacion',
    loadComponent: () => import('./pages/public-quote/public-quote.component').then(m => m.PublicQuoteComponent)
  },

  // =====================================
  // FIRMA PÚBLICA DE CONTRATOS
  // =====================================
  {
    path: 'sign/:token',
    loadComponent: () =>
      import('./pages/contract-signing/contract-signing.component')
        .then(m => m.ContractSigningComponent)
  },

  // =====================================
  // CUENTA: RECUPERACIÓN E INVITACIONES (públicas; el token viaja en el #fragmento)
  // =====================================
  {
    path: 'forgot-password',
    loadComponent: () => import('./pages/password-forgot/password-forgot.component').then(m => m.PasswordForgotComponent)
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./pages/password-reset/password-reset.component').then(m => m.PasswordResetComponent)
  },
  {
    path: 'invite',
    loadComponent: () => import('./pages/invite-accept/invite-accept.component').then(m => m.InviteAcceptComponent)
  },

  // =====================================
  // RUTA NO ENCONTRADA
  // =====================================
  {
    path: '**',
    redirectTo: 'login'
  }
];
