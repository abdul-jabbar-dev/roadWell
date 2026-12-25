// The first page: what is going on in one line, the trip, and what this trip needs. The one big button is always in the same place.
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Card, Choice, Field, Foot, Head, Hint, Icon, Row, Rows, Sheet, T, Tile, Tiles, Trouble, useEvery, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { api, logout } from '../common/api.js';
import { repeatsIn, troubleOf } from './words.js';
import { aheadOf, callForHelp, end, keepWaiting, sayReport, sayStatus, skipStop, start, useDrive } from './drive.js';
import { reloadMe, useGet, useLines, useLive, useSpots } from './live.js';
import { usePull } from '../common/person.jsx';
import { planReminders } from './alerts.js';
import { useParcels } from './parcels.js';
import Riders from './Riders.jsx';
import Parcels from './Parcels.jsx';
import Costs from './Costs.jsx';
import Duty from './Duty.jsx';
import Tester from './Tester.jsx';
import RideCode from '../common/RideCode.jsx';
import { tester, useTester } from './tester.js';

const NONE = [];
export default function Trip() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), { lineOf } = useLines();
  const me = useLive((s) => s.me), mine = useLive((s) => s.mine), waiting = useLive((s) => s.waiting), linked = useLive((s) => s.linked), online = useLive((s) => s.online), ended = useLive((s) => s.expired), d = useDrive(), expired = ended || d.expired, made = useTester((s) => s.on);
  const pull = usePull(), spots = useSpots(lineOf(mine));
  const [tab, setTab] = useState(null), [asking, setAsking] = useState(false), [own, setOwn] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');

  // The trip ended here counts, also while the server does not know it yet.
  const trip = mine?.trip && mine.trip.id !== d.ending ? mine.trip : null, line = trip ? lineOf(mine) : null, stops = line?.stops ?? NONE, type = trip?.type ?? 'passenger', going = !!trip && !mine.waiting;
  const sharing = d.sharing, ahead = going || sharing ? aheadOf(trip?.id, mine?.etas, d.skipped) : NONE, [next] = ahead, last = ahead.at(-1);
  const skip = trip && sharing && ahead.length > 1 ? <Skip key={next.stopId} stop={next} after={ahead[1]} onSkip={() => skipStop(trip.id, next.stopId)} /> : null;
  const parcels = useParcels(stops, trip?.id), toGive = parcels.left.length;
  const parts = [
    trip && ['passenger', 'mixed'].includes(type) && ['people', t.people, trip.seats?.aboard || 0],
    ((trip && ['parcel', 'mixed'].includes(type)) || toGive + parcels.failed.length > 0 || parcels.cash > 0) && ['parcels', t.parcels, toGive],
    me?.org?.costs && sharing && trip && ['costs', t.costs, 0], // only while a trip is driven; later ones from Me > history
  ].filter(Boolean);
  const shown = parts.some(([k]) => k === tab) ? tab : parts[0]?.[0];
  const status = d.status !== undefined ? d.status : mine?.status ?? null, report = d.report !== undefined ? d.report : mine?.report?.kind ?? null;

  const attempt = async (work) => { setBusy(true); setError(''); try { await work(); } catch (e) { setError(troubleOf(e)); } setBusy(false); };
  const go = (id, name) => attempt(async () => { if (made) tester.run(true); await start(id, name); });
  const finish = () => { setAsking(false); if (made) tester.run(false); attempt(end); };
  const resume = () => attempt(async () => { const was = me.resume; await api('/driver/resume', { method: 'POST' }); if (made) tester.run(true); await start(was.id, was.routeName); reloadMe().catch(() => {}); });
  // The office ended the trip while the tester was driving it.
  useEffect(() => { if (!sharing) tester.run(false); }, [sharing]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <State d={d} expired={expired} trip={trip} me={me} online={online} linked={linked} top={inset.top} />
      <ScrollView refreshControl={pull} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, paddingBottom: 28, gap: 14 }}>
        {expired && <Btn icon="lock-outline" label={t.login} onPress={() => { keepWaiting(); logout(); }} />}
        {me?.developer && <Tester line={line} stops={stops} tripId={trip?.id} />}
        {!sharing && <Duty />}
        {trip && <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><Hint>{t[type]}</Hint><Hint style={{ flexShrink: 1, textAlign: 'right' }}>{mine.name}</Hint></View>
          <T size={23} w={800}>{line?.name ?? trip.title}</T>
          {!sharing && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="clock-outline" c="muted" /><T size={18}>{t.startsAt} <T size={18} w={800}>{t.dayOf(trip.startAt)}, {t.at(trip.startAt)}</T></T></View>}
          {line?.note ? <View style={{ backgroundColor: c.note, borderWidth: 1, borderColor: c.noteLine, borderRadius: 10, padding: 10 }}><T>{line.note}</T></View> : null}
          {(last || (sharing && d.fix)) && <Figures fix={sharing ? d.fix : null} next={shown === 'people' ? null : next} last={last} arrival={trip.arrival} />}
          {shown !== 'people' && skip}
        </Card>}
        <Trouble text={error} />

        {trip && sharing && <View style={{ gap: 8 }}>
          <Tiles>
            <Tile icon="traffic-light" label={t.jam} on={report === 'jam'} onPress={() => sayReport(report === 'jam' ? null : 'jam')} />
            <Tile icon="wrench" label={t.broken} on={status === 'broken'} onPress={() => sayStatus(trip.id, status === 'broken' ? null : 'broken')} />
            <Tile icon="car-emergency" label={t.accident} on={report === 'accident'} onPress={() => sayReport(report === 'accident' ? null : 'accident')} />
          </Tiles>
          {(status === 'broken' || ['jam', 'accident'].includes(report)) && <Hint center>{t.told}</Hint>}
        </View>}
        {(sharing || trip) && <Sos state={d.sos} />}

        {!trip && !sharing && <>
          {me?.resume && <Btn kind="plain" icon="history" label={t.resume} sub={me.resume.routeName} busy={busy} onPress={resume} />}
          <Next />
          {!me?.blocked && <Btn small kind="quiet" icon="plus" label={t.own} onPress={() => setOwn(true)} />}
        </>}

        {parts.length > 1 && <Choice options={parts.map(([k, label, count]) => [k, label, count ? t.n(count) : null])} value={shown} onChange={setTab} />}
        {trip && <RideCode tripId={trip.id} />}
        {trip && shown === 'people' && <Riders key={trip.id} bus={mine} ahead={ahead} skip={skip} status={status} stops={stops} waiting={waiting} spots={spots} onSpace={(v) => sayStatus(trip.id, v)} />}
        {shown === 'parcels' && <Parcels mine={parcels} stops={stops} next={next} />}
        {shown === 'costs' && trip && <Costs trip={trip.id} />}
        {trip && <Next after />}
      </ScrollView>

      {(sharing || trip) && <View style={{ padding: 12, paddingHorizontal: 14, borderTopWidth: 1, borderColor: c.line, backgroundColor: c.bg }}>
        {sharing ? <Btn kind="stop" icon="stop" label={t.end} onPress={() => setAsking(true)} /> : <Btn icon="play" label={going ? t.goOn : t.start} busy={busy} onPress={() => go(trip.id, line?.name ?? trip.title)} />}
      </View>}
      {asking && <Sheet title={t.sure} lead={t.sureMore} onClose={() => setAsking(false)} foot={<Foot kind="stop" label={t.yes} back={t.no} onBack={() => setAsking(false)} onPress={finish} />}>
        {toGive > 0 && <Card style={{ flexDirection: 'row', alignItems: 'center' }}><Icon name="package-variant-closed" size={28} /><T style={{ flex: 1 }}><T w={800}>{t.n(toGive)}</T> {t.few(toGive, t.leftParcels)}</T></Card>}
      </Sheet>}
      {own && <Own onClose={() => setOwn(false)} />}
    </View>
  );
}

