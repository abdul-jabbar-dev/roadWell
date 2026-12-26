// What both apps show of a day: a notice of the office, a trip, its stops, and the routes.
import { memo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Card, Empty, Hint, Icon, Input, Pill, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { usual } from './live.js';
import { timeAt } from './line.js';

export const Notice = ({ n }) => { const c = useColors(), t = useWords(); return <Card style={{ backgroundColor: c.note, borderColor: c.noteLine, flexDirection: 'row' }}><Icon name="bullhorn" /><View style={{ flex: 1 }}><T>{n.text}</T><Hint size={14}>{[n.route_name, n.created_at && t.dayOf(n.created_at)].filter(Boolean).join(', ')}</Hint></View></Card>; };
export const dial = (phone) => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});
export const Call = ({ name, phone }) => { const t = useWords(); return phone ? <Pressable accessibilityRole="button" onPress={() => dial(phone)} style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="phone" c="accent" /><T w={600} c="accent" style={{ flexShrink: 1 }}>{t.call}: {name ?? phone}</T></Pressable> : null; };
export const Dot = ({ color, size = 10 }) => <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? '#7a7f8f' }} />;

/** In the order in which it drives. `bus`: when it is on its way, for the times it will really be there and the stops it has been to. `mine`: ids of my stop. */
export function Stops({ list, bus, mine }) {
  const t = useWords(), c = useColors(), live = bus?.online && !bus.waiting ? new Map(bus.etas?.map((e) => [e.stopId, timeAt(bus, e)])) : null;
  return <View>{list.map((s, i) => { const gone = !bus?.waiting && bus?.passed?.includes(s.id), at = live?.get(s.id) ?? s.at, own = mine?.has(s.id); return <View key={`${s.id}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 }}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: own ? c.go : c.soft, alignItems: 'center', justifyContent: 'center' }}>{gone ? <Icon name="check" size={14} c={own ? 'onGo' : 'muted'} /> : <T size={12} w={800} c={own ? 'onGo' : 'text'}>{t.n(i + 1)}</T>}</View><T w={own ? 800 : 400} c={gone ? 'muted' : 'text'} style={{ flex: 1 }}>{s.name}</T>{at ? <Hint>{t.at(at)}</Hint> : null}</View>; })}</View>;
}

/** [word, tone] of a trip on the board. `bus`: its vehicle, when it runs now. */
export function stateOf(t, x, bus, now = Date.now(), blind = false) {
  if (x.endedAt) return [x.endReason === 'idle' ? t.stNever : ['silent', 'parked', 'expired'].includes(x.endReason) ? t.stEarly : t.stOver, 'done'];
  if (!x.active) return [x.startAt > now ? t.stLater : t.stWait, 'plan'];
  if (!bus && blind) return [t.stNow, 'ok'];
  if (!bus || bus.waiting) return [t.stWait, 'warn'];
  if (bus.status === 'broken') return [t.broken, 'warn'];
  return usual(bus) ? [t.stLive, 'ok'] : [t.stQuiet, 'warn'];
}
/** `star`: a word for a trip that is not for everybody. `children`: more, when it is open. `blind`: nothing live is known of it, for nobody looks at it; `onOpen(on)`: now somebody does. */
export const OneTrip = memo(function OneTrip({ x, bus, star, mine, blind, onOpen, children }) {
  const t = useWords(), [open, setOpen] = useState(false), [state, tone] = stateOf(t, x, bus, Date.now(), blind);
  return (
    <Card style={x.endedAt && { opacity: 0.75 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { setOpen(!open); onOpen?.(!open); }} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><T size={18} w={800}>{t.at(x.startAt)}{x.expectedEnd ? <T size={15} c="muted">  {t.at(x.expectedEnd)}</T> : null}</T><Pill tone={tone}>{state}</Pill></View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Dot color={x.color} /><T size={17} w={600} style={{ flex: 1 }}>{x.routeName ?? t.noFixed}</T><Icon name={open ? 'chevron-up' : 'chevron-down'} c="muted" /></View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Hint style={{ flex: 1 }}>{[x.busName, x.mine ? t.isMine : x.driverName].filter(Boolean).join(', ')}</Hint>{star ? <Pill>{star}</Pill> : null}</View>
      </Pressable>
      {open && <>{x.custom ? <T w={600}>{t.special}</T> : null}{x.note ? <T>{x.note}</T> : null}<Stops list={x.stops} bus={bus} mine={mine} />{!x.mine && <Call name={x.driverName} phone={x.driverPhone} />}{children}</>}
    </Card>
  );
});

const same = (text) => text.normalize('NFC').toLowerCase();
/** All routes, found by their name or a stop. */
export function Routes({ routes }) {
  const t = useWords(), [open, setOpen] = useState(null), [text, setText] = useState('');
  if (!routes) return <Hint center>{t.wait}</Hint>;
  if (!routes.length) return <Card><Empty icon="routes" title={t.noRoutes} /></Card>;
  const q = same(text.trim()), found = q ? routes.filter((r) => [r.name, ...r.stops.map((s) => s.name)].some((x) => same(x).includes(q))) : routes;
  return (
    <>
      {routes.length > 3 && <Input accessibilityLabel={t.findRoute} placeholder={t.findRoute} autoCorrect={false} returnKeyType="search" value={text} onChangeText={setText} />}
      {!found.length && <Hint center>{t.notFound}</Hint>}
      {found.map((r) => { const on = open === r.id, e = r.estimate; return (
        <Card key={r.id}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => setOpen(on ? null : r.id)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Dot color={r.color} size={12} /><View style={{ flex: 1 }}><T size={17} w={600}>{r.name}</T><Hint size={14}>{[`${t.n(r.stops.length)} ${t.few(r.stops.length, t.stopsWord)}`, e?.meters && t.far(e.meters), e?.seconds && `${t.about} ${t.span(e.seconds * 1000)}`].filter(Boolean).join(', ')}</Hint></View><Icon name={on ? 'chevron-up' : 'chevron-down'} c="muted" /></Pressable>
          {on && <Stops list={r.stops.map((s) => ({ id: s.id, name: s.name }))} />}
        </Card>); })}
    </>
  );
}
