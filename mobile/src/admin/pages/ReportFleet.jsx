// Reports about the vehicles: how vendors did, what fuel was used, what trips cost, and what ends soon (papers, services,
// driver access). The same as the web's Fleet.jsx; writing down fuel and costs is here too.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Empty, Head, Hint, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { ServerPicture } from '../../common/photo.jsx';
import { dial } from '../../common/trips.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, DateField, FormSheet, List, Loading, NumberField, Picker, Screen, Stats, TextField, faultOf, useAct } from '../kit.jsx';
import { dayKey, numberOf } from '../sums.js';
import { plainDigits } from '../../common/words.js';
import { COST_KINDS, FUEL_CHECK, csv, endCounts, endOfDay, endState, isPhone, lastMonths, litres, margin, marginTone, monthMiddle, perTrip, thirtyMore } from './ops.sums.js';
import { shareText } from './ParcelBits.jsx';
import Transport from './Transport.jsx';
import People from './People.jsx';
import '../words/ops.js';

const DAY = 86_400_000;
const monthName = (t, m) => t.date(monthMiddle(m)).replace(/^\S+\s/, '');
const withBranch = (path, place) => `${path}${place.branch ? `&branch=${place.id}` : ''}`;
const MonthPicker = ({ value, onChange }) => { const t = useWords(); return <Picker label={t.opMonth} value={value} onChange={onChange} options={lastMonths().map((m) => ({ value: m, label: monthName(t, m) }))} />; };
const useMonth = () => useState(() => dayKey().slice(0, 7));
/** The vehicles of the office, for writing down fuel or a cost. */
const useFleet = () => { const buses = useLive((s) => s.buses), place = usePlace(); return [...(buses?.values?.() ?? [])].filter((b) => !b.guest && place.inPlace(b.branchId)).sort((a, b) => String(a.name).localeCompare(String(b.name))); };

/** The picture that a driver took of what they paid. */
function Receipt({ id, title, onClose }) {
  const t = useWords();
  return <Sheet title={title} onClose={onClose}><ServerPicture path={`/files/${id}`} accessibilityLabel={title} resizeMode="contain" style={{ height: 420, borderRadius: 10 }} fallback={<Hint>{t.opNoPicture}</Hint>} /></Sheet>;
}

// ---------- vendors ----------
export function Vendors() {
  const t = useWords(), place = usePlace(), nav = useNav(), costs = useLive((s) => s.me?.org?.costs), [month, setMonth] = useMonth(), [form, setForm] = useState(null);
  const got = useGet(withBranch(`/admin/reports/vendors?month=${month}`, place));
  const vendors = got.data?.vendors ?? [];
  const share = () => shareText(csv([
    [t.opVendor, t.opBuses, t.trips, t.opOnTimePct, t.opTargetPct, t.opBreakdowns, t.opMissed, ...(costs ? [t.opPenalty, t.opBill] : [])], ...vendors.map((x) => [x.name, x.buses, x.trips, x.percent ?? '', x.target, x.broken, x.missed, ...(costs ? [x.penalty, x.bill] : [])]),
    [], [t.opVendor, t.dateWord, t.route, t.opBus, t.opDriver, t.km, t.opLateMin], ...vendors.flatMap((x) => (x.list ?? []).map((r) => [x.name, dayKey(r.startAt), r.route, r.bus, r.driver, r.km ?? '', r.delay == null ? '' : Math.round(r.delay / 60)])),
  ]), `${t.opVendors} ${month}`);
  return (
    <Screen title={t.opVendors} refresh={got.reload}>
      <Hint>{t.opVendorsLead}</Hint>
      <MonthPicker value={month} onChange={setMonth} />
      {place.company && <Btn small icon="plus" label={t.opAddVendor} onPress={() => setForm({})} />}
      {vendors.length > 0 && <Btn small kind="plain" icon="share-variant" label={costs ? t.opShareBill : t.opShareCsv} onPress={share} />}
      <Loading got={got}>
        {!vendors.length ? <Card><Empty icon="van-passenger" title={t.opNoVendor} more={place.company ? t.opNoVendorCompany : t.opNoVendorOther} /></Card> : (
          <Rows>{vendors.map((v, i) => (
            <Row key={v.id} first={!i} icon="van-passenger" title={v.name} onPress={() => nav.push(VendorOne, { id: v.id, month })}
              sub={`${t.n(v.buses)} ${t.opBusesWord} · ${v.percent == null ? t.opNoneMeasured : `${t.n(v.percent)}% ${t.onTime}`}`}
              right={v.percent != null && v.percent < v.target ? <Pill tone="warn">{t.opBelowTarget}</Pill> : null} />
          ))}</Rows>
        )}
      </Loading>
      {form && <VendorForm vendor={null} onClose={() => setForm(null)} onDone={got.reload} />}
    </Screen>
  );
}