const TONES = { live: ['ok', 'onOk', 'check-circle'], over: ['ok', 'onOk', 'flag-checkered'], sending: ['ok', 'onOk', 'cloud-upload-outline'], noNet: ['warn', 'onWarn', 'wifi-off'], noGps: ['warn', 'onWarn', 'satellite-variant'], fake: ['warn', 'onWarn', 'alert'], blocked: ['badBg', 'badFg', 'lock-outline'], expired: ['badBg', 'badFg', 'lock-outline'], finding: ['soft', 'text', 'crosshairs-gps'], loading: ['soft', 'text', 'timer-sand'], ready: ['plan', 'onPlan', 'steering'], noTrip: ['soft', 'text', 'calendar-clock-outline'] };
/** In one colour and a few words: is all well? */
function State({ d, expired, trip, me, online, linked, top }) {
  const t = useWords(), c = useColors();
  const state = expired ? 'expired' : me?.blocked ? 'blocked' : d.sharing ? (!online || !d.net ? 'noNet' : d.why === 'fake' ? 'fake' : d.weak != null ? 'noGps' : d.fix ? 'live' : 'finding')
    : d.ending ? 'sending' : trip ? 'ready' : d.finished ? 'over' : !me ? (online ? 'loading' : 'noNet') : !online ? 'noNet' : linked ? 'noTrip' : 'loading';
  const more = state === 'noNet' ? (d.sharing ? `${t.noNetMore}${d.pending > 1 ? ` (${t.n(d.pending)} ${t.kept})` : ''}` : t.noNetIdle) : state === 'noGps' && d.weak > 1000 ? t.preciseMore : t[`${state}More`], [bg, fg, icon] = TONES[state];
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ backgroundColor: c[bg], paddingTop: top + 12, paddingBottom: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon name={icon} size={32} c={fg} />
      <View style={{ flex: 1 }}><T size={21} w={800} c={fg}>{state === 'sending' ? t.over : t[state]}</T>{more ? <T size={15} c={fg}>{more}</T> : null}</View>
    </View>
  );
}

