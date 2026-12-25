// "Time to leave": one alert for each trip and stop. While the app is open it follows the bus. When it is closed the phone keeps
// one alarm, set for what was known then: there is no push service behind it, so it cannot follow a bus that gets late afterwards.
import { AppState, PermissionsAndroid, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { signedIn } from '../common/api.js';
import { safe } from '../common/disk.js';
import { usual } from '../common/live.js';
import { getPrefs, setPref } from '../common/prefs.js';
import { isAwake } from '../common/store.js';
import { spanIn, timeIn, wordsOf } from './words.js';
import { lookNow } from './live.js';
import { advice, plannedAt, remindAt } from './pick.js';
import { riding, rodeOn } from './waiting.js';

const ID = 'leave', LOOK_MS = 5000, BUZZ = [0, 400, 200, 400];
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

const words = () => wordsOf(getPrefs().lang);
export const channels = () => Notifications.setNotificationChannelAsync('leave', { name: words().chLeave, importance: Notifications.AndroidImportance.HIGH, vibrationPattern: BUZZ }).catch(() => {});
export const mayTell = async () => (await Notifications.getPermissionsAsync().catch(() => ({ granted: false }))).granted;
async function askToTell() {
  await channels();
  if (Platform.OS !== 'android' || Platform.Version < 33) return mayTell();
  return (await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => null)) === 'granted';
}
/** On: for the direction in which the next bus drives now, so that the way home rings no alarm for the way there. */
export async function alertOn(way) { const ok = await askToTell(); setPref({ alert: true, alertWay: way ?? null }); return ok; }
export function alertOff() { setPref({ alert: false }); clear(); }

const clear = () => { Notifications.cancelScheduledNotificationAsync(ID).catch(() => {}); };
const right = (direction) => { const { alertWay } = getPrefs(); return !alertWay || !direction || direction === alertWay; };
const said = (mine) => !!mine && !mine.auto; // chosen by hand: then the direction does not matter
const saying = (bus, stop, at, title) => ({ title, body: `${stop.name}: ${bus ? `${bus}, ` : ''}${timeIn(getPrefs().lang, at)}`, sound: true });

function check() {
  if (!getPrefs().alert || !isAwake() || !signedIn() || riding()) return; // who is on a bus need not leave for one
  const { bus, stop, walk, tooFar, mine } = lookNow();
  if (!bus || rodeOn(bus.trip?.id) || tooFar || !usual(bus) || !(said(mine) || right(bus.trip?.direction))) return;
  const a = advice(bus.eta.seconds, walk), key = `${bus.trip?.id ?? bus.busId}-${stop.id}`;
  if (!a.go || safe.get('told') === key) return;
  safe.set('told', key);
  Vibration.vibrate(BUZZ);
  const t = words();
  Notifications.scheduleNotificationAsync({ identifier: `${ID}-now`, content: saying(bus.name, stop, Date.now() + bus.eta.seconds * 1000, `${a.say === 'run' ? t.sayRun : a.say === 'soon' ? t.saySoon : t.sayNow} (${spanIn(getPrefs().lang, bus.eta.seconds * 1000)})`), trigger: { channelId: 'leave' } }).catch(() => {});
}
/** Back again. An alarm that has rung in the meantime is not told twice. */
function back() {
  const set = safe.get('alarm');
  if (set && set.at <= Date.now()) safe.set('told', set.key);
  safe.drop('alarm');
  clear();
}
/** The app is being left: one alarm from the bus that is on its way, or else from the timetable. */
function leave() {
  if (!getPrefs().alert || !signedIn() || riding()) return;
  const { bus, stop, ids, walk, tooFar, own, trips, mine, planned } = lookNow(), { route = null, alertWay } = getPrefs();
  if (!stop || tooFar) return;
  let at = null, content;
  const key = bus && `${bus.trip?.id ?? bus.busId}-${stop.id}`;
  if (bus && !rodeOn(bus.trip?.id) && usual(bus) && (said(mine) || right(bus.trip?.direction)) && safe.get('told') !== key) {
    at = remindAt(bus.eta.seconds, walk);
    content = saying(bus.name, stop, Date.now() + bus.eta.seconds * 1000, words().sayNow);
  }
  const live = at != null;
  if (!live) {
    const p = said(mine) ? planned : plannedAt(trips, ids, { routeId: own ? route : null, direction: alertWay });
    at = p && remindAt((p.at - Date.now()) / 1000, walk);
    content = p && saying(p.route, stop, p.at, words().sayNow);
  }
  safe.set('alarm', live ? { key, at } : null);
  if (at) Notifications.scheduleNotificationAsync({ identifier: ID, content, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'leave', delivery: 'alarmClock' } }).catch(() => {});
}
AppState.addEventListener('change', (now) => { if (now === 'background') leave(); else if (now === 'active') { back(); check(); } });

let clock = null;
export function beginAlerts() { channels(); back(); clock ??= setInterval(check, LOOK_MS); }
export async function forgetAlerts() { safe.drop('told'); safe.drop('alarm'); await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {}); }
