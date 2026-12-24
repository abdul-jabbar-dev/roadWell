// The driver about themselves: picture, phone, what the office knows, their past days, and how this phone is set.
import Way from '../common/Way.jsx';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, Platform, Switch, View } from 'react-native';
import * as Battery from 'expo-battery';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { Btn, Card, Empty, Foot, Head, Hint, Page, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { changesPassword, logout } from '../common/api.js';
import { troubleOf } from './words.js';
import { setPref, usePref } from '../common/prefs.js';
import { askToTell, channels, forgetAlerts, mayTell, planReminders } from './alerts.js';
import { leave, mayLocate, useDrive } from './drive.js';
import { reloadMe, useGet, useLive } from './live.js';
import { Face, Looks, openSettings, Password, Phone, usePull } from '../common/person.jsx';

const SOON = 30 * 86_400_000;
export default function Me() { const [past, setPast] = useState(false); return past ? <History onBack={() => setPast(false)} /> : <Mine onHistory={() => setPast(true)} />; }

function Mine({ onHistory }) {
  const t = useWords(), me = useLive((s) => s.me), { data: p, error, reload } = useGet('/me/profile'), pull = usePull(), [open, setOpen] = useState(null);
  const m = p?.month, now = Date.now(), kind = { permanent: t.permanent, contract: t.contractKind, temporary: t.temporary }[p?.driverType];
  const facts = p ? [[t.email, p.email], [t.id, p.memberId], [t.branch, p.branch], [t.vendor, p.vendor], [t.contract, kind], [t.vehicle, p.vehicle && [p.vehicle.name, p.vehicle.plate].filter(Boolean).join(', ')], [t.until, p.until && t.date(p.until - 1)]].filter(([, v]) => v) : [];
  return (
    <Page title={t.tabMe} refresh={pull}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><Face me={me} /><View style={{ flex: 1 }}><T size={22} w={800}>{me?.name}</T><Hint>{[t.driver, me?.org?.name].filter(Boolean).join(', ')}</Hint></View></View>
      {error && !p && <Trouble text={troubleOf(error)} />}
      <Ready />
      {m && <><Head>{t.month}</Head><Card style={{ flexDirection: 'row' }}>{[[t.trips, m.trips], [t.hours, Math.round((m.ms ?? 0) / 360_000) / 10], m.km > 0 && [t.km, Math.round(m.km)]].filter(Boolean).map(([k, v]) => <View key={k} style={{ flex: 1 }}><T size={26} w={800}>{t.n(v)}</T><Hint size={14}>{k}</Hint></View>)}</Card></>}
      <Rows><Row first icon="history" title={t.history} onPress={onHistory} /><Row icon="phone" title={t.phone} sub={p?.phone ?? me?.phone ?? t.noPhone} right={<T size={15} w={600} c="accent">{t.change}</T>} chevron={false} onPress={() => setOpen('phone')} /></Rows>
      {p?.papers?.length > 0 && <><Head>{t.papers}</Head><Rows>{p.papers.map((x, i) => <Row key={x.title} first={!i} title={x.title} right={<Pill tone={x.until <= now ? 'bad' : x.until - now < SOON ? 'warn' : 'ok'}>{x.until <= now ? t.ended : t.ends} {t.date(x.until - 1)}</Pill>} />)}</Rows></>}
      {facts.length > 0 && <Rows>{facts.map(([k, v], i) => <Row key={k} first={!i} title={k} right={String(v)} />)}</Rows>}
      <Settings />
      <Rows>{changesPassword() && <Row first icon="lock-outline" title={t.newPassword} onPress={() => setOpen('password')} />}<Row first={!changesPassword()} icon="logout" title={t.logout} tone="badFg" chevron={false} onPress={() => setOpen('logout')} /></Rows>
      {open === 'phone' && <Phone now={p?.phone ?? me?.phone ?? ''} onClose={() => setOpen(null)} onDone={() => { reload(); reloadMe().catch(() => {}); setOpen(null); }} />}
      {open === 'password' && <Password onClose={() => setOpen(null)} />}
      {open === 'logout' && <Logout onClose={() => setOpen(null)} />}
    </Page>
  );
}

/** What must be allowed so that a trip never stops in a pocket. Only what is missing is shown. */
function Ready() {
  const t = useWords(), [bad, setBad] = useState([]), sharing = useDrive((s) => s.sharing);
  const look = useCallback(async () => {
    const list = [];
    try { await mayLocate(true); } catch (e) { list.push(e.key); }
    if (Platform.OS === 'android' && (await Battery.isBatteryOptimizationEnabledAsync().catch(() => false))) list.push('saver');
    setBad(list);
  }, []);
  useEffect(() => { look(); const s = AppState.addEventListener('change', (n) => n === 'active' && look()); return () => s.remove(); }, [look, sharing]);
  if (!bad.length) return null;
  const act = {
    gpsDenied: async () => { const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted && !p.canAskAgain) openSettings(); look(); }, precise: openSettings,
    gpsOff: () => Location.enableNetworkProviderAsync().catch(() => {}).then(look), saver: () => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).catch(openSettings),
  };
  return <><Head>{t.phoneReady}</Head><Rows>{bad.map((k, i) => <Row key={k} first={!i} icon={k === 'saver' ? 'battery-alert' : 'crosshairs-gps'} title={t[k]} sub={t[`${k}More`]} onPress={act[k]} />)}</Rows>{bad.includes('saver') && <Hint size={14}>{t.autostart}</Hint>}</>;
}

