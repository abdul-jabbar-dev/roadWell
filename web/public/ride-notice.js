// Part of the service worker. Pressing "no location is sent" opens the page of the ride again, on its black screen.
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
