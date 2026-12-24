// Vendors: the companies whose vehicles or drivers are hired, and how well they ran in a month (on time against their target,
// breakdowns, missed trips, and with costs on the penalty and the bill). A company admin adds, changes and deletes them.
// As web/src/Fleet.jsx Vendors and VendorForm; the server: server/src/fleet.js.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Pill, Row, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { Call } from '../../common/trips.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, FormSheet, List, Loading, NumberField, Picker, Screen, Stats, TextField } from '../kit.jsx';
import { withPlace } from '../sums.js';
import { csv, lastMonths, monthMs, vendorBody } from './fleet.sums.js';
import { ShareText } from './FleetData.jsx';
import '../words/fleet.js';

/** '2026-12' → 'Dec 2026' in the words of the reader. */
export function useMonthName() { const t = useWords(); return (m) => t.date(monthMs(m)).split(' ').slice(1).join(' '); }
export function MonthPicker({ value, onChange }) {
  const t = useWords(), name = useMonthName();
  return <Picker label={t.flMonth} value={value} onChange={onChange} options={lastMonths().map((m) => ({ value: m, label: name(m) }))} />;
}
const useVendors = (month) => useGet(withPlace(`/admin/reports/vendors?month=${month}`, usePlace()));

export default function VendorList() {
  const t = useWords(), nav = useNav(), place = usePlace(), costs = !!useLive((s) => s.me)?.org?.costs, name = useMonthName();
  const [month, setMonth] = useState(lastMonths()[0]), got = useVendors(month), [form, setForm] = useState(null);
  const vendors = got.data?.vendors ?? [];
  const text = () => csv([
    [t.flVendor, t.flBuses, t.trips, t.flOnTimePct, t.flTargetPct, t.flBreakdowns, t.flMissed, ...(costs ? [t.flPenalty, t.flBill] : [])], ...vendors.map((x) => [x.name, x.buses, x.trips, x.percent ?? '', x.target, x.broken, x.missed, ...(costs ? [x.penalty, x.bill] : [])]),
    [], [t.flVendor, t.dateWord, t.route, t.flBus, t.flDriver, t.km, t.flLateMin], ...vendors.flatMap((x) => (x.list ?? []).map((r) => [x.name, t.date(r.startAt), r.route, r.bus, r.driver, r.km ?? '', r.delay == null ? '' : Math.round(r.delay / 60)])),
  ]);
  return (
    <Screen title={t.flVendors} refresh={got.reload}>
      <Hint>{t.flVendorsSub}</Hint>
      <MonthPicker value={month} onChange={setMonth} />
      {place.company && <Btn icon="plus" label={t.flAddVendor} onPress={() => setForm({})} />}
      <Loading got={got}>
        <List items={vendors} empty={t.flNoVendor} row={(v, first) => (
          <Row key={v.id} first={first} title={v.name} onPress={() => nav.push(VendorPage, { id: v.id, month })}
            sub={`${t.n(v.buses)} ${t.flBuses} · ${v.percent == null ? t.flNoneMeasured : `${t.n(v.percent)}% ${t.onTime}`}`}
            right={v.percent != null && v.percent < v.target ? <Pill tone="warn">{t.flBelowTarget}</Pill> : null} />
        )} />
        {!vendors.length && got.data && <Hint>{place.company ? t.flNoVendorMore : t.flNoVendorAsk}</Hint>}
        {vendors.length > 0 && <ShareText label={costs ? t.flShareBilling : t.flShareCsv} title={`${t.flVendors} ${name(month)}`} text={text()} />}
      </Loading>
      {form && <VendorForm vendor={null} costs={costs} onClose={() => setForm(null)} onDone={got.reload} />}
    </Screen>
  );
}

