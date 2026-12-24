// Part of the service worker: the notifications.
// Those of the server (server/src/reminders.js) come while the app is closed. Whoever has the page before their eyes sees it
// there already, so nothing pops up; only Safari takes the permission away from an app that stays silent.
const SAFARI = /iPhone|iPad|Version\/[\d.]+.* Safari/.test(self.navigator.userAgent);
self.addEventListener('push', (event) => {
  let m;
  try { m = event.data.json(); } catch { return; }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pages) => {
    if (!SAFARI && pages.some((p) => p.visibilityState === 'visible')) return null;
    return self.registration.showNotification(m.title, { body: m.body, tag: m.tag, renotify: true, icon: '/icon-192.png', vibrate: [300, 150, 300], data: { url: m.url } });
  }));
});
self.addEventListener('notificationclick', (event) => {
  if (event.notification.tag === 'ride') return;
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pages) => {
    const page = pages[0];
    if (!page) return self.clients.openWindow(url.href);
    if (url.hash) page.postMessage({ go: url.hash }); // only its address: a trip that is on the page goes on
    return page.focus();
  }));
});

// Pressing "no location is sent" opens the page of the ride again, on its black screen.
self.addEventListener('notificationclick', (event) => {
  if (event.notification.tag !== 'ride') return;
  const { url } = event.notification.data;
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((pages) => {
    const page = pages.find((p) => p.url === url);
    if (page) { page.postMessage({ ride: 'dark' }); return page.focus(); }
    const again = new URL(url); // the phone has closed the page meanwhile
    again.searchParams.set('dark', '1');
    return self.clients.openWindow(again.href);
  }));
});