function VendorOne({ id, month }) {
  const t = useWords(), place = usePlace(), nav = useNav(), costs = useLive((s) => s.me?.org?.costs), [edit, setEdit] = useState(false);
  const got = useGet(withBranch(`/admin/reports/vendors?month=${month}`, place)), v = got.data?.vendors?.find((x) => x.id === id);
  if (!v) return <Screen title={t.opVendors} refresh={got.reload}><Loading got={got}><Card><Empty icon="van-passenger" title={t.opGone} /></Card></Loading></Screen>;
  const over = v.percent != null && v.percent >= v.target;
  return (
    <Screen title={v.name} refresh={got.reload}>
      <Hint>{monthName(t, month)}</Hint>
      {v.phone ? <Btn small kind="plain" icon="phone" label={`${t.call}: ${v.phone}`} onPress={() => dial(v.phone)} /> : null}
      {place.company && <Btn small kind="plain" icon="pencil-outline" label={t.edit} onPress={() => setEdit(true)} />}
      <Stats items={[[t.onTime, v.percent == null ? '—' : `${t.n(v.percent)}%`], [t.opBreakdowns, t.n(v.broken)], [t.opMissed, `${t.n(v.missed)} / ${t.n(v.trips + v.missed)}`], [t.opAvgDelay, v.delaySec == null ? '—' : t.span(v.delaySec * 1000)]]} />
      <Hint c={v.percent == null ? 'muted' : over ? 'okFg' : 'badFg'}>{v.percent == null ? t.opNoneMeasured : over ? t.opReachesTarget : `${t.opBelowTargetOf} ${t.n(v.target)}%`}</Hint>
      {costs && (
        <Rows>
          <Row first chevron={false} title={t.opPenaltyEst} sub={v.penalty ? `${t.taka(v.penaltyPer)} ${t.opPerPoint} ${t.n(v.target)}%` : t.opNoPenalty} right={t.taka(v.penalty)} />
          <Row chevron={false} title={t.opBillEst} sub={`${t.n(v.trips)} ${t.opTripsAt} ${t.taka(v.rate)}${v.penalty ? `, ${t.opLessPenalty}` : ''}`} right={t.taka(v.bill)} />
        </Rows>
      )}
      {!v.buses && <Card><Hint>{t.opVendorNoBus}</Hint>{place.can('buses') && <Btn small kind="plain" icon="bus-side" label={t.pgTransport} onPress={() => nav.push(Transport, {})} />}</Card>}
      <Head>{t.trips}</Head>
      <List max={40} items={v.list ?? []} empty={`${t.opNoFinished} ${monthName(t, month)}.`} row={(r, first) => (
        <Row key={r.id} first={first} chevron={false} title={r.route ?? t.noFixed} sub={[t.dayOf(r.startAt), r.bus, r.driver, r.km ? `${t.n(r.km)} ${t.km}` : null].filter(Boolean).join(' · ')}
          right={r.delay == null ? null : <Pill tone={r.delay > 120 ? 'warn' : 'ok'}>{t.delay(r.delay)}</Pill>} />
      )} />
      {edit && <VendorForm vendor={v} onClose={() => setEdit(false)} onDone={got.reload} onGone={nav.back} />}
    </Screen>
  );
}

