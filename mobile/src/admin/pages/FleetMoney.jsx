// What the vehicles cost: fuel that was filled against the distance driven, and what the trips of a month cost per route.
// Fuel and other costs are written down here too. Only with costs on (organization settings). As web/src/Fleet.jsx Fuel, Cost, Spend.
import { useState } from 'react';
import { Btn, Choice, Head, Hint, Pill, Row, Rows, Sheet, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { ServerPicture } from '../../common/photo.jsx';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Confirm, DateField, FormSheet, List, Loading, NumberField, Picker, Screen, Stats, TextField } from '../kit.jsx';
import { dayKey, numberOf, withPlace } from '../sums.js';
import { csv, fuelLook, kindsOf, lastMonths, margin, numberFault, perTrip, spendBody } from './fleet.sums.js';
import { ShareText, useFleet } from './FleetData.jsx';
import { MonthPicker, useMonthName } from './VendorList.jsx';
import '../words/fleet.js';

const CHECK = { ok: ['ok', 'flChkOk'], watch: ['warn', 'flChkWatch'], review: ['bad', 'flChkReview'], none: ['done', 'flChkNone'], unset: ['done', 'flChkUnset'], nokm: ['done', 'flChkNoKm'] };
export const COST = { fuel: 'flKFuel', rent: 'flKRent', allowance: 'flKAllowance', toll: 'flKToll', case: 'flKCase', maintenance: 'flKMaintenance', other: 'flKOther' };
const useLitres = () => { const t = useWords(); return (n) => `${t.n(Math.round((n ?? 0) * 10) / 10)} ${t.flLitre}`; };

export function FuelPage() {
  const t = useWords(), place = usePlace(), litres = useLitres(), [days, setDays] = useState(7), fleet = useFleet();
  const got = useGet(withPlace(`/admin/reports/fuel?days=${days}`, place)), [adding, setAdding] = useState(false), [asking, setAsking] = useState(null), [picture, setPicture] = useState(null);
  const buses = got.data?.buses ?? [], { flagged, unset } = fuelLook(buses);
  const pct = (b) => `${b.over > 0 ? '+' : ''}${t.n(Math.round(b.over * 100))}%`;
  return (
    <Screen title={t.flFuel} refresh={got.reload}>
      <Hint>{t.flFuelSub}</Hint>
      <Choice value={days} onChange={setDays} options={[7, 30, 90].map((n) => [n, `${t.n(n)} ${t.flDays}`])} />
      <Btn icon="gas-station" label={t.flWriteFuel} disabled={!fleet.list.length} onPress={() => setAdding(true)} />
      <Loading got={got}>
        <Head>{t.flToLook}</Head>
        {!flagged.length && !unset.length ? <Hint>{t.flNothingNow}</Hint> : (
          <Rows>
            {flagged.map((b, i) => <Row key={b.id} first={!i} title={b.name} sub={`${t.flExpected} ${litres(b.expected)}, ${t.flFilled} ${litres(b.litres)}`} right={<Pill tone={CHECK[b.check][0]}>{pct(b)}</Pill>} />)}
            {unset.length > 0 && <Row first={!flagged.length} title={unset.map((b) => b.name).join(', ')} sub={t.flSetKm} />}
          </Rows>
        )}
        <Hint size={14}>{t.flTankNote}</Hint>
        <Head>{t.flBuses}</Head>
        <List items={buses} max={40} empty={t.flNoBuses} row={(b, first) => (
          <Row key={b.id} first={first} title={b.name} sub={[`${t.n(Math.round(b.km))} ${t.km}`, `${t.flFilled} ${litres(b.litres)}`, b.expected != null && `${t.flExpected} ${litres(b.expected)}`, t.taka(b.cost)].filter(Boolean).join(' · ')}
            right={<Pill tone={CHECK[b.check]?.[0] ?? 'done'}>{t[CHECK[b.check]?.[1]] ?? b.check}</Pill>} />
        )} />
        <Head>{t.flEntries}</Head>
        <List items={got.data?.logs} max={30} empty={t.flNoFuel} row={(l, first) => (
          <Row key={l.id} first={first} title={`${l.bus} · ${litres(l.litres)}`} sub={[t.date(l.at), t.taka(l.cost), l.odometer != null && `${t.n(l.odometer)} ${t.km}`, l.by].filter(Boolean).join(' · ')}
            right={l.file ? <Btn small kind="quiet" icon="image-outline" accessibilityLabel={t.flSeeReceipt} onPress={() => setPicture(l.file)} /> : null} onPress={() => setAsking(l)} />
        )} />
      </Loading>
      {adding && <SpendForm fuel buses={fleet.list} onClose={() => setAdding(false)} onDone={got.reload} />}
      {asking && <Confirm title={`${t.remove}: ${litres(asking.litres)}, ${asking.bus}`} text={t.flFuelGone} label={t.remove} work={() => api(`/admin/fuel/${asking.id}`, { method: 'DELETE' })} onClose={() => setAsking(null)} onDone={got.reload} />}
      {picture && <Receipt id={picture} onClose={() => setPicture(null)} />}
    </Screen>
  );
}

