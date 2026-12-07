import { bootstrapApplication } from '@angular/platform-browser';
import { registerLocaleData } from '@angular/common';
import localeEsMx from '@angular/common/locales/es-MX';
import { DEFAULT_CURRENCY_CODE, LOCALE_ID, inject, isDevMode, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  provideHttpClient,
  withInterceptors
} from '@angular/common/http';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { authInterceptor } from './app/services/auth.interceptor';
import { AuthService } from './app/services/auth.service';
import { registerServiceWorker } from './app/core/pwa';

// Español de México: fechas, números y moneda (MXN) en el formato local.
registerLocaleData(localeEsMx);

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    { provide: LOCALE_ID, useValue: 'es-MX' },
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'MXN' },
    provideRouter(routes),
    provideHttpClient(
      withInterceptors([authInterceptor])
    ),
    // Restaura la sesión guardada antes de evaluar los guards de las rutas.
    provideAppInitializer(() => inject(AuthService).restore())
  ]
}).catch(error => {
  console.error('Error al iniciar Angular:', error);
});

// AGENDA-PWA-01: app instalable y página «Sin conexión» (solo producción; nunca guarda la API ni el código).
registerServiceWorker(!isDevMode());