// The office duty of drivers, for an organization that turns it on: who is on duty now (and checking them out), and what each
// driver did in a month: hours from check-in to check-out, how much of that was driving, and overtime. Times can be put right.
// Turning duty on or off, its shifts and the usual check-out are organization settings (Org.jsx), as on the web.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Pill, Row, Rows, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { plainDigits } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, DateField, FormSheet, List, Loading, Picker, Screen, Stats, TimeField, faultOf } from '../kit.jsx';
import { dayKey, dayStartOf, minutesOf } from '../sums.js';
import { csv, dutyRows, dutyTotals, hhmm, lastMonths, monthMiddle, typedBack } from './ops.sums.js';
import { shareText } from './ParcelBits.jsx';
import '../words/ops.js';

const dutyPath = (month, place) => `/admin/duty?month=${month}${place.query ? `&${place.query}` : ''}`;
/** 'Mon, 3 Dec' of a day '2026-12-03'. */
const useDayName = () => { const t = useWords(); return (day) => (day ? t.dayOf(dayStartOf(day) + 43_200_000) : ''); };
const monthName = (t, m) => t.date(monthMiddle(m)).replace(/^\S+\s/, '');

export default function Duty() {
  const t = useWords(), place = usePlace(), nav = useNav(), me = useLive((s) => s.me), [month, setMonth] = useState(() => dayKey().slice(0, 7));
  const may = place.can('people'), on = !!me?.org?.duty;
  const got = useGet(may && on ? dutyPath(month, place) : null, { every: 60_000 });
  const open = useGet(may && on ? '/admin/duty/open' : null, { every: 60_000 });
  const [out, setOut] = useState(null);
  if (!may) return <Screen title={t.pgDuty}><Card><Empty icon="lock-outline" title={t.notAllowed} /></Card></Screen>;
  if (!on) return <Screen title={t.pgDuty}><Card><Empty icon="clock-outline" title={t.opDutyOff} more={place.company ? t.opDutyOffCompany : t.opDutyOffOther} /></Card></Screen>;
  const drivers = got.data?.drivers ?? [], sum = dutyTotals(drivers);
  const now = (open.data?.list ?? []).filter((d) => d.mine !== false && place.inPlace(d.branchId));
  const note = (x) => (x.forgot ? t.opForgot : x.auto ? t.opAuto : '');
  const share = () => shareText(csv(dutyRows(drivers, [t.opDriver, t.dateWord, t.opShift, t.opIn, t.opOut, t.opOnDutyH, t.opDrivingH, t.opOvertimeH, t.note], (ms) => hhmm(ms), note)), `${t.pgDuty} ${month}`);
  return (
    <Screen title={t.opDutyTitle} refresh={() => { got.reload(); open.reload(); }}>
      <Hint>{t.opDutyLead}</Hint>
      {now.length > 0 && (
        <>
          <Head>{t.opOnDutyNow} ({t.n(now.length)})</Head>
          <Rows>{now.map((d, i) => (
            <Row key={d.id} first={!i} icon="clock-outline" title={d.name} chevron={false} sub={[`${t.opSince} ${t.at(d.in)}`, d.shift, d.driving && t.opDrivingNow].filter(Boolean).join(' · ')}
              right={<Btn small kind="plain" label={t.opCheckOut} onPress={() => setOut(d)} />} />
          ))}</Rows>
        </>
      )}
      <Picker label={t.opMonth} value={month} onChange={setMonth} options={lastMonths().map((m) => ({ value: m, label: monthName(t, m) }))} />
      <Loading got={got}>
        {drivers.length > 0 && <Stats items={[[t.opDrivers, t.n(sum.drivers)], [t.opOnDuty, t.span(sum.ms)], [t.opOvertime, t.span(sum.over)]]} />}
        {drivers.length > 0 && <Btn small kind="plain" icon="share-variant" label={t.opShareCsv} onPress={share} />}
        <List max={60} items={drivers} empty={`${t.opNobodyIn} ${monthName(t, month)}.`} row={(d, first) => (
          <Row key={d.id} first={first} icon="account" title={d.name} onPress={() => nav.push(DutyDriver, { id: d.id, month })}
            sub={[`${t.span(d.ms)} ${t.opOnDutyShort}`, `${t.n(d.days)} ${t.opDays}`, d.drove > 0 && `${t.span(d.drove)} ${t.opDriving}`, d.over ? `${t.span(d.over)} ${t.opOvertimeShort}` : null].filter(Boolean).join(' · ')}
            right={d.since ? <Pill tone="ok">{t.opSince} {t.clock(d.since)}</Pill> : d.forgot ? <Pill tone="warn">{t.n(d.forgot)} {t.opToCheck}</Pill> : null} />
        )} />
      </Loading>
      {out && <Confirm title={`${t.opCheckOut}: ${out.name}?`} text={t.opCheckOutNow} label={t.opCheckOut} kind="warn" work={() => api(`/admin/duty/${out.id}/out`, { method: 'POST' })} onClose={() => setOut(null)} onDone={() => { open.reload(); got.reload(); }} />}
    </Screen>
  );
}