/** For a stop where nobody gets on or off. Asked once more, because it cannot be taken back. */
function Skip({ stop, after, onSkip }) {
  const t = useWords(), [asking, setAsking] = useState(false);
  return <>
    <Btn small kind="plain" icon="skip-next" label={t.skip} onPress={() => setAsking(true)} />
    {asking && <Sheet title={`${t.skipSure}: ${stop.name}`} lead={`${t.skipMore}: ${after.name}`} onClose={() => setAsking(false)} foot={<Foot label={t.skipYes} back={t.skipNo} onBack={() => setAsking(false)} onPress={() => { setAsking(false); onSkip(); }} />} />}
  </>;
}

function Figures({ fix, next, last, arrival }) {
  const t = useWords(), minutes = next?.seconds == null ? null : Math.round(next.seconds / 60);
  const one = (label, value) => <View key={label} style={{ flex: 1 }}><Hint size={14} numberOfLines={1}>{label}</Hint><T size={21} w={800} numberOfLines={1} adjustsFontSizeToFit>{value}</T></View>;
  return <View style={{ gap: 8 }}>
    {next && <View><Hint size={14}>{next === last ? t.last : t.next}</Hint><View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T size={19} w={600} style={{ flex: 1 }}>{next.name}</T><T size={19} w={800}>{minutes == null ? t.far(next.meters) : minutes < 1 ? t.nearly : `${t.n(minutes)} ${t.minute}`}</T></View></View>}
    <View style={{ flexDirection: 'row', gap: 12 }}>{fix && one(t.speed, `${t.n(Math.round((fix.speed ?? 0) * 3.6))} ${t.kmh}`)}{last && one(t.left, t.far(last.meters))}{arrival && one(t.arrives, t.clock(arrival))}</View>
  </View>;
}

const ARMED_MS = 6000;
/** Two presses, so that a pocket or a bump on the road does not call the office. */
function Sos({ state }) {
  const t = useWords(), c = useColors(), [armed, setArmed] = useState(false), clock = useRef(null), once = useRef(false), full = armed || state === 'waiting' || state === 'sending';
  const arm = (on) => { clearTimeout(clock.current); once.current = on; setArmed(on); if (on) clock.current = setTimeout(() => arm(false), ARMED_MS); }; // `once`: on a slow phone the second press comes before the first one is drawn
  useEffect(() => () => clearTimeout(clock.current), []);
  const busy = ['sending', 'waiting', 'sent'].includes(state), press = () => { const sure = once.current; arm(!sure); if (sure) callForHelp(); };
  const words = armed ? t.sosSure : { idle: t.sosShort, sending: t.wait, waiting: t.sosWaiting, sent: t.sosSent, failed: t.failed }[state];
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={press} accessibilityLiveRegion="assertive" style={{ minHeight: 54, borderRadius: 14, borderWidth: 2, borderColor: c.sos, backgroundColor: full ? c.sos : c.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8 }}>
      <Icon name={state === 'sent' ? 'check-circle' : 'lifebuoy'} size={26} c={full ? '#fff' : 'sos'} /><T size={18} w={800} c={full ? '#fff' : 'sos'} center style={{ flexShrink: 1 }}>{words}</T>
    </Pressable>
  );
}