function VendorForm({ vendor: v, onClose, onDone, onGone }) {
  const t = useWords(), costs = useLive((s) => s.me?.org?.costs), [ask, setAsk] = useState(false);
  const [f, setF] = useState({ name: v?.name ?? '', phone: v?.phone ?? '', target: String(v?.target ?? 95), penalty: String(v?.penaltyPer ?? v?.penalty ?? 0), rate: String(v?.rate ?? 0) });
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x }));
  const fault = () => faultOf([['text', f.name, true], ['number', f.target, true], ['number', f.penalty, costs], ['number', f.rate, costs]])
    || (f.name.trim().length < 2 ? 'opNameShort' : !isPhone(f.phone) ? 'badPhone' : !(Number.isInteger(numberOf(f.target)) && numberOf(f.target) >= 1 && numberOf(f.target) <= 100) ? 'opBadTarget'
      : [f.penalty, f.rate].some((x) => x.trim() && !(Number.isInteger(numberOf(x)) && numberOf(x) >= 0)) ? 'badNumber' : '');
  const save = async () => {
    const body = { name: f.name.trim(), phone: f.phone.trim(), target: numberOf(f.target), penalty: numberOf(f.penalty) ?? 0, rate: numberOf(f.rate) ?? 0 };
    await api(v ? `/admin/vendors/${v.id}` : '/admin/vendors', { method: v ? 'PATCH' : 'POST', body });
  };
  return (
    <>
      <FormSheet title={v ? `${t.edit}: ${v.name}` : t.opAddVendor} lead={v ? undefined : t.opVendorWhat} fault={fault} save={save} onClose={onClose} onDone={onDone}>
        <TextField label={t.name} value={f.name} onChangeText={set('name')} maxLength={80} />
        <TextField label={`${t.phone} (${t.optional})`} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={20} />
        <NumberField label={`${t.opTargetQ} (%)`} hint={t.opTargetHint} value={f.target} onChangeText={set('target')} />
        {costs && <NumberField label={`${t.opRate} (৳)`} value={f.rate} onChangeText={set('rate')} />}
        {costs && <NumberField label={`${t.opPenaltyPer} (৳)`} hint={`${t.opPerPointBelow} ${f.target || 0}%`} value={f.penalty} onChangeText={set('penalty')} />}
        {v && <Btn small kind="bad" icon="delete-outline" label={t.opDeleteVendor} onPress={() => setAsk(true)} />}
      </FormSheet>
      {ask && <Confirm title={`${t.opDeleteVendor}: ${v.name}?`} text={t.removeSure} label={t.remove} work={() => api(`/admin/vendors/${v.id}`, { method: 'DELETE' })} onClose={() => setAsk(false)} onDone={() => { onClose(); onDone(); onGone?.(); }} />}
    </>
  );
}

// ---------- fuel ----------
export function Fuel() {
  const t = useWords(), place = usePlace(), fleet = useFleet(), [days, setDays] = useState(7), [adding, setAdding] = useState(false), [ask, setAsk] = useState(null), [pic, setPic] = useState(null);
  const got = useGet(withBranch(`/admin/reports/fuel?days=${days}`, place));
  const buses = got.data?.buses ?? [], logs = got.data?.logs ?? [];
  const flagged = buses.filter((b) => ['review', 'watch'].includes(b.check)).sort((a, b) => b.over - a.over), unset = buses.filter((b) => b.check === 'unset');
  const pct = (b) => `${b.over > 0 ? '+' : ''}${t.n(Math.round(b.over * 100))}%`, L = (n) => `${t.n(litres(n))} ${t.opLitre}`;
  return (
    <Screen title={t.opFuel} refresh={got.reload}>
      <Hint>{t.opFuelLead}</Hint>
      <Choice value={days} onChange={setDays} options={[[7, `${t.n(7)} ${t.opDays}`], [30, `${t.n(30)} ${t.opDays}`], [90, `${t.n(90)} ${t.opDays}`]]} />
      <Btn small icon="gas-station" label={t.opWriteFuel} disabled={!fleet.length} onPress={() => setAdding(true)} />
      <Loading got={got}>
        <Head>{t.opToLook}</Head>
        {!flagged.length && !unset.length ? <Hint>{t.opNothingNow}</Hint> : (
          <Rows>
            {flagged.map((b, i) => <Row key={b.id} first={!i} chevron={false} title={b.name} sub={`${t.opExpectedW} ${L(b.expected)}, ${t.opFilled} ${L(b.litres)}`} right={<Pill tone={FUEL_CHECK[b.check]}>{pct(b)}</Pill>} />)}
            {unset.length > 0 && <Row first={!flagged.length} chevron={false} title={unset.map((b) => b.name).join(', ')} sub={t.opSetKmL} />}
          </Rows>
        )}
        <Hint size={14}>{t.opFuelTip}</Hint>
        <Head>{t.opBuses}</Head>
        <List max={40} items={buses} empty={t.opNothingCompare} row={(b, first) => (
          <Row key={b.id} first={first} chevron={false} icon="bus-side" title={b.name} sub={[`${t.n(Math.round(b.km))} ${t.km}`, `${t.opFilled} ${L(b.litres)}`, b.expected != null && `${t.opExpectedW} ${L(b.expected)}`, t.taka(b.cost)].filter(Boolean).join(' · ')}
            right={<Pill tone={FUEL_CHECK[b.check] ?? 'done'}>{t[`opF${b.check}`] ?? b.check}</Pill>} />
        )} />
        <Head>{t.opEntries}</Head>
        <List max={40} items={logs} empty={t.opNoFuel} row={(l, first) => (
          <Row key={l.id} first={first} chevron={false} title={`${l.bus} · ${L(l.litres)}`} sub={[t.dayOf(l.at), t.taka(l.cost), l.odometer != null && `${t.n(l.odometer)} ${t.km}`, l.by].filter(Boolean).join(' · ')}
            right={<View style={{ flexDirection: 'row', gap: 6 }}>{l.file ? <Btn small kind="plain" icon="image-outline" accessibilityLabel={t.opSeeIt} onPress={() => setPic(l)} /> : null}<Btn small kind="bad" icon="delete-outline" accessibilityLabel={`${t.remove} ${l.bus}`} onPress={() => setAsk(l)} /></View>} />
        )} />
      </Loading>
      {adding && <Spend fuel buses={fleet} onClose={() => setAdding(false)} onDone={got.reload} />}
      {pic && <Receipt id={pic.file} title={`${L(pic.litres)}, ${t.taka(pic.cost)}, ${pic.bus}`} onClose={() => setPic(null)} />}
      {ask && <Confirm title={`${t.remove}: ${L(ask.litres)}, ${ask.bus}?`} text={t.opFuelDelete} label={t.remove} work={() => api(`/admin/fuel/${ask.id}`, { method: 'DELETE' })} onClose={() => setAsk(null)} onDone={got.reload} />}
    </Screen>
  );
}