/** One driver in one month: every check-in, and putting a time right. */
function DutyDriver({ id, month }) {
  const t = useWords(), place = usePlace(), got = useGet(dutyPath(month, place), { every: 60_000 }), dayName = useDayName(), [edit, setEdit] = useState(null);
  const d = got.data?.drivers?.find((x) => x.id === id);
  return (
    <Screen title={d?.name ?? t.pgDuty} refresh={got.reload}>
      <Loading got={got}>
        {!d ? <Card><Empty icon="clock-outline" title={t.opNoDuty} /></Card> : (
          <>
            <Stats items={[[t.opDays, t.n(d.days)], [t.opOnDuty, t.span(d.ms)], [t.opDriving, t.span(d.drove)], [t.opOvertime, d.over == null ? '—' : t.span(d.over)]]} />
            <Rows>{(d.list ?? []).map((x, i) => (
              <Row key={x.id} first={!i} title={[dayName(x.day), x.shift].filter(Boolean).join(', ')} onPress={() => setEdit(x)}
                sub={[`${t.at(x.in)} – ${x.out ? t.at(x.out) : t.now}`, t.span(x.ms), x.drove > 0 && `${t.span(x.drove)} ${t.opDriving}`, x.over > 0 && `${t.span(x.over)} ${t.opOvertimeShort}`, x.forgot ? t.opForgot : x.auto ? t.opAuto : null].filter(Boolean).join(' · ')}
                right={x.forgot ? <Pill tone="warn">{t.opGuess}</Pill> : null} />
            ))}</Rows>
            <Hint size={14}>{t.opTapToChange}</Hint>
          </>
        )}
      </Loading>
      {edit && <Change x={edit} name={d?.name} shifts={got.data?.shifts ?? []} onClose={() => setEdit(null)} onDone={got.reload} />}
    </Screen>
  );
}

/** Check-in and check-out as a day and a time; a time that was not touched stays exact to the second. */
function Change({ x, name, shifts, onClose, onDone }) {
  const t = useWords(), dayName = useDayName();
  const [f, setF] = useState({ inDay: dayKey(x.in), inTime: hhmm(x.in), outDay: x.out ? dayKey(x.out) : '', outTime: x.out ? hhmm(x.out) : '', shift: x.shift ?? null });
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const names = [...new Set([...shifts.map((s) => s.name), x.shift].filter(Boolean))];
  const outGiven = !!(f.outDay.trim() || f.outTime.trim());
  const times = () => ({ inAt: typedBack(asDay(f.inDay), fixTime(f.inTime), x.in), outAt: outGiven ? typedBack(asDay(f.outDay), fixTime(f.outTime), x.out) : null });
  const fault = () => {
    const first = faultOf([['date', f.inDay, true], ['time', f.inTime, true], ['date', f.outDay, !!x.out || outGiven], ['time', f.outTime, !!x.out || outGiven]]);
    if (first) return first;
    const { inAt, outAt } = times();
    return outAt != null && outAt <= inAt ? 'opOutAfterIn' : '';
  };
  const save = () => { const { inAt, outAt } = times(); return api(`/admin/duty/${x.id}`, { method: 'PATCH', body: { in_at: inAt, out_at: outAt, ...(f.shift !== (x.shift ?? null) && { shift: f.shift }) } }); };
  return (
    <FormSheet title={`${name ?? ''}, ${dayName(x.day)}`} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      <T w={600}>{t.opCheckedIn}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1.3 }}><DateField label={t.dateWord} value={f.inDay} onChangeText={set('inDay')} /></View><View style={{ flex: 1 }}><TimeField label={t.time} value={f.inTime} onChangeText={set('inTime')} /></View></View>
      <T w={600}>{t.opCheckedOut}</T>
      {!x.out && <Hint size={14}>{t.opEmptyStill}</Hint>}
      <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1.3 }}><DateField label={t.dateWord} value={f.outDay} onChangeText={set('outDay')} /></View><View style={{ flex: 1 }}><TimeField label={t.time} value={f.outTime} onChangeText={set('outTime')} /></View></View>
      {names.length > 0 && <Picker label={t.opShift} value={f.shift} none={t.none} onChange={set('shift')} options={names.map((n) => ({ value: n, label: n }))} />}
    </FormSheet>
  );
}
/** A typed day with Bangla or Hindi digits. */
const asDay = (text) => plainDigits(String(text ?? '')).trim();
/** '7.30' or '7:30' → '07:30'. */
const fixTime = (text) => { const m = minutesOf(text); return m == null ? text : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
