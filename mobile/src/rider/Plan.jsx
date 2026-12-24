// The schedule: what drives on a day, the notices of the office, and all routes with their stops.
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, Choice, Empty, Head, Hint, Icon, Page, Row, Rows, T, Trouble, useEvery, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { usePull } from '../common/person.jsx';
import { usePref } from '../common/prefs.js';
import { useShown } from '../common/Shell.jsx';
import { Dot, Notice, OneTrip, Routes } from '../common/trips.jsx';
import { withEnded } from '../common/ended.js';
import { useGet, useLive } from '../common/live.js';
import { troubleOf } from './words.js';
import { goTo, nav, useLook } from './live.js';
import Picker from './Picker.jsx';
import Way from '../common/Way.jsx';

const BOARD_MS = 60_000; // a trip that ends on a route that is not looked at is told by nobody
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inDays = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

export default function Plan() {
  const t = useWords(), [view, setView] = useState('trips'), [day, setDay] = useState(0), [choosing, setChoosing] = useState(false), route = usePref('route') ?? null, v = useLook(), here = useShown();
  const date = inDays(day), board = useGet(day < 0 ? `/board?date=${keyOf(date)}` : '/board', { lasting: day >= 0, every: day === 0 && here ? BOARD_MS : undefined }), pull = usePull(), [, tick] = useState(0), over = useLive((s) => s.over);
  useEvery(30_000, () => here && tick((n) => n + 1));
  const from = inDays(day).setHours(0, 0, 0, 0), to = inDays(day + 1).setHours(0, 0, 0, 0);
  // Today has also what began before midnight and is still on its way.
  const trips = (withEnded(board.data?.trips, over) ?? []).filter((x) => (!route || x.routeId === route) && x.startAt < to && (x.startAt >= from || (day === 0 && !x.endedAt)));
  const notices = (board.data?.notices ?? []).filter((n) => !n.route_id || !route || n.route_id === route), name = route ? v.byId.get(route)?.name : null;
  const [parcel, setParcel] = useState(null), [opened, setOpened] = useState(null);
  useEffect(() => { nav.set({ peek: here && opened ? { trip: opened } : null }); }, [here, opened]); // live while its card is open
  if (parcel) return <Delivery x={parcel} onBack={() => setParcel(null)} />;
  return (
    <Page title={t.tabPlan} refresh={pull}>
      <Choice options={[['trips', t.trips], ['routes', t.routes]]} value={view} onChange={setView} />
      {view === 'routes' ? <Routes routes={v.routes} /> : (
        <>
          <Days day={day} date={date} onDay={setDay} />
          {v.routes?.length > 1 && <Pressable accessibilityRole="button" onPress={() => setChoosing(true)} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8 }}>{route ? <Dot color={v.byId.get(route)?.color} /> : <Icon name="routes" size={20} c="muted" />}<T w={600} c="accent" style={{ flexShrink: 1 }}>{name ?? t.allRoutes}</T><Icon name="chevron-down" size={20} c="accent" /></Pressable>}
          {day === 0 && notices.map((n) => <Notice key={n.id} n={n} />)}
          <Trips board={board} trips={trips} v={v} onOpen={(id, on) => setOpened((was) => (on ? id : was === id ? null : was))} />
          <Deliveries onOpen={setParcel} />
        </>
      )}
      {choosing && <Picker only v={v} onClose={() => setChoosing(false)} />}
    </Page>
  );
}
/** Parcel trips that the office shows to this rider. For everybody else nothing is here. */
function Deliveries({ onOpen }) {
  const t = useWords(), { data } = useGet('/deliveries');
  if (!data?.length) return null;
  return <><Head>{t.deliveries}</Head><Rows>{data.map((x, i) => <Row key={x.id} first={!i} icon="package-variant-closed" title={x.name} sub={[t.date(x.startAt), t.at(x.startAt), x.bus].join(', ')} right={x.endedAt ? t.stOver : x.startAt > Date.now() ? t.stLater : t.onWay} onPress={() => onOpen(x)} />)}</Rows></>;
}
function Delivery({ x, onBack }) {
  const t = useWords(), line = (key, a, b) => <View key={key} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><Hint style={{ flex: 1 }}>{a}</Hint><T w={600}>{b}</T></View>;
  const facts = (d) => { const p = d?.parcels ?? [], end = d?.endedAt ?? x.endedAt; return <>{d?.points.length ? line('a', t.started, t.at(d.points[0][2])) : line('a', t.stLater, t.at(x.startAt))}{p.slice(0, 6).map((q, i) => line(i, q.item, q.at ? `${t.delivered} ${t.at(q.at)}` : q.status === 'failed' ? t.notDelivered : t.onWay))}{p.length > 6 && <Hint size={14}>+{t.n(p.length - 6)}</Hint>}{end ? line('z', t.endedAt, t.at(end)) : null}</>; };
  return <Way title={x.name} lead={[x.bus, t.date(x.startAt)].join(', ')} path={`/deliveries/${x.id}`} every={x.endedAt ? undefined : 20_000} facts={facts} onBack={onBack} />;
}
function Days({ day, date, onDay }) {
  const t = useWords(), c = useColors(), arrow = (icon, label, to, off) => <Btn small kind="plain" icon={icon} accessibilityLabel={label} disabled={off} onPress={() => onDay(to)} />;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{arrow('arrow-left', t.before, day - 1, day <= -60)}<Pressable accessibilityRole="button" disabled={!day} onPress={() => onDay(0)} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}><T size={18} w={800} center>{t.dayOf(date.getTime())}</T>{day ? <T size={13} style={{ color: c.accent }}>{t.today}: {t.show}</T> : null}</Pressable>{arrow('chevron-right', t.after, day + 1, day >= 1)}</View>;
}
function Trips({ board, trips, v, onOpen }) {
  const t = useWords(), buses = useLive((s) => s.buses);
  if (!board.data) return board.error ? <Trouble text={troubleOf(board.error)} /> : <Hint center>{t.wait}</Hint>;
  if (!trips.length) return <Card><Empty title={t.noTrips} /></Card>;
  const over = trips.filter((x) => x.endedAt).length, live = trips.filter((x) => x.active && !buses.get(x.busId)?.waiting).length, later = trips.length - over - live;
  return (
    <>
      <Hint>{[`${t.n(trips.length)} ${t.few(trips.length, t.trips.toLowerCase())}`, live && `${t.n(live)} ${t.nRunning}`, later && `${t.n(later)} ${t.nLater}`, over && `${t.n(over)} ${t.nOver}`].filter(Boolean).join(', ')}</Hint>
      {[...trips].sort((a, b) => !!a.endedAt - !!b.endedAt || a.startAt - b.startAt).map((x) => {
        const b = x.active ? buses.get(x.busId) : null, bus = b?.trip?.id === x.id ? b : null;
        return <OneTrip key={x.id} x={x} bus={bus} blind={!bus} onOpen={x.active ? (on) => onOpen(x.id, on) : undefined} mine={v.ids} star={x.audience === 'priority' ? t.star : null}>{!x.endedAt && x.active ? <Btn small kind="plain" icon="map-outline" label={t.showMap} onPress={() => goTo('map', { focus: { trip: x.id, bus: x.busId } })} /> : null}</OneTrip>;
      })}
    </>
  );
}
