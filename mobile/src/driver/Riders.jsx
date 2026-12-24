// A trip with riders: who gets on at the next stop, how many are on board, and which seats they have.
import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { Btn, Card, Head, Hint, Icon, Pill, Sheet, T, Tile, Tiles, Trouble, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { useSeats } from './seats.js';
import { byStop, counted, marked, seated } from './sums.js';

const Seat = memo(function Seat({ s, words, onPress, off }) {
  const c = useColors(), look = { free: [c.card, c.text, c.line], boarded: [c.ok, c.onOk, c.ok], reserved: [c.go, c.onGo, c.go], out: [c.soft, c.muted, c.soft] }[s.state];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${words.seat} ${s.seat}, ${words[s.state]}${s.booking?.name ? `, ${s.booking.name}` : ''}`} disabled={off} onPress={() => onPress(s)} android_ripple={{ color: c.ripple }}
      style={{ flex: 1, height: 52, borderRadius: 10, borderWidth: 1.5, backgroundColor: look[0], borderColor: look[2], alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <T size={15} w={800} c={look[1]} style={s.state === 'out' && { textDecorationLine: 'line-through' }}>{s.seat}</T>
    </Pressable>
  );
});
/** The seats as they are in the vehicle: two, the aisle, two; and a last row of five. */
function SeatPlan({ map, onPress }) {
  const t = useWords(), rows = new Map(), words = { seat: t.seat, free: t.seatFree, reserved: t.seatBooked, boarded: t.gotOn, out: t.seatOut };
  for (const s of map.seats) { const r = s.seat.slice(0, -1); rows.set(r, [...(rows.get(r) ?? []), s]); }
  const five = [...rows.values()].some((r) => r.length > 4), room = map.free > 0 || map.walkOn > 0;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Hint>{t.front}</Hint><Icon name="steering" size={26} c="muted" /></View>
      {[...rows].map(([r, list]) => {
        const cells = [0, 1, 2, 3, 4].map(() => null);
        for (const s of list) { const n = 'ABCDE'.indexOf(s.seat.at(-1)); cells[list.length > 4 || n < 2 ? n : n + 1] = s; }
        return <View key={r} style={{ flexDirection: 'row', gap: 8 }}>{cells.slice(0, five || cells[4] ? 5 : 4).map((s, i) => (s ? <Seat key={s.seat} s={s} words={words} onPress={onPress} off={s.state === 'out' || (s.state === 'free' && !room)} /> : <View key={i} style={{ flex: 1 }} />))}</View>;
      })}
      <Hint size={14}>{t.seatHint}</Hint>
    </View>
  );
}

function Person({ b, children }) {
  const c = useColors();
  return (
    <View style={{ paddingVertical: 10, gap: 8, borderTopWidth: 1, borderColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ minWidth: 44, borderRadius: 8, padding: 6, backgroundColor: c.soft }}><T size={15} w={800} center>{b.seat}</T></View><View style={{ flex: 1 }}><T size={17} w={600}>{b.name}</T>{b.memberId ? <Hint size={14}>{b.memberId}</Hint> : null}</View></View>
      <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>
    </View>
  );
}
function Fold({ title, children }) {
  const [open, setOpen] = useState(false);
  return <View><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><T w={600}>{title}</T><Icon name={open ? 'chevron-up' : 'chevron-down'} c="muted" /></Pressable>{open && children}</View>;
}

/** `waiting`: riders at each stop. `onSpace`: for a vehicle whose seats are not counted. */
export default function Riders({ bus, status, stops, waiting, onSpace }) {
  const { trip } = bus, t = useWords(), { map, error, change } = useSeats(trip.seats ? trip.id : null, trip.rev);
  const [asked, setAsked] = useState(null), [plan, setPlan] = useState(false); // asked: the booking whose seat was pressed
  const ahead = bus.waiting ? [] : bus.etas ?? [], [next, ...later] = ahead, total = ahead.reduce((sum, e) => sum + (waiting[e.stopId] ?? 0), 0);
  // A short buzz when someone new starts waiting further on.
  const before = useRef(total);
  useEffect(() => { if (total > before.current) Vibration.vibrate(300); before.current = total; }, [total]);

  const sit = (seat, taken) => change(seated(seat, taken), `seats/${seat}`, 'PUT', { taken });
  const mark = (b, state) => { setAsked(null); change(marked(b, state), `seats/${b.id}`, 'PATCH', { state }); };
  const stand = (count) => change((m) => counted(m, { walkOn: count }), 'walk-on', 'POST', { count });
  const nameless = map?.seats.filter((s) => s.booking && !s.booking.name) ?? [], empty = map?.free ? map.seats.find((s) => s.state === 'free') : null;
  const more = () => (empty ? sit(empty.seat, true) : stand(map.walkOn + 1)), less = () => (map.walkOn ? stand(map.walkOn - 1) : sit(nameless.at(-1).seat, false));
  const tap = (s) => (s.booking?.name ? setAsked(s.booking) : sit(s.seat, s.state === 'free'));
  const booked = (map?.seats ?? []).filter((s) => s.booking?.name).map((s) => s.booking), open = booked.filter((b) => b.state === 'reserved'), on = booked.filter((b) => b.state === 'boarded');
  const here = next && map?.booking ? open.filter((b) => b.stop === next.name) : [], others = open.filter((b) => !here.includes(b));
  const waits = (people) => people.map((b) => <Person key={b.id} b={b}><Btn small icon="check" label={t.gotOn} onPress={() => mark(b, 'boarded')} style={{ flex: 1.4 }} /><Btn small kind="plain" label={t.absent} onPress={() => mark(b, 'absent')} style={{ flex: 1 }} /></Person>);

  return (
    <>
      {next && <Card>
        <Hint>{next === ahead.at(-1) ? t.last : t.next}</Hint>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><T size={22} w={800} style={{ flex: 1 }}>{next.name}</T><T size={20} w={800}>{next.seconds == null ? t.far(next.meters) : next.seconds < 60 ? t.nearly : t.span(next.seconds * 1000)}</T></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="human-greeting-variant" c="muted" /><T w={600}>{waiting[next.stopId] ? `${t.n(waiting[next.stopId])} ${t.waitingHere}` : t.nobody}</T></View>
          {here.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="ticket-confirmation-outline" c="muted" /><T w={600}>{t.n(here.length)} {t.toBoard}</T></View>}
        </View>
        {waits(here)}
        {later.some((e) => waiting[e.stopId]) && <Hint>{t.later}: {later.filter((e) => waiting[e.stopId]).slice(0, 3).map((e) => `${e.name} ${t.n(waiting[e.stopId])}`).join(', ')}</Hint>}
      </Card>}

      {map && <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Btn kind="plain" icon="minus" accessibilityLabel={t.less} disabled={!map.walkOn && !nameless.length} onPress={less} style={{ width: 64, height: 64, borderRadius: 32, paddingHorizontal: 0 }} />
          <View style={{ alignItems: 'center' }}><Hint>{t.aboard}</Hint><T size={44} w={800}>{t.n(map.boarded + map.walkOn)}</T><Hint>{t.free} {t.n(map.free)}{map.walkOn > 0 ? `, ${t.standing} ${t.n(map.walkOn)}` : ''}</Hint></View>
          <Btn kind="plain" icon="plus" accessibilityLabel={t.more} onPress={more} style={{ width: 64, height: 64, borderRadius: 32, paddingHorizontal: 0 }} />
        </View>
        {plan ? <SeatPlan map={map} onPress={tap} /> : null}
        <Btn small kind="quiet" icon="seat-passenger" label={plan ? t.close : t.seatPlan} onPress={() => setPlan(!plan)} />
      </Card>}
      <Trouble text={error} />
      {!trip.seats && <><Head>{t.space}</Head><Tiles>{[['empty', 'circle-outline'], ['seats', 'circle-half-full'], ['full', 'circle']].map(([k, icon]) => <Tile key={k} icon={icon} label={t[k]} on={status === k} onPress={() => onSpace(status === k ? null : k)} />)}</Tiles></>}

      {map && (map.booking || booked.length > 0 || map.absent?.length > 0) && <Card>
        {map.booking && !open.length && <Hint>{t.noBookings}</Hint>}
        {byStop(others, stops).map((g) => <View key={g.name}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8 }}><Icon name="map-marker" c="muted" /><T size={17} w={800} style={{ flex: 1 }}>{g.name || t.noStop}</T><Pill>{t.n(g.people.length)}</Pill></View>{waits(g.people)}</View>)}
        {on.length > 0 && <Fold title={`${t.gotOn} (${t.n(on.length)})`}>{on.map((b) => <Person key={b.id} b={b}><Btn small kind="plain" label={t.undo} onPress={() => mark(b, 'reserved')} /></Person>)}</Fold>}
        {map.absent?.length > 0 && <Fold title={`${t.absent} (${t.n(map.absent.length)})`}>{map.absent.map((b) => <Person key={b.id} b={b}><Btn small kind="plain" label={t.came} onPress={() => mark(b, 'boarded')} /></Person>)}</Fold>}
      </Card>}
      {asked && <Sheet title={`${t.seat} ${asked.seat}`} lead={[asked.name, asked.memberId, asked.stop].filter(Boolean).join(', ')} onClose={() => setAsked(null)}>
        {asked.state === 'reserved' ? <><Btn icon="check" label={t.gotOn} onPress={() => mark(asked, 'boarded')} /><Btn kind="plain" label={t.absent} onPress={() => mark(asked, 'absent')} /></> : <Btn kind="plain" label={t.undo} onPress={() => mark(asked, 'reserved')} />}
      </Sheet>}
    </>
  );
}
