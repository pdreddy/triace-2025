// Retire the old KOC-only service worker so installed clients use the club shell.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('koc3-')) await caches.delete(key);
  }
  await self.registration.unregister();
})()));
