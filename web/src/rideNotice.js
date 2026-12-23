// The notification a driver gets when the screen goes off or another app is opened: from then on no location is sent.
const TAG = 'ride';
export const noticeState = () => window.Notification?.permission ?? 'none';
/** Only on a press: browsers ignore the question otherwise. */
export const askNotice = () => (noticeState() === 'default' ? Notification.requestPermission().catch(() => {}) : Promise.resolve());

/** `worker`: the service worker's registration, looked up beforehand, because a page that goes away has no time for it. */
export function showNotice(worker, title, body) {
  if (noticeState() !== 'granted') return;
  worker?.showNotification(title, { body, tag: TAG, renotify: true, requireInteraction: true, vibrate: [500, 200, 500, 200, 500], icon: '/icon-192.png', data: { url: window.location.href } }).catch(() => {});
}
export const clearNotice = (worker) => worker?.getNotifications({ tag: TAG }).then((l) => l.forEach((n) => n.close())).catch(() => {});

/** True once, on a page that the notification opened. */
export function openedByNotice() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('dark')) return false;
  url.searchParams.delete('dark');
  window.history.replaceState(window.history.state, '', url);
  return true;
}
