// What the phone must allow so that the app works: looked at when the app starts, and only what is missing is shown.
// Android cannot turn these on for us: one button asks for each in turn, and what only the settings can change opens there.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import * as Battery from 'expo-battery';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Foot, Head, Hint, Row, Rows, Sheet, useWords } from './ui.jsx';

const android = Platform.OS === 'android';
const settings = () => Linking.openSettings().then(() => true, () => false);
const where = () => Location.getForegroundPermissionsAsync().catch(() => null);
const rough = (p) => android && !!p?.granted && !!p.android?.accuracy && p.android.accuracy !== 'fine';

/**
 * Each: `missing()` says whether it is not there now; `fix()` asks for it, and says true when it left the app for the settings.
 * `title`, `more`: words. Asked in this order, because precise needs the permission first.
 */
export const CHECKS = {
  located: {
    icon: 'crosshairs-gps', title: 'gpsDenied', more: 'chkLocateMore', missing: async () => !(await where())?.granted,
    fix: async () => { const p = await Location.requestForegroundPermissionsAsync().catch(() => null); return !p?.granted && p?.canAskAgain === false ? settings() : false; },
  },
  precise: {
    // Asked again, Android offers to change "approximate" to "precise"; once refused, only the settings can.
    icon: 'crosshairs-gps', title: 'precise', more: 'preciseMore', missing: async () => rough(await where()),
    fix: async () => (rough(await Location.requestForegroundPermissionsAsync().catch(() => null)) ? settings() : false),
  },
  gpsOn: {
    icon: 'map-marker', title: 'gpsOff', more: 'chkGpsMore', missing: async () => !(await Location.hasServicesEnabledAsync().catch(() => true)),
    fix: async () => { await Location.enableNetworkProviderAsync().catch(() => {}); return false; }, // Android's own "turn on" window
  },
  saver: {
    android: true, icon: 'battery-alert', title: 'saver', more: 'chkSaverMore', missing: () => Battery.isBatteryOptimizationEnabledAsync().catch(() => false),
    fix: () => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).then(() => false, settings), // it waits until they come back
  },
  tell: {
    icon: 'bell-outline', title: 'chkTell', more: 'chkTellMore', missing: async () => !(await Notifications.getPermissionsAsync().catch(() => ({ granted: true }))).granted,
    fix: async () => {
      if (!android) return !(await Notifications.requestPermissionsAsync().catch(() => null))?.granted && settings();
      if (Platform.Version < 33) return settings(); // older Android asks nothing: it was turned off in the settings
      const answer = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => null);
      return answer === 'never_ask_again' ? settings() : false;
    },
  },
};
const used = (keys) => keys.filter((k) => CHECKS[k] && (android || !CHECKS[k].android));

/** Resolves when the person is back in the app, after the settings. Right away when the app was never left. */
const backHere = () => new Promise((done) => {
  let left = AppState.currentState !== 'active';
  const end = () => { s.remove(); clearTimeout(clock); done(); };
  const s = AppState.addEventListener('change', (n) => { if (n !== 'active') left = true; else if (left) end(); });
  const clock = setTimeout(() => { if (!left) end(); }, 2000);
});
/** Asks for each one that is still missing, one after the other. */
export async function walk(keys) {
  for (const k of used(keys)) {
    if (!(await CHECKS[k].missing().catch(() => false))) continue; // done already by the one before
    if (await CHECKS[k].fix().catch(() => false)) await backHere();
  }
}

/** `keys`: of CHECKS, in a list that does not change. Returns [the missing ones or null while looking, look again]. */
export function useMissing(keys) {
  const [bad, setBad] = useState(null), on = useRef(true), sign = keys.join();
  const look = useCallback(async () => {
    const list = [];
    for (const k of used(sign.split(','))) if (await CHECKS[k].missing().catch(() => false)) list.push(k);
    if (on.current) setBad(list);
    return list;
  }, [sign]);
  useEffect(() => { on.current = true; look(); const s = AppState.addEventListener('change', (n) => n === 'active' && look()); return () => { on.current = false; s.remove(); }; }, [look]);
  return [bad, look];
}

let later = false; // "Later" holds until the app is started again
/** Over the app when it starts, only when something is missing. */
export function StartCheck({ checks }) {
  const t = useWords(), [off, setOff] = useState(later), [bad, look] = useMissing(off ? [] : checks), [busy, setBusy] = useState(false); // put off: nothing more is looked at
  if (off || !bad?.length) return null;
  const skip = () => { later = true; setOff(true); };
  const go = async () => { setBusy(true); await walk(bad); await look(); setBusy(false); };
  return (
    <Sheet title={t.chkTitle} lead={t.chkMore} busy={busy} onClose={skip} foot={<Foot back={t.notNow} onBack={skip} busy={busy} label={t.chkGo} onPress={go} />}>
      <Rows>{bad.map((k, i) => <Row key={k} first={!i} icon={CHECKS[k].icon} title={t[CHECKS[k].title]} sub={t[CHECKS[k].more]} />)}</Rows>
      <Hint size={14}>{t.chkHow}</Hint>
      {bad.includes('saver') && <Hint size={14}>{t.autostart}</Hint>}
    </Sheet>
  );
}

/** The same as rows on a page, for later: a press asks for that one. `title`: the words above them. */
export function Missing({ checks, title }) {
  const t = useWords(), [bad, look] = useMissing(checks);
  if (!bad?.length) return null;
  return <>{title ? <Head>{title}</Head> : null}<Rows>{bad.map((k, i) => <Row key={k} first={!i} icon={CHECKS[k].icon} title={t[CHECKS[k].title]} sub={t[CHECKS[k].more]} onPress={() => walk([k]).then(look)} />)}</Rows>{bad.includes('saver') && <Hint size={14}>{t.autostart}</Hint>}</>;
}
