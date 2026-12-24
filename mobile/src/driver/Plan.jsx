// The schedule: my coming week, what everybody drives today, the notices of the office, and the routes.
import { useState } from 'react';
import { Linking, Pressable, RefreshControl, View } from 'react-native';
import { Card, Choice, Empty, Head, Hint, Icon, Page, Pill, Row, Rows, T, Trouble, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { useGet, useLines, useLive, usual } from './live.js';
import { troubleOf } from './words.js';

/** Pulling the list down asks again. */
export function usePull(...reloads) { const c = useColors(), [on, setOn] = useState(false); return <RefreshControl refreshing={on} colors={[c.accent]} progressBackgroundColor={c.card} onRefresh={() => { setOn(true); reloads.forEach((r) => r()); setTimeout(() => setOn(false), 900); }} />; }

export default function Plan() {
  const t = useWords(), [view, setView] = useState('mine'), mine = useGet('/driver/next?days=7'), board = useGet('/board'), pull = usePull(mine.reload, board.reload);
  const notices = board.data?.notices ?? [];
  return (
    <Page title={t.tabPlan} refresh={pull}>
      <Choice options={[['mine', t.mineTrips], ['all', t.allTrips], ['routes', t.routes]]} value={view} onChange={setView} />
      {view !== 'routes' && notices.slice(0, 3).map((n) => <Notice key={n.id} n={n} />)}
      {view === 'mine' && <Mine {...mine} />}
      {view === 'all' && <All {...board} />}
      {view === 'routes' && <Routes />}
    </Page>
  );
}
const Notice = ({ n }) => { const c = useColors(); return <Card style={{ backgroundColor: c.note, borderColor: c.noteLine, flexDirection: 'row' }}><Icon name="bullhorn" /><View style={{ flex: 1 }}><T>{n.text}</T>{n.route_name ? <Hint size={14}>{n.route_name}</Hint> : null}</View></Card>; };

function Mine({ data, error }) {
  const t = useWords();
  if (!data) return error ? <Trouble text={troubleOf(error)} /> : <Hint center>{t.wait}</Hint>;
  if (!data.length) return <Card><Empty title={t.noNext} /></Card>;
  const days = Object.entries(data.reduce((o, r) => { (o[new Date(r.from).toDateString()] ??= []).push(r); return o; }, {}));
  return days.map(([day, list]) => <View key={day} style={{ gap: 8 }}><Head right={<Pill>{t.n(list.length)}</Pill>}>{t.dayOf(list[0].from)}</Head><Rows>{list.map((r, i) => <Row key={r.from} first={!i} title={r.name ?? t.noFixed} sub={[r.busName, r.direction === 'incoming' ? t.toBase : r.direction === 'outgoing' ? t.fromBase : null].filter(Boolean).join(', ')} right={<View style={{ alignItems: 'flex-end' }}><T size={17} w={800}>{t.at(r.from)}</T>{r.to ? <Hint size={14}>{t.at(r.to)}</Hint> : null}</View>} />)}</Rows></View>);
}

function All({ data, error }) {
  const t = useWords(), buses = useLive((s) => s.buses);
  if (!data) return error ? <Trouble text={troubleOf(error)} /> : <Hint center>{t.wait}</Hint>;
  if (!data.trips.length) return <Card><Empty title={t.noBoard} /></Card>;
  return [...data.trips].sort((a, b) => !!a.endedAt - !!b.endedAt || a.startAt - b.startAt).map((x) => <OneTrip key={x.id} x={x} bus={x.active ? buses.get(x.busId) : null} />);
}
function OneTrip({ x, bus }) {
  const t = useWords(), c = useColors(), [open, setOpen] = useState(false);
  const [state, tone] = x.endedAt ? [['idle', 'silent'].includes(x.endReason) ? (x.endReason === 'idle' ? t.stNever : t.stEarly) : t.stOver, 'done'] : x.active ? (!bus || bus.waiting ? [t.stWait, 'warn'] : usual(bus) ? [t.stLive, 'ok'] : [t.stQuiet, 'warn']) : [x.startAt > Date.now() ? t.stLater : t.stWait, 'plan'];
  return (
    <Card style={x.endedAt && { opacity: 0.75 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><T size={18} w={800}>{t.at(x.startAt)}{x.expectedEnd ? <T size={15} c="muted">  {t.at(x.expectedEnd)}</T> : null}</T><Pill tone={tone}>{state}</Pill></View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: x.color }} /><T size={17} w={600} style={{ flex: 1 }}>{x.routeName ?? t.noFixed}</T><Icon name={open ? 'chevron-up' : 'chevron-down'} c="muted" /></View>
        <Hint>{[x.busName, x.mine ? t.isMine : x.driverName].filter(Boolean).join(', ')}</Hint>
      </Pressable>
      {open && <>{x.note ? <T>{x.note}</T> : null}<Stops list={x.stops} />{!x.mine && x.driverPhone ? <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${x.driverPhone.replace(/[^\d+]/g, '')}`).catch(() => {})} style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="phone" c="accent" /><T w={600} c="accent">{t.call}: {x.driverName}</T></Pressable> : null}</>}
    </Card>
  );
}
function Stops({ list }) { const t = useWords(), c = useColors(); return <View>{list.map((s, i) => <View key={`${s.id}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 }}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><T size={12} w={800}>{t.n(i + 1)}</T></View><T style={{ flex: 1 }}>{s.name}</T>{s.at ? <Hint>{t.at(s.at)}</Hint> : null}</View>)}</View>; }
function Routes() {
  const t = useWords(), { routes } = useLines(), [open, setOpen] = useState(null);
  if (!routes) return <Hint center>{t.wait}</Hint>;
  if (!routes.length) return <Card><Empty icon="routes" title={t.noRoutes} /></Card>;
  return routes.map((r) => <Card key={r.id}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open === r.id }} onPress={() => setOpen(open === r.id ? null : r.id)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: r.color }} /><View style={{ flex: 1 }}><T size={17} w={600}>{r.name}</T><Hint size={14}>{t.n(r.stops.length)} {t.few(r.stops.length, t.stopsWord)}</Hint></View><Icon name={open === r.id ? 'chevron-up' : 'chevron-down'} c="muted" /></Pressable>{open === r.id && <Stops list={r.stops.map((s) => ({ id: s.id, name: s.name }))} />}</Card>);
}
