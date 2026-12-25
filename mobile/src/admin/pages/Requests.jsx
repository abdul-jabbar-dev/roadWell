// The trip requests of riders: the office says yes with a route, a vehicle and a driver, or no.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Field, Foot, Hint, Input, Pill, Sheet, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { Picker, Screen } from '../kit.jsx';
import { useGet } from '../../common/live.js';
import { troubleOf } from '../words.js';

const TONE = { waiting: 'warn', yes: 'ok', no: 'bad' };
const WORD = { waiting: 'rqWaiting', yes: 'rqYes', no: 'rqNo', cancelled: 'rqCancelled' };

export default function Requests() {
  const t = useWords(), got = useGet('/admin/requests'), [answer, setAnswer] = useState(null); // { r, yes }
  const rows = Array.isArray(got.data) ? got.data : [];
  return (
    <Screen title={t.rqOffice} refresh={got.reload}>
      {got.data && !rows.length && <Empty icon="ticket-confirmation-outline" title={t.rqNone} />}
      {rows.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><T w={700} style={{ flex: 1 }}>{r.places}</T><Pill tone={TONE[r.state]}>{t[WORD[r.state]]}</Pill></View>
          <Hint>{[`${t.date(r.startAt)} ${t.time(r.startAt)}`, r.vehicle, r.route, r.note, r.reason].filter(Boolean).join(' · ')}</Hint>
          <Hint>{`${r.rider} · ${t.rqAsked} ${t.n(r.asked)} · ${t.rqGranted} ${t.n(r.granted)}`}</Hint>
          {r.state === 'waiting' && <View style={{ flexDirection: 'row', gap: 10 }}><Btn small label={t.rqYes} onPress={() => setAnswer({ r, yes: true })} style={{ flex: 1 }} /><Btn small kind="plain" label={t.rqNo} onPress={() => setAnswer({ r, yes: false })} style={{ flex: 1 }} /></View>}
        </Card>
      ))}
      {answer && <Answer {...answer} onClose={() => setAnswer(null)} onDone={() => { setAnswer(null); got.reload(); }} />}
    </Screen>
  );
}

function Answer({ r, yes, onClose, onDone }) {
  const t = useWords(), routes = useGet(yes ? '/routes' : null), buses = useGet(yes ? '/buses' : null), users = useGet(yes ? '/admin/users' : null);
  const [route, setRoute] = useState(r.routeId), [bus, setBus] = useState(null), [driver, setDriver] = useState(null), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const of = (list, id = 'id') => (Array.isArray(list) ? list : []).map((x) => ({ value: x[id], label: x.name }));
  const save = async () => {
    setBusy(true); setError('');
    try {
      await api(`/admin/requests/${r.id}/${yes ? 'yes' : 'no'}`, { method: 'POST', body: yes ? { route_id: route, bus_id: bus, driver_id: driver } : { reason: reason.trim() } });
      onDone();
    } catch (e) { setError(troubleOf(e)); setBusy(false); }
  };
  return (
    <Sheet title={r.places} lead={`${r.rider} · ${t.date(r.startAt)} ${t.time(r.startAt)}`} busy={busy} onClose={onClose}
      foot={<Foot error={error} onBack={onClose} busy={busy} disabled={yes && !(route && bus && driver)} label={yes ? t.rqMake : t.rqRefuse} onPress={save} />}>
      {yes ? <>
        <Picker label={t.rqRoute} value={route} onChange={setRoute} options={of(routes.data)} />
        <Picker label={t.rqBus} value={bus} onChange={setBus} options={of(buses.data, 'busId')} />
        <Picker label={t.rqDriver} value={driver} onChange={setDriver} options={of((users.data ?? []).filter((u) => u.role === 'driver' && u.status !== 'pending'))} />
      </> : <Field label={t.rqReason}><Input accessibilityLabel={t.rqReason} maxLength={200} value={reason} onChangeText={setReason} /></Field>}
    </Sheet>
  );
}
