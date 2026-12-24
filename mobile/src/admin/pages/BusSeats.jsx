// Seats of a vehicle that are out of use (broken), on every trip of it. They are seen on the seat map of its running trip,
// as on the web (web/src/SeatMap.jsx): a free seat is taken out, an out one works again.
import { useState } from 'react';
import { Card, Empty, Hint, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { SeatPlan } from '../../common/SeatPlan.jsx';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Confirm, Loading, Screen } from '../kit.jsx';
import { seatsOutAfter } from './fleet.sums.js';
import '../words/fleet.js';

export default function BusSeats({ busId, tripId, name }) {
  const t = useWords(), place = usePlace(), got = useGet(`/trips/${tripId}/seats`), [chosen, setChosen] = useState(null);
  const map = got.data, edit = place.can('buses');
  const words = { free: t.seatFree, boarded: t.flBoarded, reserved: t.flReserved, out: t.seatOut, taken: t.flTaken, chosen: t.seat, mine: t.flBoarded };
  const press = (s) => (s.state === 'free' || (s.state === 'out' && !s.spare) ? setChosen(s) : setChosen({ ...s, only: true }));
  return (
    <Screen title={`${t.flSeatsOut}: ${name ?? ''}`} refresh={got.reload}>
      <Hint>{t.flSeatsOutSub}</Hint>
      <Loading got={got}>
        {map?.seats?.length ? <Card><SeatPlan seats={map.seats} words={words} onPress={press} off={() => !edit} /></Card> : <Card><Empty icon="seat-passenger" title={t.flNoSeatMap} /></Card>}
      </Loading>
      {chosen?.only && <Confirm kind="go" title={`${t.seat} ${chosen.seat}`} text={chosen.spare ? t.flSpareSeat : t.flSeatInUse} label={t.gotIt} work={async () => {}} onClose={() => setChosen(null)} />}
      {chosen && !chosen.only && (
        <Confirm kind={chosen.state === 'free' ? 'stop' : 'go'} title={`${t.seat} ${chosen.seat}`} text={chosen.state === 'free' ? t.flTakeOutMore : t.flWorksAgainMore} label={chosen.state === 'free' ? t.flTakeOut : t.flWorksAgain}
          work={() => api(`/admin/buses/${busId}/seats-out`, { method: 'PUT', body: { seats: seatsOutAfter(map.seats, chosen.seat, chosen.state === 'free') } })} onClose={() => setChosen(null)} onDone={got.reload} />
      )}
    </Screen>
  );
}
