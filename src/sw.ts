/// <reference lib="webworker" />

import { precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);

// registerType is 'prompt' (vite.config.ts): a new SW downloads, then waits
// until the user taps the UpdatePrompt banner, which posts SKIP_WAITING.
// Activating unconditionally would swap builds silently under a running
// page, and iOS then keeps serving stale JS until the PWA is force-quit.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
