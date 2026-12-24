// A trip with riders: who gets on at the next stop, how many are on board, and which seats they have.
import { useEffect, useRef, useState } from 'react';
import { Pressable, Vibration, View } from 'react-native';
import { Btn, Card, Head, Hint, Icon, Pill, Sheet, T, Tile, Tiles, Trouble, useWords } from '../common/ui.jsx';
import { SeatPlan } from '../common/SeatPlan.jsx';
import { useColors } from '../common/look.js';
import { useSeats } from '../common/seats.js';
import Waiters from './Waiters.jsx';
import { byPhone, byStop, counted, marked, seated } from './sums.js';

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

/** `waiting`: riders at each stop. `spots`: the places where they stand, also between two stops. `ahead`: the stops still to come. `skip`: the button that leaves the next one out. `onSpace`: for a vehicle whose seats are not counted. */
export default function Riders({ bus, ahead, skip, status, stops, waiting, spots, onSpace }) {
  const { trip } = bus, t = useWords(), { map, error, change } = useSeats(trip.seats ? trip.id : null, trip.rev);
  const [asked, setAsked] = useState(null), [plan, setPlan] = useState(false); // asked: the booking whose seat was pressed
  const [next, ...later] = ahead, total = ahead.reduce((sum, e) => sum + (waiting[e.stopId] ?? 0), 0) + spots.filter((s) => s.stopId == null).reduce((sum, s) => sum + s.n, 0);
  const [who, setWho] = useState(null), looked = spots.find((s) => s.key === who), road = spots.filter((s) => s.stopId == null), hereAt = next && spots.find((s) => s.stopId === next.stopId);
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
          <Pressable accessibilityRole={hereAt ? 'button' : undefined} disabled={!hereAt} hitSlop={10} onPress={() => setWho(hereAt.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="human-greeting-variant" c="muted" /><T w={600} style={hereAt && { textDecorationLine: 'underline' }}>{waiting[next.stopId] ? `${t.n(waiting[next.stopId])} ${t.waitingHere}` : t.nobody}</T></Pressable>
          {here.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="ticket-confirmation-outline" c="muted" /><T w={600}>{t.n(here.length)} {t.toBoard}</T></View>}
        </View>
        {waits(here)}
        {skip}
        {later.some((e) => waiting[e.stopId]) && <Hint>{t.later}: {later.filter((e) => waiting[e.stopId]).slice(0, 3).map((e) => `${e.name} ${t.n(waiting[e.stopId])}`).join(', ')}</Hint>}
        {road.map((s) => <Pressable key={s.key} accessibilityRole="button" onPress={() => setWho(s.key)} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="road-variant" c="muted" /><T w={600} style={{ textDecorationLine: 'underline' }}>{t.roadWait}: {t.n(s.n)}</T></Pressable>)}
      </Card>}
      {looked && <Waiters at={looked} onClose={() => setWho(null)} />}

      {map && <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Btn kind="plain" icon="minus" accessibilityLabel={t.less} disabled={!map.walkOn && !nameless.length} onPress={less} style={{ width: 64, height: 64, borderRadius: 32, paddingHorizontal: 0 }} />
          <View style={{ alignItems: 'center' }}><Hint>{t.aboard}</Hint><T size={44} w={800}>{t.n(map.boarded + map.walkOn)}</T><Hint>{t.free} {t.n(map.free)}{map.walkOn > 0 ? `, ${t.standing} ${t.n(map.walkOn)}` : ''}</Hint>{byPhone(map) > 0 && <Hint>{t.byPhone.replace('#', t.n(byPhone(map)))}</Hint>}</View>
          <Btn kind="plain" icon="plus" accessibilityLabel={t.more} onPress={more} style={{ width: 64, height: 64, borderRadius: 32, paddingHorizontal: 0 }} />
        </View>
        {plan ? <><SeatPlan seats={map.seats} words={{ free: t.seatFree, reserved: t.seatBooked, boarded: t.gotOn, out: t.seatOut }} onPress={tap} off={(s) => s.state === 'out' || (s.state === 'free' && !(map.free > 0 || map.walkOn > 0))} /><Hint size={14}>{t.seatHint}</Hint></> : null}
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
