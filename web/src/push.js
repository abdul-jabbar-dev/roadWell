// Notifications that come while the app is closed. The phone asks its owner only after a press, and each phone is switched on by itself.
import { useCallback, useEffect, useState } from 'react';
import { api, session } from './api.js';

const KEY = 'routewell.push'; // { endpoint, user, at }: this phone, as the server knows it
const DAY = 86_400_000;
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (x) => (x ? localStorage.setItem(KEY, JSON.stringify(x)) : localStorage.removeItem(KEY));
const me = () => session.get()?.user?.id;
const able = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !window.Capacitor?.isNativePlatform?.();
const iPhone = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** 'on', 'off', 'denied' (the phone says no), 'install' (an iPhone allows it only from the home screen) or 'none'. */
export function pushState() {
  if (!able()) return iPhone() ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' && saved()?.user === me() ? 'on' : 'off';
}
export const myEndpoint = () => (pushState() === 'on' ? saved().endpoint : null);

const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('The app is still being prepared. Try again in a moment.')), 8000))]);
const bytes = (key) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const same = (a, b) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function register(lang) {
  const worker = await ready(), key = bytes((await api('/push/key')).key);
  let sub = await worker.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = sub.toJSON();
  await api('/push', { method: 'PUT', body: { endpoint, keys, lang } });
  save({ endpoint, user: me(), at: Date.now() });
  tell();
}
/** Call it from a press. Returns the state afterwards. */
export async function turnOn(lang = 'en') {
  if (!able()) return pushState();
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') { tell(); return pushState(); }
  await register(lang);
  return pushState();
}
export async function turnOff() {
  const had = saved();
  save(null);
  tell();
  if (had) await api('/push', { method: 'DELETE', body: { endpoint: had.endpoint } }).catch(() => {});
  if (able()) await navigator.serviceWorker.getRegistration().then((w) => w?.pushManager.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
}
/** Before the logout, while the server still knows who asks: the next person on this phone gets none of it. Never holds anybody up. */
export const forgetPhone = () => (saved() ? Promise.race([turnOff(), new Promise((ok) => setTimeout(ok, 2000))]) : Promise.resolve());
/** At the start: browsers change the address of a phone now and then, and somebody else may have logged in. */
export async function keepPhone(lang) {
  const had = saved();
  if (!had || !able()) return;
  if (had.user !== me()) return void turnOff();
  if (Notification.permission !== 'granted') return save(null);
  const sub = await navigator.serviceWorker.getRegistration().then((w) => w?.pushManager.getSubscription()).catch(() => null);
  if (sub?.endpoint !== had.endpoint || Date.now() - had.at > DAY) await register(lang).catch(() => {});
}
/** What a notification said is on the screen now. */
export const clearPush = (tag) => navigator.serviceWorker?.getRegistration().then((w) => w?.getNotifications({ tag })).then((l) => l?.forEach((n) => n.close())).catch(() => {});

const listeners = new Set(), tell = () => listeners.forEach((f) => f(pushState()));
export function usePush(lang) {
  const [state, setState] = useState(pushState), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { listeners.add(setState); return () => { listeners.delete(setState); }; }, []);
  const flip = useCallback(async (on) => {
    setBusy(true); setError('');
    try { await (on ? turnOn(lang) : turnOff()); } catch (e) { setError(e.message); }
    setBusy(false); setState(pushState());
  }, [lang]);
  return { state, busy, error, flip };
}