function Settings() {
  const t = useWords(), c = useColors(), remind = usePref('remind'), [denied, setDenied] = useState(false);
  useEffect(() => { mayTell().then((ok) => setDenied(!ok)); const s = AppState.addEventListener('change', (n) => n === 'active' && mayTell().then((ok) => setDenied(!ok))); return () => s.remove(); }, []);
  const turn = async (on) => { setPref({ remind: on }); if (on) setDenied(!(await askToTell())); planReminders(); };
  return (
    <>
      <Looks onLang={() => { channels(); planReminders(false); }} />
      <Rows><Row first icon="bell-outline" title={t.remindOn} sub={t.remindText} chevron={false} right={<Switch accessibilityLabel={t.remindOn} value={remind} onValueChange={turn} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" />} />{remind && denied && <Row icon="bell-off-outline" title={t.remindDenied} tone="badFg" onPress={async () => { if (await askToTell()) setDenied(false); else openSettings(); }} />}</Rows>
    </>
  );
}

function Logout({ onClose }) {
  const t = useWords(), sharing = useDrive((s) => s.sharing), waiting = useDrive((s) => s.pending), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); await leave().catch(() => {}); await forgetAlerts().catch(() => {}); await logout(); };
  return <Sheet title={t.logoutSure} lead={[sharing && t.logoutTrip, waiting > 0 && t.logoutWaiting].filter(Boolean).join(' ') || null} busy={busy} onClose={onClose} foot={<Foot kind="stop" onBack={onClose} busy={busy} label={t.logout} onPress={go} />} />;
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function History({ onBack }) {
  const t = useWords(), [back, setBack] = useState(0), day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() - back);
  const { data, error, asked, reload } = useGet(`/history?date=${dayKey(day)}`, { lasting: false }), pull = usePull();
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => s.remove(); }, [onBack]);
  const [way, setWay] = useState(null);
  if (way) return <Way title={way.route_name ?? t.noFixed} lead={[way.bus_name, t.dayOf(way.started)].filter(Boolean).join(', ')} path={`/driver/trips/${way.trip_id}/path`} every={way.ended ? undefined : 20_000} onBack={() => setWay(null)} />;
  return (
    <Page title={t.history} onBack={onBack} refresh={pull}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Btn small kind="plain" icon="arrow-left" accessibilityLabel={t.yesterday} onPress={() => setBack(back + 1)} /><T size={18} w={800} center style={{ flex: 1 }}>{t.dayOf(day.getTime())}</T><Btn small kind="plain" icon="chevron-right" accessibilityLabel={t.tomorrow} disabled={!back} onPress={() => setBack(back - 1)} /></View>
      {error && !data && <Trouble text={troubleOf(error)} />}
      {!data && !asked && <Hint center>{t.wait}</Hint>}
      {data && !data.length && <Card><Empty icon="history" title={t.noHistory} /></Card>}
      {data?.map((x) => {
        const facts = [x.riders > 0 && [x.riders, t.carried], x.parcels > 0 && [x.parcels, t.parcelsGiven], x.stops?.length > 0 && [x.stops.length, t.stopsWord]].filter(Boolean);
        return <Card key={`${x.bus_id}-${x.started}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><T size={17} w={800}>{t.at(x.started)}{x.ended ? ` – ${t.at(x.ended)}` : ''}</T>{x.ended ? <Hint>{t.span(x.ended - x.started)}</Hint> : <Pill tone="ok">{t.stLive}</Pill>}</View>
          <T size={17} w={600}>{x.route_name ?? t.noFixed}</T>{x.bus_name ? <Hint>{x.bus_name}</Hint> : null}
          {facts.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{facts.map(([n, w]) => <T key={w}><T w={800}>{t.n(n)}</T> {t.few(n, w)}</T>)}</View>}
          {x.spent > 0 && <T><T w={800}>{t.taka(x.spent)}</T> {t.spent}</T>}
          {x.topSpeed > 0 && <Hint>{t.topSpeed}: {t.n(Math.round(x.topSpeed * 3.6))} {t.kmh}</Hint>}
          {x.no_gps ? <Hint>{t.noGpsCame}</Hint> : null}
          {x.trip_id && !x.went_on && !x.no_gps ? <Btn small kind="plain" icon="map-marker-path" label={t.whereWhen} onPress={() => setWay(x)} /> : null}
        </Card>;
      })}
    </Page>
  );
}