export function CostPage() {
  const t = useWords(), place = usePlace(), fleet = useFleet(), name = useMonthName(), [month, setMonth] = useState(lastMonths()[0]);
  const got = useGet(withPlace(`/admin/reports/cost?month=${month}`, place)), [adding, setAdding] = useState(false), [asking, setAsking] = useState(null), [bill, setBill] = useState(null), [picture, setPicture] = useState(null);
  const data = got.data, kinds = kindsOf(data), per = (n) => (n && data?.total ? t.taka(Math.round(data.total / n)) : '—');
  const routeName = (r) => r.name ?? t.noFixed;
  const text = () => csv([[t.route, t.trips, t.flPerTrip, t.flBilled, t.flMargin], ...(data?.routes ?? []).map((r) => [routeName(r), r.trips, perTrip(r), r.bill ?? '', margin(r) == null ? '' : Math.round(margin(r) * 100)]), [], [t.flWhatFor, t.total], ...kinds.map((k) => [t[COST[k.kind]], k.amount])]);
  return (
    <Screen title={t.flCost} refresh={got.reload}>
      <Hint>{t.flCostSub}</Hint>
      <MonthPicker value={month} onChange={setMonth} />
      <Btn icon="cash" label={t.flWriteCost} disabled={!fleet.list.length} onPress={() => setAdding(true)} />
      <Loading got={got}>
        <Stats items={[[t.flTotalCost, data ? t.taka(data.total) : '—'], [t.flPerKm, data ? per(data.km) : '—'], [t.flPerRider, data ? per(data.riders) : '—']]} />
        {data && <Hint size={14}>{`${t.n(data.trips)} ${t.trips} · ${t.n(data.km)} ${t.km} · ${t.n(data.riders)} ${t.flRiders}`}</Hint>}
        {kinds.length > 0 && (
          <>
            <Head>{t.flSpentOn}</Head>
            <Rows>{kinds.map((k, i) => <Row key={k.kind} first={!i} title={t[COST[k.kind]]} right={`${t.taka(k.amount)} · ${t.n(k.part)}%`} />)}</Rows>
            {data.loose > 0 && <Hint size={14}>{`${t.taka(data.loose)} ${t.flLoose}`}</Hint>}
          </>
        )}
        <Head>{t.routes}</Head>
        <List items={data?.routes} empty={`${t.flNoFinished} (${name(month)})`} row={(r, first) => {
          const m = margin(r);
          return (
            <Row key={r.id ?? 0} first={first} title={routeName(r)} sub={[`${t.n(r.trips)} ${t.trips}`, `${t.taka(perTrip(r))} ${t.flEach}`, r.bill != null && `${t.flBilled} ${t.taka(r.bill)}`].filter(Boolean).join(' · ')}
              right={m == null ? null : <Pill tone={m < 0 ? 'bad' : m < 0.05 ? 'warn' : 'ok'}>{`${m > 0 ? '+' : ''}${t.n(Math.round(m * 100))}%`}</Pill>} onPress={r.id ? () => setBill(r) : undefined} />
          );
        }} />
        <Hint size={14}>{t.flSplitNote}</Hint>
        {data?.costs?.length > 0 && (
          <>
            <Head>{t.flEntries}</Head>
            <List items={data.costs} max={30} row={(c, first) => (
              <Row key={c.id} first={first} title={`${t[COST[c.kind]] ?? c.kind} · ${t.taka(c.amount)}`} sub={[t.date(c.at), c.bus, c.note, c.by].filter(Boolean).join(' · ')}
                right={c.file ? <Btn small kind="quiet" icon="image-outline" accessibilityLabel={t.flSeeReceipt} onPress={() => setPicture(c.file)} /> : null} onPress={() => setAsking(c)} />
            )} />
          </>
        )}
        {data?.trips > 0 && <ShareText label={t.flShareCsv} title={`${t.flCost} ${name(month)}`} text={text()} />}
      </Loading>
      {adding && <SpendForm buses={fleet.list} onClose={() => setAdding(false)} onDone={got.reload} />}
      {bill && <BillForm route={bill} name={routeName(bill)} onClose={() => setBill(null)} onDone={got.reload} />}
      {asking && <Confirm title={`${t.remove}: ${t[COST[asking.kind]]}, ${asking.bus}`} text={t.flCostGone} label={t.remove} work={() => api(`/admin/costs/${asking.id}`, { method: 'DELETE' })} onClose={() => setAsking(null)} onDone={got.reload} />}
      {picture && <Receipt id={picture} onClose={() => setPicture(null)} />}
    </Screen>
  );
}

