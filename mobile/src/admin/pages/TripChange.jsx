// Another vehicle or driver goes on with a running trip, after a breakdown for example: riders keep their seat, parcels stay on it,
// and passed stops still count. The server judges every vehicle and driver by the rules of a trip (web: TripChange.jsx, ChangeTrip).
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Hint, Pill, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { troubleOf } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { FormSheet, Picker, TextField, Toggle } from '../kit.jsx';
import { usePlace } from '../place.js';
import { judged } from './trips.sums.js';

/** The reasons for and against, in the words of the server. `fine`: said when there is none. */
export function Checks({ checks, fine }) {
  const t = useWords();
  if (!checks?.length) return fine ? <T c="okFg" w={600}>{fine}</T> : null;
  return <View style={{ gap: 6 }}>{checks.map((c) => <View key={c.text} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}><Pill tone={c.level === 'stop' ? 'bad' : 'warn'}>{c.level === 'stop' ? t.trNotPossible : t.trWarning}</Pill><T style={{ flex: 1 }}>{c.text}</T></View>)}</View>;
}
/** A line to choose from, with the reason of the server when it warns or forbids. */
export const optionOf = (t, x, value, label) => ({ value, label: x.stop ? `${label} (${t.trNotPossible})` : x.warn ? `${label} (${t.trWarning})` : label, sub: x.why.length ? x.why.join('. ') : undefined });

export default function TripChange({ bus: b, onClose, onDone }) {
  const t = useWords(), place = usePlace(), buses = useLive((s) => s.buses), users = useGet('/admin/users');
  const [f, setF] = useState({ bus: null, driver: null, reason: '', notice: true }), [fit, setFit] = useState(null), [failed, setFailed] = useState('');
  const until = b.trip.arrival ?? b.trip.expectedEnd;
  useEffect(() => {
    let old = false;
    api('/admin/trips/check', { method: 'POST', body: { route_id: b.routeId ?? null, direction: b.trip.direction, running: true, ...(until && { expected_end: Math.round(until) }), type: b.trip.type } })
      .then((x) => !old && setFit(x), (e) => !old && setFailed(troubleOf(e)));
    return () => { old = true; };
  }, [b.trip.id]); // eslint-disable-line
  const others = useMemo(() => [...buses.values()].filter((x) => x.busId !== b.busId && !x.guest && place.inPlace(x.branchId) && fit?.buses?.some((y) => y.id === x.busId)), [buses, fit, b.busId]); // eslint-disable-line
  const drivers = (Array.isArray(users.data) ? users.data : []).filter((u) => u.role === 'driver' && u.id !== b.driverId && fit?.drivers?.some((y) => y.id === u.id));
  const busX = judged(fit, 'buses', f.bus), driverX = judged(fit, 'drivers', f.driver);
  const chosen = [f.bus && busX, f.driver && driverX].filter(Boolean).flatMap((x) => x.why.map((text) => ({ level: x.stop ? 'stop' : 'warn', text })));
  const fault = () => (!f.bus && !f.driver ? 'trChooseOther' : (f.bus && busX.stop) || (f.driver && driverX.stop) ? 'trNotPossibleMore' : '');
  const save = () => api(`/admin/trips/${b.trip.id}`, { method: 'PATCH', body: { ...(f.bus && { bus_id: f.bus }), ...(f.driver && { driver_id: f.driver }), reason: f.reason.trim(), notice: !!f.bus && f.notice } });
  const tells = f.bus && b.routeId != null && !['parcel', 'charter'].includes(b.trip.type);
  return (
    <FormSheet title={`${t.trChangeOf} ${b.name}`} lead={t.trChangeLead} label={t.trChange} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      {!fit && !failed ? <Hint>{t.wait}</Hint> : null}
      {failed ? <Hint>{t.say(failed)}</Hint> : null}
      <Picker label={t.trVehicle} value={f.bus} none={`${t.trKeep} ${b.name}`} disabled={!fit} onChange={(v) => setF({ ...f, bus: v })} options={others.map((x) => optionOf(t, judged(fit, 'buses', x.busId), x.busId, `${x.name}, ${x.plate}`))} />
      <Picker label={t.trDriver} value={f.driver} none={`${t.trKeep} ${b.trip.driverName ?? ''}`.trim()} disabled={!fit} onChange={(v) => setF({ ...f, driver: v })} options={drivers.map((u) => optionOf(t, judged(fit, 'drivers', u.id), u.id, u.name))} />
      <Checks checks={chosen} />
      <TextField label={`${t.trWhy} (${t.optional})`} value={f.reason} maxLength={200} placeholder={t.trWhyLike} onChangeText={(reason) => setF({ ...f, reason })} />
      {tells && <Toggle label={t.trTellRiders} value={f.notice} onChange={(notice) => setF({ ...f, notice })} />}
    </FormSheet>
  );
}
