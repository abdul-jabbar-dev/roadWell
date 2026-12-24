// Driver duty for the whole organization: on or off, its shifts, and the usual check-out for a driver who forgot.
// Like DutySettings of web/src/Duty.jsx. Turning it on asks for the usual check-out first; turning it off checks out who is
// still on duty first, or the server refuses.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Head, Hint, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { Confirm, Loading, NumberField, Screen, TextField, TimeField, Toggle, useAct } from '../kit.jsx';
import { dayStartOf, dayKey, minutesOf, numberOf } from '../sums.js';
import { checkoutOf, fill, hhmm, shiftFault } from './company.sums.js';
import { keyed, patchOrg } from './OrgParts.jsx';
import '../words/company.js';

const at = (t, time) => t.at(dayStartOf(dayKey()) + (minutesOf(time) ?? 0) * 60_000);
const outText = (t, c) => (c?.kind === 'time' ? fill(t.coOutAt, { at: at(t, c.at) }) : c?.kind === 'hours' ? fill(t.coOutHours, { n: t.n(c.hours) }) : t.coOutNone);

export default function OrgDuty() {
  const t = useWords(), got = useGet('/admin/org'), duty = got.data?.duty, act = useAct();
  const [setup, setSetup] = useState(false), [still, setStill] = useState(null), [ask, setAsk] = useState(null);
  const [s, setS] = useState({ name: '', from: '', to: '' }), add = useAct();
  const save = async (next) => { await patchOrg({ duty: { on: duty.on, shifts: duty.shifts ?? [], checkout: duty.checkout ?? null, ...next } }); got.reload(); };
  const turn = (on) => act.run(async () => {
    if (on) { setSetup(true); return; }
    const open = (await api('/admin/duty/open').catch(() => ({ list: [] })))?.list ?? [];
    if (open.length) { setStill(open); return; }
    await save({ on: false });
  });
  const addShift = () => add.run(async () => {
    const shift = { name: s.name.trim(), from: hhmm(minutesOf(s.from)), to: hhmm(minutesOf(s.to)) };
    const fault = shiftFault(shift, duty.shifts ?? []);
    if (fault) throw keyed(fault);
    await save({ shifts: [...(duty.shifts ?? []), shift] });
    setS({ name: '', from: '', to: '' });
  });
  const shifts = duty?.shifts ?? [];
  return (
    <Screen title={t.coSetDuty} refresh={got.reload}>
      <Loading got={got}>
        {!duty ? <Hint>{t.coNoDuty}</Hint> : <>
          <Card>
            <Head>{t.coDutyHead}</Head>
            <Hint>{t.coDutyMore}</Hint>
            <Toggle label={t.coDutyOn} value={!!duty.on} disabled={act.busy} onChange={turn} />
            <Trouble text={act.error} />
          </Card>
          {duty.on && <>
            <Head>{t.coDutyShifts}</Head>
            {!shifts.length && <Hint>{t.coDutyNoShift}</Hint>}
            {shifts.length > 0 && <Rows>{shifts.map((x, i) => (
              <Row key={x.name} first={!i} icon="clock-outline" title={x.name} chevron={false}
                sub={`${at(t, x.from)} – ${at(t, x.to)}${x.to < x.from ? ` (${t.coNextDay})` : ''}`}
                right={<Btn small kind="quiet" icon="delete-outline" accessibilityLabel={`${t.remove}: ${x.name}`} onPress={() => setAsk(x)} />} />
            ))}</Rows>}
            {shifts.length > 0 && <Hint size={14}>{t.coDutyShiftHow}</Hint>}
            <Card>
              <TextField label={t.name} value={s.name} placeholder={t.coShiftExample} maxLength={40} onChangeText={(v) => setS({ ...s, name: v })} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><TimeField label={t.from} value={s.from} onChangeText={(v) => setS({ ...s, from: v })} /></View>
                <View style={{ flex: 1 }}><TimeField label={t.to} value={s.to} onChangeText={(v) => setS({ ...s, to: v })} /></View>
              </View>
              <Trouble text={add.error} />
              <Btn small icon="plus" label={t.coAddShift} busy={add.busy} onPress={addShift} />
            </Card>
            <Head>{t.coUsualOut}</Head>
            <Hint>{t.coUsualOutMore}</Hint>
            <Card><CheckoutForm value={duty.checkout} label={t.save} onSave={(checkout) => save({ checkout })} /></Card>
          </>}
        </>}
      </Loading>
      {setup && duty && (
        <Sheet title={t.coDutyTurnOn} lead={t.coDutyTurnOnMore} onClose={() => setSetup(false)}>
          <CheckoutForm value={duty.checkout} label={t.coTurnOn} onSave={async (checkout) => { await save({ on: true, checkout }); setSetup(false); }} />
        </Sheet>
      )}
      {still && <StillOnDuty list={still} onClose={() => setStill(null)} turnOff={() => save({ on: false })} />}
      {ask && <Confirm title={`${t.remove}: ${ask.name}`} text={t.removeSure} label={t.remove} work={() => save({ shifts: shifts.filter((y) => y.name !== ask.name) })} onClose={() => setAsk(null)} />}
    </Screen>
  );
}