function BillForm({ route, name, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(route.bill == null ? '' : String(route.bill));
  return (
    <FormSheet title={name} lead={t.flBillLead} fault={() => numberFault(v, { min: 0, max: 100_000_000, whole: true })} save={() => api(`/admin/routes/${route.id}/bill`, { method: 'PUT', body: { bill: numberOf(v) } })} onClose={onClose} onDone={onDone}>
      <NumberField label={`${t.flBilled} (${t.optional})`} placeholder={t.flNotSet} value={v} onChangeText={setV} />
    </FormSheet>
  );
}

/** The picture that a driver took of what they paid. */
function Receipt({ id, onClose }) {
  const t = useWords();
  return <Sheet title={t.flSeeReceipt} onClose={onClose}><ServerPicture path={`/files/${id}`} resizeMode="contain" style={{ height: 460, width: '100%' }} fallback={<Hint>{t.loading}</Hint>} /></Sheet>;
}

/** Fuel, or another amount of money for a vehicle. `trip`: { id, busId } when it is for that trip; then the vehicle and the day are known. */
export function SpendForm({ fuel: only, buses, trip, onClose, onDone }) {
  const t = useWords();
  const [f, setF] = useState({ bus: trip?.busId ?? buses?.[0]?.busId ?? null, litres: '', amount: '', odometer: '', kind: trip ? 'toll' : 'allowance', note: '', on: dayKey() });
  const fuel = only || f.kind === 'fuel', set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const made = spendBody(f, { fuel, trip });
  return (
    <FormSheet title={only ? t.flWriteFuel : t.flWriteCost} label={fuel ? t.flSaveFuel : t.flSaveCost} fault={() => made.fault ?? ''} save={() => api(made.path, { method: 'POST', body: made.body })} onClose={onClose} onDone={onDone}>
      {!only && <Picker label={t.flWhatFor} value={f.kind} onChange={set('kind')} options={[...(trip ? ['fuel'] : []), 'toll', 'case', 'maintenance', 'allowance', 'other'].map((k) => ({ value: k, label: t[COST[k]] }))} />}
      {fuel && <NumberField label={`${t.flFuelLitres}`} value={f.litres} onChangeText={set('litres')} />}
      <NumberField label={t.flPaid} value={f.amount} onChangeText={set('amount')} />
      {!trip && <Picker label={t.flBus} value={f.bus} onChange={set('bus')} options={(buses ?? []).map((b) => ({ value: b.busId, label: b.name, sub: b.plate }))} />}
      {!trip && <DateField label={t.flDay} value={f.on} onChangeText={set('on')} />}
      {fuel ? <NumberField label={`${t.flOdometer} (${t.optional})`} hint={t.flOdometerHint} value={f.odometer} onChangeText={set('odometer')} /> : <TextField label={`${t.note} (${t.optional})`} value={f.note} onChangeText={set('note')} maxLength={200} />}
    </FormSheet>
  );
}
