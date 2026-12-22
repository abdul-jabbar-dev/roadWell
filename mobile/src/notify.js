import { Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';

// Alerts made by the phone itself, for both apps. No push service and no account are involved.
const CHANNEL = 'bus';
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

/** What the person chose: sound, vibration and quiet hours (10 pm to 6 am). Set from the app's settings. */
const options = { sound: true, vibrate: true, quiet: false };
export const setNotifyOptions = (o) => Object.assign(options, o);
const quietNow = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };
function deliver(title, body, pattern) {
  if (options.quiet && quietNow()) return;
  if (options.vibrate) Vibration.vibrate(pattern);
  Notifications.scheduleNotificationAsync({ content: { title, body, sound: options.sound }, trigger: { channelId: CHANNEL } }).catch(() => {});
}

const channel = () => Notifications.setNotificationChannelAsync(CHANNEL, {
  name: 'Bus alerts', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 300, 150, 300], // the phone's own default sound
});

/** Asks once. True when alerts can be shown. */
export async function allowAlerts() {
  await channel(); // Android asks only after a channel exists
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (now.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}

export function alertNow(title, body) { deliver(title, body, [0, 300, 150, 300]); }

/** For when the app is closed: Android shows it at that time by itself. As an alarm clock, because some
 *  phones (OnePlus, Oppo) hold back everything else for many minutes to save battery. */
export function alertAt(date, title, body) {
  Notifications.scheduleNotificationAsync({ content: { title, body, sound: options.sound }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL, delivery: 'alarmClock' } }).catch(() => {});
}
export const forgetAlerts = () => Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});

/** Shown at once, with its own id so that the same news never stacks up twice. */
export function tell(title, body) { deliver(title, body, [0, 250, 120, 250]); }
