// The driver about themselves, on one page: first what is theirs (vehicle, numbers, past days, papers), then how the app is set.
import Way from '../common/Way.jsx';
import { useEffect, useState } from 'react';
import { AppState, BackHandler, Switch, View } from 'react-native';
import { Btn, Card, Empty, Foot, Head, Hint, Icon, Input, Page, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { api, changesPassword, logout } from '../common/api.js';
import { plainDigits, troubleOf } from './words.js';
import { setPref, usePref } from '../common/prefs.js';
import { askToTell, channels, forgetAlerts, mayTell, planReminders } from './alerts.js';
import { leave, useDrive } from './drive.js';
import { reloadMe, useGet, useLive } from './live.js';
import { Face, Looks, openSettings, Password, usePull } from '../common/person.jsx';
import { Missing } from '../common/Ready.jsx';
import { Bill } from './Costs.jsx';

const SOON = 30 * 86_400_000;
export default function Me() { const [past, setPast] = useState(false); return past ? <History onBack={() => setPast(false)} /> : <Mine onHistory={() => setPast(true)} />; }

// What this phone must allow for a trip. Asked when the app starts too (App.jsx); here it stays in sight while something is missing.
const CHECKS = ['located', 'precise', 'gpsOn', 'saver'];
/** One page: who I am and my numbers, then how this phone is set. */
function Mine({ onHistory }) {
  const t = useWords(), me = useLive((s) => s.me), { data: p, error, reload } = useGet('/me/profile'), pull = usePull(), [open, setOpen] = useState(null);
  const m = p?.month, now = Date.now(), fixed = p ? p.phone : me?.phone ?? null, forTrips = p?.tripPhone ?? null, bus = p?.vehicle;
  const done = () => { reload(); reloadMe().catch(() => {}); setOpen(null); };
  return (
    <Page title={t.tabMe} refresh={pull}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><Face me={me} /><View style={{ flex: 1 }}><T size={22} w={800}>{me?.name}</T><Hint>{[t.driver, me?.org?.name, p?.memberId && `${t.id} ${p.memberId}`].filter(Boolean).join(', ')}</Hint></View></View>
      {error && !p && <Trouble text={troubleOf(error)} />}
      <Missing checks={CHECKS} title={t.phoneReady} />
      {m && <Card style={{ flexDirection: 'row' }}>{[[t.trips, m.trips], [t.hours, Math.round((m.ms ?? 0) / 360_000) / 10], m.km > 0 && [t.km, Math.round(m.km)]].filter(Boolean).map(([k, v]) => <View key={k} style={{ flex: 1 }}><T size={26} w={800}>{t.n(v)}</T><Hint size={14}>{k}</Hint></View>)}</Card>}

      <Head>{t.personal}</Head>
      <Rows>
        <Row first icon="bus-side" title={bus?.name ?? t.vehicle} sub={bus ? bus.plate : p && t.noVehicle} right={bus ? <Pill>{t.byDefault}</Pill> : null} />
        <Row icon="phone" title={t.fixedPhone} sub={fixed ?? t.fixedPhoneNone} chevron={false} right={fixed ? <Icon name="lock-outline" c="muted" /> : <T size={15} w={600} c="accent">{t.change}</T>} onPress={p && !fixed ? () => setOpen('phone') : undefined} />
        <Row icon="cellphone" title={t.tripPhone} sub={forTrips ?? (fixed ? `${fixed}, ${t.tripPhoneSame}` : t.noPhone)} chevron={false} right={<T size={15} w={600} c="accent">{t.change}</T>} onPress={p ? () => setOpen('tripPhone') : undefined} />
        <Row icon="history" title={t.history} onPress={onHistory} />
      </Rows>
      <Hint size={14}>{t.tripPhoneMore}</Hint>
      {p?.papers?.length > 0 && <><Head>{t.papers}</Head><Rows>{p.papers.map((x, i) => <Row key={x.title} first={!i} title={x.title} right={<Pill tone={x.until <= now ? 'bad' : x.until - now < SOON ? 'warn' : 'ok'}>{x.until <= now ? t.ended : t.ends} {t.date(x.until - 1)}</Pill>} />)}</Rows></>}

      <Head>{t.appSettings}</Head>
      <Settings />
      <Rows>{changesPassword() && <Row first icon="lock-outline" title={t.newPassword} onPress={() => setOpen('password')} />}<Row first={!changesPassword()} icon="logout" title={t.logout} tone="badFg" chevron={false} onPress={() => setOpen('logout')} /></Rows>
      {(open === 'phone' || open === 'tripPhone') && <PhoneNumber which={open} now={open === 'phone' ? '' : forTrips ?? ''} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'password' && <Password onClose={() => setOpen(null)} />}
      {open === 'logout' && <Logout onClose={() => setOpen(null)} />}
    </Page>
  );
}

/** `which`: 'phone', the fixed number, written once and then by nobody; or 'tripPhone', changed whenever they like ('' is the fixed one again). */
function PhoneNumber({ which, now, onClose, onDone }) {
  const t = useWords(), c = useColors(), fixed = which === 'phone', [text, setText] = useState(now), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await api('/me/profile', { method: 'PATCH', body: { [which]: plainDigits(text).trim() } }); onDone(); } catch (e) { setError(e.status === 400 ? 'badPhone' : troubleOf(e)); setBusy(false); } };
  return (
    <Sheet title={fixed ? t.fixedPhone : t.tripPhone} busy={busy} onClose={onClose} foot={<Foot error={error} onBack={onClose} busy={busy} disabled={fixed && !text.trim()} label={t.save} onPress={save} />}>
      {fixed ? <View style={{ backgroundColor: c.warn, borderRadius: 10, padding: 12, flexDirection: 'row', gap: 10 }}><Icon name="alert" c="onWarn" /><T w={600} c="onWarn" style={{ flex: 1 }}>{t.fixedWarn}</T></View> : <Hint>{t.tripPhoneMore}</Hint>}
      <Input accessibilityLabel={fixed ? t.fixedPhone : t.tripPhone} keyboardType="phone-pad" autoComplete="tel" autoFocus maxLength={20} value={text} onChangeText={(v) => { setError(''); setText(v); }} style={{ fontSize: 24 }} />
      {!fixed && <Hint size={14}>{t.tripPhoneEmpty}</Hint>}
    </Sheet>
  );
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
  const [way, setWay] = useState(null), [bill, setBill] = useState(null), costs = useLive((s) => s.me?.org?.costs);
  if (bill) return <Bill trip={bill} onBack={() => setBill(null)} />;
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
          {costs && x.trip_id && x.ended ? <Btn small kind="plain" icon="cash" label={t.costs} onPress={() => setBill(x.trip_id)} /> : null}
        </Card>;
      })}
    </Page>
  );
}
