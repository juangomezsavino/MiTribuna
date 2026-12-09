// Service worker mínimo: permite instalar la app. No intercepta pedidos (así no suma demora).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
