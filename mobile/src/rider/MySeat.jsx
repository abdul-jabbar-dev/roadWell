// A seat of one's own on a trip where seats are booked: take one, any one, or give it back.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Foot, Head, Hint, Icon, Row, Rows, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { SeatPlan } from '../common/SeatPlan.jsx';
import { useSeats } from '../common/seats.js';
import { api } from '../common/api.js';
import { troubleOf } from './words.js';

const REFUSED = { 403: 'notForYou' };
/** `only`: just the seat they have, for a trip that is not chosen yet. */
export default function MySeat({ trip, stops, stopId, aboard, only }) {
  const t = useWords(), { map, error, load } = useSeats(trip.id, trip.rev), [open, setOpen] = useState(null);
  if (!map?.booking) return error && !only ? <Trouble text={error} /> : null;
  const { mine } = map;
  if ((aboard || only) && !mine) return null; // on the bus already: nothing to book
  return (
    <>
      {mine ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="seat-passenger" c="okFg" /><T w={600} style={{ flex: 1 }}>{t.mySeat}: <T w={800}>{mine.seat}</T>{mine.state === 'boarded' ? `, ${t.boarded}` : ''}{mine.state !== 'boarded' && mine.stop ? <T c="muted">, {mine.stop}</T> : null}</T>{mine.state === 'reserved' && <Btn small kind="quiet" label={t.giveBack} onPress={() => setOpen('back')} />}</View>
        : <Btn small kind="brand" icon="seat-passenger" label={map.free > 0 ? t.book : t.noSeat} disabled={!(map.free > 0)} onPress={() => { load(); setOpen('book'); }} />}
      {open === 'book' && <Book trip={trip} map={map} stops={stops} stopId={stopId} load={load} onClose={() => setOpen(null)} />}
      {open === 'back' && <Back trip={trip} seat={mine?.seat} load={load} onClose={() => setOpen(null)} />}
    </>
  );
}
function Book({ trip, map, stops, stopId, load, onClose }) {
  const t = useWords(), [seat, setSeat] = useState(null), [stop, setStop] = useState(stops.slice(0, -1).some((s) => s.id === stopId) ? stopId : null), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const chosen = map.seats.some((s) => s.seat === seat && s.state === 'free') ? seat : null; // somebody else may have taken it meanwhile
  const go = async () => {
    setBusy(true); setError('');
    try { await api(`/trips/${trip.id}/seat`, { method: 'POST', body: { ...(chosen && { seat: chosen }), ...(stop && { stop_id: stop }) } }); await load(); onClose(); return; } catch (e) { setError(REFUSED[e.status] ?? troubleOf(e)); await load(); }
    setBusy(false);
  };
  if (asking) return <Sheet title={t.getOn} lead={t.getOnWhy} onClose={() => setAsking(false)}><Rows>{[{ id: null, name: t.noStop }, ...stops.slice(0, -1)].map((s, i) => <Row key={`${s.id}`} first={!i} title={s.name} chevron={false} right={s.id === stop ? <Icon name="check" c="accent" /> : null} onPress={() => { setStop(s.id); setAsking(false); }} />)}</Rows></Sheet>;
  return (
    <Sheet title={t.book} lead={t.bookHint} busy={busy} onClose={onClose} foot={<Foot error={error} busy={busy} onBack={onClose} label={chosen ? `${t.bookThis}: ${chosen}` : t.bookAny} onPress={go} />}>
      <SeatPlan seats={map.seats} words={{ free: t.seatFree, chosen: t.seatMine, taken: t.seatTaken, out: t.seatOut }} stateOf={(s) => (s.seat === chosen ? 'chosen' : ['boarded', 'reserved'].includes(s.state) ? 'taken' : s.state)} off={(s) => s.state !== 'free'} onPress={(s) => setSeat(seat === s.seat ? null : s.seat)} />
      <Hint size={14}>{t.seatFree}: {t.n(map.free)} / {t.n(map.offered)}</Hint>
      <Head>{t.getOn}</Head><Rows><Row first icon="map-marker" title={stops.find((s) => s.id === stop)?.name ?? t.noStop} onPress={() => setAsking(true)} /></Rows>
    </Sheet>
  );
}
function Back({ trip, seat, load, onClose }) {
  const t = useWords(), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => { setBusy(true); setError(''); try { await api(`/trips/${trip.id}/seat`, { method: 'DELETE' }); await load(); onClose(); } catch (e) { setError(troubleOf(e)); await load(); setBusy(false); } };
  return <Sheet title={`${t.giveBack}: ${seat ?? ''}`} lead={t.giveSure} busy={busy} onClose={onClose} foot={<Foot error={error} back={t.keepSeat} onBack={onClose} busy={busy} label={t.giveBack} kind="stop" onPress={go} />} />;
}
