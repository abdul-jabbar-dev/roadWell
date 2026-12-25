// A rider asks the office for a trip of their own, and sees what became of each.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Field, Head, Hint, Input, Page, Pill, T, Trouble, useWords } from '../common/ui.jsx';
import { api } from '../common/api.js';
import { useGet } from '../common/live.js';
import { usePull } from '../common/person.jsx';
import { plainDigits, troubleOf } from './words.js';

const TONE = { waiting: 'warn', yes: 'ok', no: 'bad' };
const WORD = { waiting: 'rqWaiting', yes: 'rqYes', no: 'rqNo', cancelled: 'rqCancelled' };
/** The moment that is `days` from today at "HH:MM", or null. */
export function momentOf(days, time, now = new Date()) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(plainDigits(time).trim());
  if (!m || m[1] > 23 || m[2] > 59) return null;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, Number(m[1]), Number(m[2])).getTime();
}

export default function Requests({ onBack }) {
  const t = useWords(), got = useGet('/requests'), pull = usePull();
  const [places, setPlaces] = useState(''), [days, setDays] = useState(0), [time, setTime] = useState(''), [vehicle, setVehicle] = useState(''), [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const day = new Date(); day.setDate(day.getDate() + days);
  const run = async (work) => { setBusy(true); setError(''); try { await work(); got.reload(); } catch (e) { setError(troubleOf(e)); } setBusy(false); };
  const send = () => {
    const at = momentOf(days, time);
    if (places.trim().length < 2) return setError('rqNeedPlaces');
    if (!at || at < Date.now()) return setError('rqNeedTime');
    return run(async () => { await api('/requests', { method: 'POST', body: { places: places.trim(), start_at: at, vehicle: vehicle.trim(), note: note.trim() } }); setPlaces(''); setTime(''); setVehicle(''); setNote(''); });
  };
  return (
    <Page title={t.rqTitle} onBack={onBack} refresh={pull}>
      <Card>
        <Field label={t.rqPlaces}><Input accessibilityLabel={t.rqPlaces} maxLength={300} value={places} onChangeText={setPlaces} /></Field>
        <Field label={t.rqDay}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Btn small kind="plain" icon="chevron-left" accessibilityLabel={t.rqEarlier} disabled={days === 0} onPress={() => setDays(days - 1)} />
            <T w={600} style={{ flex: 1, textAlign: 'center' }}>{t.date(day.getTime())}</T>
            <Btn small kind="plain" icon="chevron-right" accessibilityLabel={t.rqLater} disabled={days >= 59} onPress={() => setDays(days + 1)} />
          </View>
        </Field>
        <Field label={t.rqTime}><Input accessibilityLabel={t.rqTime} keyboardType="numbers-and-punctuation" placeholder="08:30" maxLength={5} value={time} onChangeText={setTime} /></Field>
        <Field label={t.rqVehicle}><Input accessibilityLabel={t.rqVehicle} maxLength={60} placeholder={got.data?.vehicles?.join(', ')} value={vehicle} onChangeText={setVehicle} /></Field>
        <Field label={t.rqNote}><Input accessibilityLabel={t.rqNote} maxLength={300} value={note} onChangeText={setNote} /></Field>
        <Trouble text={error && (t[error] ?? error)} />
        <Btn icon="ticket-confirmation-outline" label={t.rqSend} busy={busy} onPress={send} />
      </Card>
      <Head>{t.rqMine}</Head>
      {got.data?.requests?.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><T w={700} style={{ flex: 1 }}>{r.places}</T><Pill tone={TONE[r.state]}>{t[WORD[r.state]]}</Pill></View>
          <Hint>{[`${t.date(r.startAt)} ${t.time(r.startAt)}`, r.vehicle, r.route, r.reason].filter(Boolean).join(' · ')}</Hint>
          {r.state === 'waiting' && <Btn small kind="quiet" label={t.rqTakeBack} disabled={busy} onPress={() => run(() => api(`/requests/${r.id}`, { method: 'DELETE' }))} />}
        </Card>
      ))}
    </Page>
  );
}