/** One vendor in one month: its figures, and the trips that were measured. */
export function VendorPage({ id, month }) {
  const t = useWords(), place = usePlace(), costs = !!useLive((s) => s.me)?.org?.costs, nav = useNav(), name = useMonthName();
  const got = useVendors(month), v = got.data?.vendors?.find((x) => x.id === id), [form, setForm] = useState(false);
  return (
    <Screen title={v?.name ?? t.flVendors} refresh={got.reload}>
      <Loading got={got}>
        {!v ? <Card><Empty title={t.notFound} more={t.flGoneMore} icon="office-building" /></Card> : (
          <>
            <Hint>{name(month)}</Hint>
            {v.phone ? <Call name={v.name} phone={v.phone} /> : null}
            <Stats items={[
              [t.onTime, v.percent == null ? '—' : `${t.n(v.percent)}%`], [t.flBreakdowns, t.n(v.broken)], [`${t.flMissed} / ${t.n(v.trips + v.missed)}`, t.n(v.missed)],
              [t.flAvgDelay, v.delaySec == null ? '—' : `${t.n(Math.round(v.delaySec / 60))} ${t.minute}`],
            ]} />
            <Card>
              <T>{v.percent == null ? t.flNoTripMeasured : v.percent >= v.target ? t.flReachesTarget : `${t.flBelowTarget}: ${t.n(v.target)}%`}</T>
              <Hint>{`${t.flTarget}: ${t.n(v.target)}%`}</Hint>
            </Card>
            {costs && (
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T w={600}>{t.flPenaltyEst}</T><T w={800} c={v.penalty ? 'badFg' : 'okFg'}>{t.taka(v.penalty)}</T></View>
                <Hint size={14}>{v.penalty ? `${t.taka(v.penaltyPer)} ${t.flPerPoint} ${t.n(v.target)}%` : t.flNoPenalty}</Hint>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}><T w={600}>{t.flBillEst}</T><T w={800}>{t.taka(v.bill)}</T></View>
                <Hint size={14}>{`${t.n(v.trips)} ${t.trips} × ${t.taka(v.rate)}${v.penalty ? `, ${t.flLessPenalty}` : ''}`}</Hint>
              </Card>
            )}
            {!v.buses && <Hint>{t.flNoVendorBus}</Hint>}
            {place.company && <Btn small kind="plain" icon="pencil-outline" label={t.edit} onPress={() => setForm(true)} />}
            <Head>{t.trips}</Head>
            <List items={v.list} max={40} empty={t.flNoFinished} row={(r, first) => (
              <Row key={r.id} first={first} title={r.route ?? t.noFixed} sub={[t.date(r.startAt), r.bus, r.driver, r.km ? `${t.n(r.km)} ${t.km}` : null].filter(Boolean).join(' · ')}
                right={r.delay == null ? null : <Pill tone={r.delay > 120 ? 'warn' : 'ok'}>{r.delay > 120 ? `${t.n(Math.round(r.delay / 60))} ${t.minute} ${t.late}` : t.onTime}</Pill>} />
            )} />
          </>
        )}
      </Loading>
      {form && v && <VendorForm vendor={v} costs={costs} onClose={() => setForm(false)} onDone={got.reload} onGone={() => { got.reload(); nav.back(); }} />}
    </Screen>
  );
}

function VendorForm({ vendor, costs, onClose, onDone, onGone }) {
  const t = useWords(), [asking, setAsking] = useState(false);
  const [f, setF] = useState({ name: vendor?.name ?? '', phone: vendor?.phone ?? '', target: String(vendor?.target ?? 95), penalty: String(vendor?.penaltyPer ?? 0), rate: String(vendor?.rate ?? 0) });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v })), made = vendorBody(f);
  if (asking) return <Confirm title={`${t.flRemoveVendor}: ${vendor.name}`} text={t.removeSure} label={t.remove} work={() => api(`/admin/vendors/${vendor.id}`, { method: 'DELETE' })} onClose={() => setAsking(false)} onDone={() => { onClose(); onGone?.(); }} />;
  return (
    <FormSheet title={vendor ? `${t.edit}: ${vendor.name}` : t.flAddVendor} lead={vendor ? undefined : t.flVendorLead} fault={() => made.fault ?? ''}
      save={() => api(vendor ? `/admin/vendors/${vendor.id}` : '/admin/vendors', { method: vendor ? 'PATCH' : 'POST', body: made.body })} onClose={onClose} onDone={onDone}>
      <TextField label={t.name} placeholder={t.flVendorEg} value={f.name} onChangeText={set('name')} maxLength={80} />
      <TextField label={`${t.phone} (${t.optional})`} keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} maxLength={20} />
      <NumberField label={t.flTargetAsk} hint={t.flTargetHint} value={f.target} onChangeText={set('target')} />
      {costs && <NumberField label={t.flRate} value={f.rate} onChangeText={set('rate')} />}
      {costs && <NumberField label={t.flPenaltyPer} hint={`${t.flPerPoint} ${f.target || 0}%`} value={f.penalty} onChangeText={set('penalty')} />}
      {vendor && <Btn small kind="bad" icon="delete-outline" label={t.flRemoveVendor} onPress={() => setAsking(true)} />}
    </FormSheet>
  );
}