/** What the schedule has for this driver. `after`: there is a trip now, so only the one behind it, in one line. */
export function Next({ after }) {
  const t = useWords(), c = useColors(), { data } = useGet('/driver/next?days=7', { every: 300_000 }), [, draw] = useState(0);
  useEvery(60_000, () => draw((n) => n + 1));
  useEffect(() => { if (data) planReminders(false); }, [data]);
  const list = (data ?? NONE).filter((r) => r.to == null || r.to > Date.now()), [next] = list;
  if (!data) return null;
  if (after) return next ? <Hint>{t.afterThis}: <T size={15} w={600}>{t.dayOf(next.from)}, {t.at(next.from)}</T> {next.name}</Hint> : null;
  return (
    <>
      <Head>{t.upNext}</Head>
      {!next ? <Hint>{t.noNext}</Hint> : <Card strong>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><Hint>{t.dayOf(next.from)}</Hint><T size={15} w={600} c="accent">{t.away(next.from - Date.now())}</T></View>
        <T size={28} w={800}>{t.at(next.from)}</T><T size={18} w={600}>{next.name}</T>{next.busName && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="bus-side" size={18} c="muted" /><Hint>{next.busName}</Hint></View>}
        <Repeats r={next} />
      </Card>}
      {list.length > 1 && <Rows>{list.slice(1, 3).map((r, i) => <Row key={r.from} first={!i} title={r.name} sub={[[t.dayOf(r.from), t.at(r.from), r.busName !== next.busName && r.busName].filter(Boolean).join(', '), repeatsIn(t.lang, r)].filter(Boolean).join('\n')} />)}</Rows>}
    </>
  );
}

/** A small line under a trip that a schedule makes: who made it and on which days, so that it is no surprise. */
export function Repeats({ r }) {
  const t = useWords(), text = repeatsIn(t.lang, r);
  return text ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="calendar-clock-outline" size={16} c="muted" /><Hint size={14} style={{ flexShrink: 1 }}>{text}</Hint></View> : null;
}

/** A trip that the office did not give. */
function Own({ onClose }) {
  const t = useWords(), me = useLive((s) => s.me), buses = useLive((s) => s.buses), { routes } = useLines(), [f, setF] = useState({ route: me?.usual?.routeId ?? null, bus: me?.usual?.busId ?? null, way: 'incoming' }), [open, setOpen] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const good = (routes ?? NONE).filter((r) => r.stops?.length > 1), route = good.find((r) => r.id === f.route), list = [...buses.values()].filter((b) => !b.guest), bus = list.find((b) => b.busId === f.bus);
  const submit = async () => {
    setBusy(true); setError('');
    try { await api('/driver/trips', { method: 'POST', body: { route_id: f.route, bus_id: f.bus, direction: f.way } }); await reloadMe(); onClose(); } catch (e) { setError(troubleOf(e)); setBusy(false); }
  };
  if (open) return <Sheet title={open === 'route' ? t.route : t.vehicle} onClose={() => setOpen(null)}><Rows>{open === 'route'
    ? good.map((r, i) => <Row key={r.id} first={!i} title={r.name} chevron={false} right={r.id === f.route ? <Icon name="check" c="accent" /> : null} onPress={() => { setF({ ...f, route: r.id }); setOpen(null); }} />)
    : list.map((b, i) => { const taken = !!b.trip && b.driverId !== me?.id && !me?.developer; return <Row key={b.busId} first={!i} title={b.name} sub={[b.plate, b.trip && t.inUse].filter(Boolean).join(', ')} tone={taken ? 'muted' : 'text'} chevron={false} right={b.busId === f.bus ? <Icon name="check" c="accent" /> : null} onPress={taken ? undefined : () => { setF({ ...f, bus: b.busId }); setOpen(null); }} />; })}</Rows>{!good.length && open === 'route' && <Hint>{t.noRoutes}</Hint>}</Sheet>;
  return (
    <Sheet title={t.own} lead={t.ownMore} busy={busy} onClose={onClose} foot={<Foot error={error} onBack={onClose} busy={busy} disabled={!route || !bus} label={t.makeTrip} onPress={submit} />}>
      <Rows><Row first icon="routes" title={route?.name ?? t.route} sub={route ? t.route : null} onPress={() => setOpen('route')} /><Row icon="bus-side" title={bus?.name ?? t.vehicle} sub={bus ? bus.plate : null} onPress={() => setOpen('bus')} /></Rows>
      <Field label={t.way}><Choice options={[['incoming', t.toBase], ['outgoing', t.fromBase]]} value={f.way} onChange={(way) => setF({ ...f, way })} /></Field>
    </Sheet>
  );
}
