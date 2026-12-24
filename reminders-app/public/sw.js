/* Service worker de Órbita: muestra los avisos push (también con la app
 * cerrada) y abre la app al tocarlos. No guarda datos en caché. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Recordatorio', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Recordatorio';
  const url = data.url || '/';
  const alarm = url.startsWith('/alarm/');
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      vibrate: alarm ? [700, 250, 700, 250, 700, 250, 700] : [300, 200, 300],
      renotify: Boolean(data.tag),
      // Android y escritorio: se queda en pantalla y muestra la imagen de Órbita.
      requireInteraction: alarm,
      ...(alarm ? { image: '/icons/alarm.png' } : {}),
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  // Al atender una alarma se quitan también sus otros avisos.
  const clean = self.registration.getNotifications().then((ns) => ns.filter((n) => url !== '/' && n.data && n.data.url === url).forEach((n) => n.close()));
  event.waitUntil(clean.catch(() => undefined));
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.focus();
          if (url !== '/' && 'navigate' in client) return client.navigate(url).catch(() => undefined);
          return undefined;
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
