/** AGENDA-CORE-01: aplicación de EasiAcc Suite a la que pertenece una URL del panel. */
export const APP_ROUTE_PREFIXES: Record<string, string[]> = {
  agenda: ['/agenda'],
};

export function appForUrl(url: string): string {
  const path = url.split(/[?#]/)[0];
  for (const [app, prefixes] of Object.entries(APP_ROUTE_PREFIXES)) {
    if (prefixes.some(p => path === p || path.startsWith(p + '/'))) return app;
  }
  return 'events';
}
