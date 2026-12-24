// What the phone itself shows and sounds: a word from the office, and the reminder before a trip. Made by the phone,
// so there is no push service, no account and no extra connection behind it.
import { PermissionsAndroid, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { createStore, isAwake } from '../common/store.js';
import { getPrefs } from '../common/prefs.js';
import { safe } from '../common/disk.js';
import { wordsOf, timeIn } from './words.js';
import { kept, fresh } from '../common/api.js';
import { createReceipts } from './uplink/receipts.js';

const { AndroidImportance: LOUD } = Notifications;
const words = () => wordsOf(getPrefs().lang);
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: !isAwake(), shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

const RING = [0, 500, 200, 500];
/** Android shows these names in its settings, in the language of the driver. */
export async function channels() {
  const t = words();
  await Notifications.setNotificationChannelAsync('office', { name: t.chOffice, importance: LOUD.MAX, vibrationPattern: RING, bypassDnd: false }).catch(() => {});
  await Notifications.setNotificationChannelAsync('remind', { name: t.chRemind, importance: LOUD.HIGH, vibrationPattern: [0, 300] }).catch(() => {});
}
export const mayTell = async () => (await Notifications.getPermissionsAsync().catch(() => ({ granted: false }))).granted;
/** Asks once; Android decides whether it still shows the question. */
export async function askToTell() {
  await channels();
  if (Platform.OS !== 'android' || Platform.Version < 33) return mayTell();
  return (await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => null)) === 'granted';
}

// ---------- the office calls ----------
const RINGS = 6, EVERY_MS = 4000; // then it only stays on the screen
const calls = createStore({ list: [] }); // oldest first; what the driver has not read
export const useCalls = () => calls.use((s) => s.list);
const read = new Set(safe.get('read') ?? []); // confirmed here, so that it never rings again
export const receipts = createReceipts();
let rings = 0, rangAt = 0;

export function got(messages = []) {
  for (const m of messages) if (read.has(m.id)) receipts.read(m.id); // the server did not hear that it was read
  const known = new Set(calls.get().list.map((m) => m.id)), fresh_ = messages.filter((m) => !read.has(m.id) && !known.has(m.id));
  if (!fresh_.length) return;
  // A new "where are you?" stands for the old one.
  calls.set({ list: [...calls.get().list.filter((m) => m.kind !== 'poke' || !fresh_.some((x) => x.kind === 'poke')), ...fresh_] });
  rings = 0;
  ring();
}
/** Called again and again while the app runs: rings a few times until somebody looks. */
export function ring(now = Date.now()) {
  const m = calls.get().list[0];
  if (!m || rings >= RINGS || now - rangAt < EVERY_MS - 300) return;
  rings++; rangAt = now;
  const t = words();
  Vibration.vibrate(RING);
  Notifications.scheduleNotificationAsync({ identifier: 'office', content: { title: m.kind === 'text' ? t.fromOffice : m.kind === 'sos' ? t.sosSeen : t.poke, body: m.text ?? (m.kind === 'poke' ? t.pokeMore : ''), sound: true, sticky: false }, trigger: { channelId: 'office' } }).catch(() => {});
}
/** The driver pressed OK. `tell(id, done)`: says so to the server at once, when there is a connection; if not, the next position does. */
export function confirm(m, tell = () => {}) {
  read.add(m.id);
  safe.set('read', [...read].slice(-50));
  receipts.read(m.id);
  calls.set({ list: calls.get().list.filter((x) => x.id !== m.id) });
  Vibration.cancel();
  rings = 0; rangAt = 0;
  Notifications.dismissNotificationAsync('office').catch(() => {});
  tell(m.id, () => receipts.told(m.id));
}
/** The trip is over: what the office said about it is, too. */
export const quiet = () => { receipts.again(); calls.set({ list: [] }); Vibration.cancel(); Notifications.dismissNotificationAsync('office').catch(() => {}); };

// ---------- before a trip ----------
const BEFORE = 30 * 60_000, NEXT = '/driver/next?days=7', MOST = 20;
/** The coming trips, asked for again; the phone reminds once for each, also when the app is closed. */
export async function planReminders(ask = true) {
  const list = (ask ? await fresh(NEXT).catch(() => null) : null) ?? kept(NEXT) ?? [];
  const { lang, remind } = getPrefs(), t = words(), now = Date.now();
  const want = remind ? list.filter((r) => r.from - BEFORE > now).slice(0, MOST) : [];
  const sign = JSON.stringify([lang, want.map((r) => [r.from, r.name, r.busName])]);
  if (safe.get('reminders') === sign) return; // nothing changed, so nothing is set again
  const old = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(old.filter((n) => n.identifier.startsWith('go-')).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
  for (const r of want) {
    await Notifications.scheduleNotificationAsync({
      identifier: `go-${r.from}`, content: { title: t.soon, body: [timeIn(lang, r.from), r.name, r.busName].filter(Boolean).join(', '), sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.from - BEFORE, channelId: 'remind' },
    }).catch(() => {});
  }
  safe.set('reminders', sign);
}
const DUTY = 'duty-out', AFTER = 15 * 60_000;
/** Once, a little after the shift, when nobody has checked out by then; also when the app is closed. `duty` as in /me. */
export async function planDutyEnd(duty) {
  const at = getPrefs().remind && duty?.since != null && duty.to ? duty.to + AFTER : 0, t = words(), sign = at > Date.now() ? `${at} ${t.dutyOver}` : null;
  if ((safe.get(DUTY) ?? null) === sign) return;
  await Notifications.cancelScheduledNotificationAsync(DUTY).catch(() => {});
  if (!sign) return void safe.drop(DUTY);
  safe.set(DUTY, sign);
  await Notifications.scheduleNotificationAsync({ identifier: DUTY, content: { title: t.dutyOver, body: t.dutyOverMore, sound: true }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'remind' } }).catch(() => {});
}
export async function forgetAlerts() { quiet(); safe.drop('reminders'); safe.drop(DUTY); await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); }
