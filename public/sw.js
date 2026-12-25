// A new version takes over at once, not after every tab is closed.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const message = event.data.json();
  event.waitUntil(
    self.registration.showNotification(message.title || 'Assist', {
      body: message.body || 'Scheduled reminder',
      icon: '/assist.svg',
      tag: message.tag,
      data: { url: message.url || '/' },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(showApp(url.href));
});

/** Brings an open tab to the front; opens a new one only when there is none. */
async function showApp(url) {
  // Tabs opened before this worker started are not controlled by it, but count too.
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const tab = tabs.find((item) => item.focused) || tabs.find((item) => item.visibilityState === 'visible') || tabs[0];
  if (!tab) return self.clients.openWindow(url);
  return tab.focus().catch(() => self.clients.openWindow(url));
}
