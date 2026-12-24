// Riders and parcels of a trip go on with another running trip: chosen one by one, all at first (web: TripChange.jsx, MoveTrip).
// What does not fit stays, and the answer says why.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Foot, Head, Hint, Row, Rows, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { Loading, Picker, Screen, Toggle, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { movable } from './trips.sums.js';

const seatKey = (x) => `s${x.booking}`, boxKey = (x) => `p${x.id}`;
export default function TripMove({ id, name }) {
  const t = useWords(), nav = useNav(), place = usePlace(), act = useAct(), buses = useLive((s) => s.buses);
  const got = useGet(`/admin/links/trip/${id}`), { riders, parcels } = movable(got.data);
  const [to, setTo] = useState(null), [off, setOff] = useState([]), [done, setDone] = useState(null);
  const others = useMemo(() => [...buses.values()].filter((b) => b.trip && b.trip.id !== id && (b.trip.seats || b.trip.load) && place.inPlace(b.branchId)), [buses, id]); // eslint-disable-line
  const people = riders.filter((x) => !off.includes(seatKey(x))), boxes = parcels.filter((x) => !off.includes(boxKey(x)));
  const flip = (key, on) => setOff(on ? off.filter((k) => k !== key) : [...off, key]);
  const go = () => {
    if (!to) return act.setError('trChooseTrip');
    if (!people.length && !boxes.length) return act.setError('trChooseSome');
    return act.run(async () => setDone(await api(`/admin/trips/${id}/move`, { method: 'POST', body: { to, seats: people.map((x) => x.booking), parcels: boxes.map((x) => x.id) } })));
  };
  const chosen = others.find((b) => b.trip.id === to);
  const title = name ? `${t.trMove}: ${name}` : t.trMove;
  if (done) {
    return (
      <Screen title={t.trMoved}>
        <Card><T size={17} w={600}>{[done.seats > 0 && `${t.n(done.seats)} ${t.trRidersWord}`, done.parcels > 0 && `${t.n(done.parcels)} ${t.trParcelsWord}`].filter(Boolean).join(', ') || t.trNothingMoved}{chosen ? ` → ${chosen.name}` : ''}</T></Card>
        {done.left?.length > 0 && <><Head>{t.trNotMoved}</Head><Rows>{done.left.map((x, i) => <Row key={x} first={!i} title={x} chevron={false} />)}</Rows></>}
        <Btn label={t.done} onPress={nav.back} />
      </Screen>
    );
  }
  return (
    <Screen title={title} refresh={got.reload}>
      <Loading got={got}>
        {!(riders.length + parcels.length) ? <Card><Empty icon="information-outline" title={t.trNothingOn} /></Card>
          : !others.length ? <Card><Empty icon="steering" title={t.trNoOther} /></Card>
            : (
              <>
                <Picker label={t.trToWhich} value={to} onChange={setTo} options={others.map((b) => ({ value: b.trip.id, label: b.name, sub: [b.trip.driverName, b.trip.seats && `${t.n(b.trip.seats.free)} ${t.trSeatsFree}`, b.trip.load && `${t.amount(Math.max(0, Math.round((b.trip.load.limit - b.trip.load.kg) * 10) / 10), 'kg')} ${t.trFreeWord}`].filter(Boolean).join(' · ') }))} />
                <Head>{t.trWhoGoes}</Head>
                <Hint>{t.trWhoGoesMore}</Hint>
                <View style={{ gap: 8 }}>
                  {riders.map((x, i) => <Toggle key={seatKey(x)} first={!i} label={x.name} sub={x.more} value={!off.includes(seatKey(x))} onChange={(on) => flip(seatKey(x), on)} />)}
                  {parcels.map((x, i) => <Toggle key={boxKey(x)} first={!riders.length && !i} label={x.name} sub={x.more} value={!off.includes(boxKey(x))} onChange={(on) => flip(boxKey(x), on)} />)}
                </View>
                <Foot error={act.error} busy={act.busy} label={`${t.trMoveNow} (${t.n(people.length + boxes.length)})`} onPress={go} />
              </>
            )}
      </Loading>
    </Screen>
  );
}