/** Fuel, or another cost of a bus, on a day. The same body as the web's. */
function Spend({ fuel: only, buses, onClose, onDone }) {
  const t = useWords(), [f, setF] = useState({ bus: buses[0]?.busId ?? null, kind: only ? 'fuel' : 'allowance', litres: '', amount: '', odometer: '', note: '', on: dayKey() });
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x })), fuel = only || f.kind === 'fuel', today = dayKey();
  const day = plainDigits(f.on).trim(), at = day === today ? undefined : endOfDay(day) - 43_200_000;
  const fault = () => faultOf([['text', f.bus, true], ['number', f.litres, fuel], ['number', f.amount, true], ['number', f.odometer, false], ['date', f.on, true]])
    || (day > today ? 'opFuture' : fuel && !(numberOf(f.litres) > 0 && numberOf(f.litres) <= 2000) ? 'badNumber' : !(Number.isInteger(numberOf(f.amount)) && numberOf(f.amount) >= (fuel ? 0 : 1)) ? 'badNumber'
      : f.odometer.trim() && !(Number.isInteger(numberOf(f.odometer)) && numberOf(f.odometer) >= 0) ? 'badNumber' : '');
  const save = () => (fuel
    ? api('/admin/fuel', { method: 'POST', body: { bus_id: f.bus, at, litres: numberOf(f.litres), cost: numberOf(f.amount), odometer: numberOf(f.odometer) } })
    : api('/admin/costs', { method: 'POST', body: { bus_id: f.bus, at, kind: f.kind, amount: numberOf(f.amount), note: f.note.trim() } }));
  return (
    <FormSheet title={only ? t.opWriteFuel : t.opWriteCost} label={t.save} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      {!only && <Picker label={t.opWhatFor} value={f.kind} onChange={set('kind')} options={['toll', 'case', 'maintenance', 'allowance', 'other'].map((k) => ({ value: k, label: t[`opK${k}`] }))} />}
      <Picker label={t.opBus} value={f.bus} onChange={set('bus')} options={buses.map((b) => ({ value: b.busId, label: b.name }))} />
      <DateField label={t.dateWord} value={f.on} onChangeText={set('on')} />
      {fuel && <NumberField label={`${t.opFuelWord} (${t.opLitre})`} value={f.litres} onChangeText={set('litres')} />}
      <NumberField label={`${t.opPaid} (৳)`} value={f.amount} onChangeText={set('amount')} />
      {fuel ? <NumberField label={`${t.opOdometer} (${t.km}, ${t.optional})`} hint={t.opOdometerHint} value={f.odometer} onChangeText={set('odometer')} />
        : <TextField label={`${t.note} (${t.optional})`} value={f.note} onChangeText={set('note')} maxLength={200} />}
    </FormSheet>
  );
}

