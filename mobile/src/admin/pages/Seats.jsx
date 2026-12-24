// Who sits where on a running trip, for the office (web: SeatMap.jsx). A press on a seat shows who has it; the office marks them on
// board or absent, gives a free seat to a guest, moves a booking to another seat, counts who stands, and takes a seat out of service.
import { useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Head, Hint, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { SeatPlan } from '../../common/SeatPlan.jsx';
import { useSeats } from '../../common/seats.js';
import { api } from '../../common/api.js';
import { useLive } from '../live.js';
import { Screen, Stats, TextField, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';

const findBus = (buses, id) => { for (const b of buses.values()) if (b.trip?.id === id) return b; return null; };
const same = (m) => m;

export default function Seats({ id }) {
  const t = useWords(), place = usePlace(), edit = place.can('trips'), bus = useLive((s) => findBus(s.buses, id)), waiting = useLive((s) => s.waiting);
  const { map, error, load, change } = useSeats(id, bus?.trip.rev);
  const [chosen, setChosen] = useState(null), [moving, setMoving] = useState(null), [name, setName] = useState(''), act = useAct();
  const seat = map?.seats?.find((s) => s.seat === chosen), who = seat?.booking;
  const next = bus?.etas?.[0], atNext = next ? waiting?.[next.stopId] ?? 0 : 0;
  const standing = map ? Math.max(map.walkOn ?? 0, map.phones ?? 0) : 0, aboard = map ? (map.boarded ?? 0) + standing : 0;
  const words = { free: t.seatFree, out: t.seatOut, reserved: t.trBooked, boarded: t.trBoarded, chosen: t.trChosen, taken: t.trBooked, mine: t.trBoarded };
  const mark = (b, body) => { setChosen(null); return change(same, `seats/${b.id}`, 'PATCH', body); };
  const press = async (s) => {
    if (moving) { if (s.seat !== moving.seat) await change(same, `seats/${moving.id}`, 'PATCH', { seat: s.seat }); setMoving(null); return; }
    setChosen(s.seat); setName('');
  };
  const service = (offNow) => act.run(async () => {
    const out = map.seats.filter((s) => (s.seat === chosen ? offNow : s.state === 'out' && !s.spare)).map((s) => s.seat);
    await api(`/admin/buses/${bus.busId}/seats-out`, { method: 'PUT', body: { seats: out } });
    await load(); setChosen(null);
  });
  const give = () => { const n = name.trim(); if (!n) return act.setError('required'); setChosen(null); return change(same, 'seats', 'POST', { seat: seat.seat, name: n.slice(0, 80) }); };
  const stand = (n) => change(same, 'walk-on', 'POST', { count: Math.max(0, n) });
  const title = bus ? `${t.trSeatMap}: ${bus.name}` : t.trSeatMap;
  if (!map) return <Screen title={title} refresh={load}>{error ? <><Trouble text={error} /><Btn small kind="plain" label={t.again} onPress={load} /></> : <Hint center>{t.wait}</Hint>}</Screen>;
  const can = edit && map.active;
  return (
    <Screen title={title} refresh={load}>
      {!bus && <Card><Empty icon="flag-checkered" title={t.trOverNow} /></Card>}
      <Trouble text={error} />
      <Stats items={[[`${t.trOnBoard} / ${t.n(map.offered)}`, t.n(aboard)], [t.trBookedWait, t.n(map.reserved ?? 0)], [t.trStanding, t.n(standing)], [t.seatFree, t.n(map.free ?? 0)]]} />
      {!map.booking && <Hint>{t.trNoBooking}</Hint>}
      {moving && <Card><T w={600}>{`${t.trMoveSeat}: ${moving.name || t.trGuest}`}</T><Hint>{t.trPressFree}</Hint><Btn small kind="plain" label={t.trDontMove} onPress={() => setMoving(null)} /></Card>}
      <Card><SeatPlan seats={map.seats} words={words} stateOf={(s) => (moving?.seat === s.seat ? 'chosen' : s.state)} onPress={press} off={(s) => !!moving && s.state !== 'free' && s.seat !== moving.seat} /></Card>
      {can && (
        <Card>
          <T w={600}>{t.trStandingCount}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Btn small kind="plain" icon="minus" accessibilityLabel={t.trLess} disabled={!map.walkOn} onPress={() => stand((map.walkOn ?? 0) - 1)} />
            <T size={22} w={800} center style={{ flex: 1 }}>{t.n(map.walkOn ?? 0)}</T>
            <Btn small kind="plain" icon="plus" accessibilityLabel={t.trMoreOne} onPress={() => stand((map.walkOn ?? 0) + 1)} />
          </View>
        </Card>
      )}
      {next && <Card><T w={600}>{`${t.trNext}: ${next.name}`}</T><Hint>{atNext ? `${t.n(atNext)} ${t.waitingHere}. ${atNext <= (map.free ?? 0) ? t.trAllFit : `${t.n(atNext - (map.free ?? 0))} ${t.trNoRoomFor}`}` : t.trNobodyWaits}</Hint></Card>}
      {map.absent?.length > 0 && (
        <>
          <Head>{t.trAbsent}</Head>
          <Rows>{map.absent.map((b, i) => <Row key={b.id} first={!i} title={b.name || t.trGuest} sub={`${t.seat} ${b.seat}`} chevron={false} right={can ? <Btn small kind="plain" label={t.trCameAfter} onPress={() => mark(b, { state: 'boarded' })} /> : null} />)}</Rows>
        </>
      )}
      {seat && (
        <Sheet title={`${t.seat} ${seat.seat}`} busy={act.busy} onClose={() => setChosen(null)}>
          {who ? (
            <>
              <T size={18} w={800}>{who.name || t.trGuest}</T>
              <Hint>{[who.memberId, who.stop && `${t.trGetsOn} ${who.stop}`, who.state === 'boarded' ? `${t.trBoarded} ${t.at(who.boardedAt)}` : `${t.trBooked} ${t.at(who.at)}`].filter(Boolean).join(' · ')}</Hint>
              {can && <View style={{ gap: 8 }}>
                {who.state === 'reserved' && <Btn label={t.trBoardNow} onPress={() => mark(who, { state: 'boarded' })} />}
                <Btn kind="plain" label={t.trMoveSeat} onPress={() => { setMoving(who); setChosen(null); }} />
                {who.name ? <Btn kind="stop" label={t.trMarkAbsent} onPress={() => mark(who, { state: 'absent' })} />
                  : <Btn kind="plain" label={t.trGotOff} onPress={() => { setChosen(null); change(same, `seats/${seat.seat}`, 'PUT', { taken: false }); }} />}
              </View>}
            </>
          ) : null}
          {seat.state === 'free' && can && (
            <>
              <TextField label={t.trGuestName} value={name} maxLength={80} onChangeText={setName} />
              <Btn label={t.trGiveSeat} onPress={give} />
              <Btn kind="plain" label={t.trSitsNow} onPress={() => { setChosen(null); change(same, `seats/${seat.seat}`, 'PUT', { taken: true }); }} />
            </>
          )}
          {seat.state === 'free' && !can ? <Hint>{t.seatFree}</Hint> : null}
          {seat.state === 'out' && <Hint>{seat.spare ? t.trNotOffered : t.trOutAlways}</Hint>}
          {place.can('buses') && bus && ['free', 'out'].includes(seat.state) && !seat.spare && <Btn kind="plain" busy={act.busy} label={seat.state === 'free' ? t.trTakeOut : t.trWorksAgain} onPress={() => service(seat.state === 'free')} />}
          <Trouble text={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}
