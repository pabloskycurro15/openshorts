/* CITYPULSE · service worker. GENERADO en el build por vite.config.ts (plugin citypulse-sw)
 * a partir de web/sw.template.js. No editar dist/sw.js.
 *
 * Política (deliberadamente conservadora):
 *  - SÓLO peticiones GET del mismo origen. Supabase, teselas de mapa y cualquier otro
 *    origen pasan directamente a la red: los datos privados NUNCA se guardan en caché
 *    y nunca se muestran datos antiguos como si fueran actuales.
 *  - Navegación: red primero; sin conexión, la carcasa de la app (que explica el error).
 *  - /assets/* (nombres con hash, inmutables): caché primero.
 */
const BUILD = '__BUILD_ID__';
const PRECACHE = __PRECACHE__;
const SHELL = `citypulse-shell-${BUILD}`;
const ASSETS = `citypulse-assets-${BUILD}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Sólo sobreviven las cachés de esta versión: la caché no crece con cada despliegue.
    for (const key of await caches.keys()) if (key.startsWith('citypulse-') && key !== SHELL && key !== ASSETS) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match('/index.html', { cacheName: SHELL })) ?? Response.error()));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      // ignoreVary: los módulos con crossorigin envían Origin y el servidor responde con Vary: Origin.
      const hit = await caches.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) (await caches.open(ASSETS)).put(req, res.clone());
      return res;
    })());
  }
});
