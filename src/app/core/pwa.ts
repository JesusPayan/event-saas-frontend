/**
 * AGENDA-PWA-01: registra el service worker (public/sw.js) para que el panel se pueda instalar en el celular o la
 * computadora y muestre una página «Sin conexión» si se pierde la red. Solo en build de producción y en un origen
 * seguro (HTTPS o localhost): con `ng serve` no se registra.
 */
export function registerServiceWorker(production: boolean, nav: Navigator = navigator, loc: Location = location,
                                      win: Window = window): void {
  if (!production || !('serviceWorker' in nav)) return;
  const secure = loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
  if (!secure) return;
  win.addEventListener('load', () => {
    nav.serviceWorker.register('/sw.js', { scope: '/' }).catch(error => {
      console.warn('No se pudo registrar el service worker:', error);
    });
  });
}
