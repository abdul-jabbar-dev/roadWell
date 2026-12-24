// The small bill of one trip: what the driver wrote on the way, what the office added, and the sum (web: TripBill.jsx and the
// Spend form of Fleet.jsx). Only for those who may look after vehicles, when the organization counts costs.
import { useState } from 'react';
import { Share, View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Choice, Head, Hint, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { ServerPicture } from '../../common/photo.jsx';
import { useGet } from '../live.js';
import { Confirm, FormSheet, Loading, NumberField, TextField, faultOf } from '../kit.jsx';
import { numberOf } from '../sums.js';
import { billText } from './trips.sums.js';

export const COST = { fuel: 'trCostFuel', rent: 'trCostRent', allowance: 'trCostAllowance', toll: 'trCostToll', case: 'trCostCase', maintenance: 'trCostRepair', other: 'trCostOther' };
const KINDS = ['fuel', 'toll', 'case', 'maintenance', 'allowance', 'other'];

export default function TripBill({ id }) {
  const t = useWords(), got = useGet(`/admin/trips/${id}/bill`, { every: 60_000, lasting: false }), b = got.data;
  const [adding, setAdding] = useState(false), [ask, setAsk] = useState(null), [pic, setPic] = useState(null);
  const word = (k) => t[COST[k]] ?? k;
  const send = () => Share.share({ message: billText(b, { word, money: t.taka, litres: t.trLitres, total: t.total, trip: t.trTrip, noRoute: t.noFixed, when: `${t.date(b.startAt)}, ${t.at(b.startAt)}` }) }).catch(() => {});
  const remove = () => { const [kind, no] = ask.key.split('-'); return api(`/admin/${kind === 'fuel' ? 'fuel' : 'costs'}/${no}`, { method: 'DELETE' }); };
  return (
    <View style={{ gap: 8 }}>
      <Head right={b?.lines?.length ? <Btn small kind="quiet" icon="share-variant" label={t.trShare} onPress={send} /> : null}>{t.trBill}</Head>
      <Loading got={got}>
        {b && !b.lines?.length ? <Hint>{t.trBillEmpty}</Hint> : null}
        {b?.lines?.length > 0 && (
          <Rows>
            {b.lines.map((x, i) => <Row key={x.key} first={!i} icon={x.file ? 'image-outline' : 'cash'} title={`${word(x.kind)}: ${t.taka(x.amount)}`} sub={[x.litres && `${t.n(x.litres)} ${t.trLitres}`, x.note, x.by].filter(Boolean).join(', ') || undefined} chevron={false}
              right={<Btn small kind="quiet" icon="delete-outline" accessibilityLabel={`${t.remove}: ${word(x.kind)}, ${t.taka(x.amount)}`} onPress={() => setAsk(x)} />} onPress={x.file ? () => setPic(x) : undefined} />)}
            <Row title={t.total} right={t.taka(b.total ?? 0)} chevron={false} />
          </Rows>
        )}
        {b && <Btn small kind="plain" icon="plus" label={t.trAddCost} onPress={() => setAdding(true)} />}
      </Loading>
      {adding && b && <AddCost trip={b} onClose={() => setAdding(false)} onDone={got.reload} />}
      {ask && <Confirm title={`${t.remove}: ${word(ask.kind)}, ${t.taka(ask.amount)}?`} text={t.trCostGone} label={t.remove} work={remove} onClose={() => setAsk(null)} onDone={got.reload} />}
      {pic && <Sheet title={`${word(pic.kind)}, ${t.taka(pic.amount)}`} onClose={() => setPic(null)}><ServerPicture path={`/files/${pic.file}`} resizeMode="contain" style={{ width: '100%', height: 420 }} fallback={<Hint>{t.wait}</Hint>} /></Sheet>}
    </View>
  );
}

/** One amount for this trip: fuel with its litres, or another cost with a note. */
function AddCost({ trip, onClose, onDone }) {
  const t = useWords(), [f, setF] = useState({ kind: 'toll', litres: '', amount: '', odometer: '', note: '' }), fuel = f.kind === 'fuel';
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const fault = () => {
    const wrong = faultOf([['number', f.amount, true], ...(fuel ? [['number', f.litres, true], ['number', f.odometer, false]] : [])]);
    if (wrong) return wrong;
    if (fuel && !(numberOf(f.litres) > 0 && numberOf(f.litres) <= 2000)) return 'badNumber';
    return numberOf(f.amount) < (fuel ? 0 : 1) ? 'badNumber' : '';
  };
  const save = () => (fuel
    ? api('/admin/fuel', { method: 'POST', body: { bus_id: trip.busId, trip_id: trip.id, litres: numberOf(f.litres), cost: numberOf(f.amount), odometer: f.odometer ? Math.round(numberOf(f.odometer)) : null } })
    : api('/admin/costs', { method: 'POST', body: { bus_id: trip.busId, trip_id: trip.id, kind: f.kind, amount: numberOf(f.amount), note: f.note.trim() } }));
  return (
    <FormSheet title={t.trAddCostTitle} label={t.save} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      <T w={600}>{t.trWhatFor}</T>
      <Choice options={KINDS.slice(0, 3).map((k) => [k, t[COST[k]]])} value={f.kind} onChange={set('kind')} />
      <Choice options={KINDS.slice(3).map((k) => [k, t[COST[k]]])} value={f.kind} onChange={set('kind')} />
      {fuel && <NumberField label={t.trLitresLabel} value={f.litres} onChangeText={set('litres')} />}
      <NumberField label={t.trPaid} value={f.amount} onChangeText={set('amount')} />
      {fuel ? <NumberField label={`${t.trOdometer} (${t.optional})`} hint={t.trOdometerHint} value={f.odometer} onChangeText={set('odometer')} />
        : <TextField label={`${t.note} (${t.optional})`} value={f.note} maxLength={200} onChangeText={set('note')} />}
      {trip.endedAt ? <Card><Hint>{t.trCostOnDay}</Hint></Card> : null}
    </FormSheet>
  );
}