/** The usual check-out: at a time of day, so many hours after the check-in, or none (the office writes it in). */
export function CheckoutForm({ value, label, onSave }) {
  const t = useWords(), act = useAct();
  const [kind, setKind] = useState(value?.kind ?? 'time'), [time, setTime] = useState(value?.at ?? '18:00'), [hours, setHours] = useState(String(value?.hours ?? 9));
  const go = () => act.run(async () => {
    const c = checkoutOf(kind, hhmm(minutesOf(time)), numberOf(hours));
    if (c === undefined) throw keyed(kind === 'time' ? 'badTime' : 'coBadHours');
    await onSave(c);
  });
  return (
    <View style={{ gap: 10 }}>
      <Hint size={14}>{t.coNowIs}: {outText(t, value)}</Hint>
      <Choice value={kind} onChange={setKind} options={[['time', t.coOutKindTime], ['hours', t.coOutKindHours], ['none', t.coOutKindNone]]} />
      {kind === 'time' && <TimeField label={t.coOutTime} value={time} onChangeText={setTime} />}
      {kind === 'hours' && <NumberField label={t.coOutHoursLabel} value={hours} onChangeText={setHours} hint={t.coHoursHint} />}
      {kind === 'none' && <Hint>{t.coOutNoneMore}</Hint>}
      <Trouble text={act.error} />
      <Btn small label={label} busy={act.busy} onPress={go} />
    </View>
  );
}

/** Who is still on duty while the office turns duty off: check out one by one, or all of them and turn it off. */
function StillOnDuty({ list, onClose, turnOff }) {
  const t = useWords(), act = useAct(), [rows, setRows] = useState(list);
  const out = async (d) => { await api(`/admin/duty/${d.id}/out`, { method: 'POST' }); setRows((r) => r.filter((x) => x.id !== d.id)); };
  const all = () => act.run(async () => { for (const d of rows) await out(d); await turnOff(); onClose(); });
  const left = rows.length, foreign = rows.some((d) => d.mine === false);
  return (
    <Sheet title={left ? fill(t.coStillOn, { n: t.n(left) }) : t.coNobodyOn} lead={left ? t.coStillOnMore : t.coMayTurnOff} busy={act.busy} onClose={onClose}
      foot={<><Trouble text={act.error} /><View style={{ flexDirection: 'row', gap: 10 }}><Btn kind="plain" label={t.coKeepOn} disabled={act.busy} onPress={onClose} style={{ flex: 1 }} /><Btn kind="stop" label={left ? t.coOutAllOff : t.coTurnOff} busy={act.busy} disabled={foreign} onPress={all} style={{ flex: 1.6 }} /></View></>}>
      {rows.map((d) => (
        <Card key={d.id}>
          <T size={17} w={600}>{d.name}</T>
          <Hint>{fill(t.coSince, { at: t.at(d.in) })}{d.shift ? `, ${d.shift}` : ''}</Hint>
          {d.driving && <Pill tone="warn">{t.coOnTripNow}</Pill>}
          {d.mine !== false && <Btn small kind="plain" label={t.coCheckOut} disabled={act.busy} onPress={() => act.run(() => out(d))} />}
        </Card>
      ))}
    </Sheet>
  );
}