// ---------- cost ----------
export function Cost() {
  const t = useWords(), place = usePlace(), fleet = useFleet(), [month, setMonth] = useMonth(), [adding, setAdding] = useState(false), [ask, setAsk] = useState(null), [pic, setPic] = useState(null), [bill, setBill] = useState(null);
  const got = useGet(withBranch(`/admin/reports/cost?month=${month}`, place)), d = got.data;
  const kinds = COST_KINDS.filter((k) => d?.kinds?.[k]), per = (n) => (n && d?.total ? t.taka(Math.round(d.total / n)) : '—'), name = (r) => r.name ?? t.noFixed;
  const share = () => shareText(csv([[t.route, t.trips, t.opPerTripCost, t.opPerTripBill, t.opMarginPct], ...(d?.routes ?? []).map((r) => [name(r), r.trips, perTrip(r), r.bill ?? '', margin(r) == null ? '' : Math.round(margin(r) * 100)]), [], [t.opCostWord, 'BDT'], ...kinds.map((k) => [t[`opK${k}`], Math.round(d.kinds[k])])]), `${t.opCost} ${month}`);
  return (
    <Screen title={t.opCost} refresh={got.reload}>
      <Hint>{t.opCostLead}</Hint>
      <MonthPicker value={month} onChange={setMonth} />
      <Btn small icon="cash" label={t.opWriteCost} disabled={!fleet.length} onPress={() => setAdding(true)} />
      <Loading got={got}>
        <Stats items={[[t.opTotalCost, d ? t.taka(d.total) : '—'], [t.opPerKm, d ? per(d.km) : '—'], [t.opPerRider, d ? per(d.riders) : '—']]} />
        {d && <Hint size={14}>{`${t.n(d.trips)} ${t.trips} · ${t.n(d.km)} ${t.km} · ${t.n(d.riders)} ${t.opRidersOnBoard}`}</Hint>}
        {d?.trips > 0 && <Btn small kind="plain" icon="share-variant" label={t.opShareCsv} onPress={share} />}
        {kinds.length > 0 && (
          <>
            <Head>{t.opSpentOn}</Head>
            <Rows>{kinds.map((k, i) => <Row key={k} first={!i} chevron={false} title={t[`opK${k}`]} right={`${t.n(Math.round((100 * d.kinds[k]) / d.total))}% · ${t.taka(Math.round(d.kinds[k]))}`} />)}</Rows>
            {d.loose > 0 && <Hint size={14}>{t.taka(d.loose)} {t.opLoose}</Hint>}
          </>
        )}
        <Head>{t.routes}</Head>
        <List max={40} items={d?.routes ?? []} empty={`${t.opNoFinished} ${monthName(t, month)}.`} row={(r, first) => {
          const m = margin(r);
          return <Row key={r.id ?? 0} first={first} title={name(r)} chevron={!!r.id} onPress={r.id ? () => setBill(r) : undefined}
            sub={[`${t.n(r.trips)} ${t.trips}`, `${t.taka(perTrip(r))} ${t.opEach}`, r.bill != null ? `${t.opBilled} ${t.taka(r.bill)}` : r.id ? t.opBillNotSet : null].filter(Boolean).join(' · ')}
            right={m == null ? null : <Pill tone={marginTone(m)}>{`${m > 0 ? '+' : ''}${t.n(Math.round(m * 100))}%`}</Pill>} />;
        }} />
        <Hint size={14}>{t.opCostHow}</Hint>
        {d?.costs?.length > 0 && (
          <>
            <Head>{t.opEntries}</Head>
            <List max={40} items={d.costs} row={(c, first) => (
              <Row key={c.id} first={first} chevron={false} title={`${t[`opK${c.kind}`] ?? c.kind} · ${t.taka(c.amount)}`} sub={[t.dayOf(c.at), c.bus, c.note, c.by].filter(Boolean).join(' · ')}
                right={<View style={{ flexDirection: 'row', gap: 6 }}>{c.file ? <Btn small kind="plain" icon="image-outline" accessibilityLabel={t.opSeeIt} onPress={() => setPic(c)} /> : null}<Btn small kind="bad" icon="delete-outline" accessibilityLabel={`${t.remove} ${c.bus}`} onPress={() => setAsk(c)} /></View>} />
            )} />
          </>
        )}
      </Loading>
      {adding && <Spend buses={fleet} onClose={() => setAdding(false)} onDone={got.reload} />}
      {bill && <BillForm r={bill} onClose={() => setBill(null)} onDone={got.reload} />}
      {pic && <Receipt id={pic.file} title={`${t[`opK${pic.kind}`] ?? pic.kind}, ${t.taka(pic.amount)}, ${pic.bus}`} onClose={() => setPic(null)} />}
      {ask && <Confirm title={`${t.remove}: ${t.taka(ask.amount)}, ${ask.bus}?`} text={t.opCostDelete} label={t.remove} work={() => api(`/admin/costs/${ask.id}`, { method: 'DELETE' })} onClose={() => setAsk(null)} onDone={got.reload} />}
    </Screen>
  );
}

