// Guarda solo la página "sin conexión" y recursos estáticos con hash.
// Nunca guarda respuestas con datos de pacientes en el dispositivo.
const CACHE = "augevision-1";
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.add("/sin-conexion.html").then(() => c.add("/sin-conexion.css"))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/_next/static/") || u.pathname === "/sin-conexion.css") {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((n) => { if (n.ok) { const copia = n.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); } return n; })));
  } else if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match("/sin-conexion.html").then(() => c.add("/sin-conexion.css"))));
});
