// Retires the service worker a previous game on this address installed.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const subscription = await self.registration.pushManager?.getSubscription();
      await subscription?.unsubscribe();
      await self.registration.unregister();
    })(),
  );
});