/** What is billed for one trip of a route; empty: not set. */
function BillForm({ r, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(r.bill == null ? '' : String(r.bill));
  const fault = () => faultOf([['number', v, false]]) || (v.trim() && !(Number.isInteger(numberOf(v)) && numberOf(v) >= 0) ? 'badNumber' : '');
  return (
    <FormSheet title={r.name} lead={t.opBillLead} fault={fault} save={() => api(`/admin/routes/${r.id}/bill`, { method: 'PUT', body: { bill: v.trim() ? numberOf(v) : null } })} onClose={onClose} onDone={onDone}>
      <NumberField label={`${t.opPerTripBill} (৳)`} hint={t.opBillHint} value={v} onChangeText={setV} />
    </FormSheet>
  );
}

// ---------- what ends ----------
export function Compliance() {
  const t = useWords(), place = usePlace(), nav = useNav(), act = useAct(), [which, setWhich] = useState('soon'), all = which === 'all';
  const got = useGet('/admin/compliance'), now = Date.now();
  const items = (Array.isArray(got.data) ? got.data : []).filter((x) => place.inPlace(x.branchId)), shown = all ? items : items.filter((x) => x.until <= now + 30 * DAY), n = endCounts(items, now);
  const patch = (path, body) => act.run(async () => { await api(path, { method: 'PATCH', body }); got.reload(); });
  return (
    <Screen title={t.opCompliance} refresh={got.reload}>
      <Hint>{t.opComplianceLead}</Hint>
      <Loading got={got}>
        <Stats items={[[t.opEnded, t.n(n.ended)], [t.opWithin7, t.n(n.week)], [t.opLonger, t.n(n.later)]]} />
        <Choice value={which} onChange={setWhich} options={[['soon', t.opWithin30], ['all', t.all]]} />
        <Trouble text={act.error} />
        <List max={40} items={shown} empty={t.opNothingEnds} row={(x, first) => {
          const [tone, word, days] = endState(x.until, now), soon = x.until <= now + 7 * DAY;
          return (
            <View key={x.key}>
              <Row first={first} chevron={false} title={x.kind === 'service' ? t.opService : x.kind === 'access' ? t.opAccess : x.title} sub={`${x.name} · ${t.opLastDayW} ${t.date(x.until - 1)}${x.blocked ? ` · ${t.opTripsBlocked}` : ''}`}
                right={<Pill tone={tone}>{word === 'opDaysLeft' ? `${t.n(days)} ${t.opDaysLeft}` : t[word]}</Pill>} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingBottom: 10 }}>
                {'blocked' in x && (x.blocked || soon) && place.can('buses') && <Btn small kind={x.blocked ? 'plain' : 'warn'} label={x.blocked ? t.opAllowTrips : t.opBlockTrips} disabled={act.busy} onPress={() => patch(`/admin/buses/${x.id}`, { blocked: !x.blocked })} />}
                {x.phone ? <Btn small kind="plain" icon="phone" label={t.call} onPress={() => dial(x.phone)} /> : null}
                {x.kind === 'access' && place.can('people') && <Btn small kind="plain" label={t.opThirtyMore} disabled={act.busy} onPress={() => patch(`/admin/users/${x.id}`, { access_until: thirtyMore(x.until, now) })} />}
                {(x.kind === 'bus' || x.kind === 'service') && <Btn small kind="quiet" label={t.pgTransport} onPress={() => nav.push(Transport, {})} />}
                {x.kind === 'person' && place.can('people') && <Btn small kind="quiet" label={t.pgPeople} onPress={() => nav.push(People, {})} />}
              </View>
            </View>
          );
        }} />
      </Loading>
      <Hint size={14}>{t.opComplianceHow}</Hint>
    </Screen>
  );
}
