// The plan: until when it runs, how many vehicles, what each plan would cost, how to pay, sending a receipt, and what was paid.
// Like web/src/Billing.jsx; only a company admin opens it. The service extends the plan when it has seen the receipt.
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Btn, Card, Head, Hint, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { sendPicture } from '../../common/api.js';
import { troubleOf } from '../../common/words.js';
import { usePhoto, ServerPicture } from '../../common/photo.jsx';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Line_, List, Loading, NumberField, Picker, Screen, Stats, useAct, TextField } from '../kit.jsx';
import { BILL_LINE, BILL_STATE, METHOD, NO_PRICE, PLAN_WORD, fill, reminderOf, wishOf } from './company.sums.js';
import { NotHere, keyed } from './OrgParts.jsx';
import VehiclePlaces from './VehiclePlaces.jsx';
import '../words/company.js';

export default function Billing() {
  const t = useWords(), place = usePlace(), company = place.can('company'), [picked, setPicked] = useState(null);
  const got = useGet(company ? '/admin/billing' : null), b = got.data;
  if (!company) return <NotHere title={t.pgBilling} />;
  const [tone, word] = BILL_STATE[b?.state] ?? ['done', null], note = reminderOf(b);
  const day = (ms) => (ms ? t.date(ms) : '—');
  return (
    <Screen title={t.pgBilling} refresh={got.reload}>
      <Loading got={got}>
        {note && <Card strong={b.state === 'expired'}><T w={600} c={b.state === 'expired' ? 'badFg' : 'text'}>{fill(t[note[0]], { day: day(note[1]), by: day(note[2]), n: t.n(b.daysLeft) })}</T></Card>}
        {word && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Hint>{t.coPlan}</Hint><Pill tone={tone}>{t[word]}</Pill>{b.plan && <Hint>{fill(t.coPlDays, { plan: t[PLAN_WORD[b.plan]], n: t.n(b.days) })}</Hint>}</View>}
        {b?.trialDaysLeft > 0 && <Card><T w={600}>{fill(t.coTrialThen, { n: t.n(b.trialDaysLeft), d: t.n(b.boughtDays) })}</T></Card>}
        <Stats items={[
          [b?.state === 'trial' || b?.state === 'paid' ? t.coRunsUntil : t.coEndedOn, b?.until && (b.until + 6 * 3_600_000) % 86_400_000 !== 0 ? /* not a midnight of Dhaka: say the hour */ t.at(b.until) : day(b?.until ? b.until - 1 : null)],
          [t.coBusesInPlan, b?.plan === 'enterprise' ? t.coNoLimit : t.n(b?.maxBuses ?? 0)],
        ]} />
        {b?.plans && <Cost b={b} onPick={setPicked} />}
        {b?.tripOverrunHours && <Card>
          <Head>{t.coDayRules}</Head>
          {[t.coDayRule1, t.coDayRule2, t.coDayRule3].map((r) => <Hint key={r}>{fill(r, { n: t.n(b.tripOverrunHours) })}</Hint>)}
        </Card>}
        <Card>
          <Head>{t.coHowToPay}</Head>
          <T selectable>{b?.payTo ?? t.coPayContact}</T>
          <Hint>{t.coHowToPayMore}</Hint>
        </Card>
        <Receipt payTo={b?.payTo} picked={picked} />
        <Head>{t.coPayments}</Head>
        <List items={b?.payments ?? []} max={24} empty={t.coNoPayments} row={(p, first) => (
          <Row key={p.id} first={first} icon="cash" title={t.taka(p.amount ?? 0)} chevron={false} right={day(p.at)}
            sub={[METHOD[p.method] ? (t[METHOD[p.method]] ?? METHOD[p.method]) : p.method, p.reference, p.from && p.until ? `${day(p.from)} – ${day(p.until - 1)}` : null, p.buses != null ? `${p.kind === 'add' ? '+' : ''}${fill(t.coForBuses, { n: t.n(p.buses) })}` : null, p.plan ? t[PLAN_WORD[p.plan]] : null].filter(Boolean).join(' · ')} />
        )} />
      </Loading>
    </Screen>
  );
}

/** Choose a plan and see its price. The server works it out, so nothing here can be wrong or old. */
function Cost({ b, onPick }) {
  const t = useWords(), [kind, setKind] = useState('monthly'), [days, setDays] = useState('7'), [buses, setBuses] = useState(String(b.maxBuses)), [more, setMore] = useState('1');
  const big = kind === 'enterprise', adding = kind === 'add', plan = b.plans[adding ? b.plan : kind], wish = big ? null : wishOf(kind, days, adding ? more : buses);
  const [asked, setAsked] = useState(wish), got = useGet(asked && `/admin/billing/quote?${asked}`, { lasting: false }), q = wish && asked === wish && !got.error ? got.data : null;
  useEffect(() => { const clock = setTimeout(() => setAsked(wish), 400); return () => clearTimeout(clock); }, [wish]); // not for each key
  // What is chosen goes along with the receipt.
  useEffect(() => {
    const n = Number(adding ? more : buses);
    onPick(Number.isInteger(n) && n > 0 ? (adding ? { kind, buses: n } : { plan: kind, buses: n, ...(kind !== 'monthly' && Number(days) > 0 && { days: Number(days) }) }) : null);
  }, [kind, days, buses, more]); // eslint-disable-line react-hooks/exhaustive-deps
  const rates = plan.rates?.map((r, i, all) => (all.length > 1 ? fill(t.coRateRange, { price: t.taka(r.price), from: t.n(i ? all[i - 1].upTo + 1 : plan.minDays), to: t.n(r.upTo) }) : t.taka(r.price))).join(', ');
  const rule = adding ? t.coRateAdd : fill(t[{ daily: 'coRateDaily', monthly: 'coRateMonthly', enterprise: 'coRateBig' }[kind]], { rates, max: t.n(plan.maxBuses ?? 0), n: t.n(plan.oneBranchUnder ?? (big ? plan.minBuses : plan.maxDays)) });
  const kinds = [...Object.keys(b.plans), ...(b.state === 'paid' && b.plan ? ['add'] : [])];
  const tooFew = !!wish && asked === wish && got.error?.code === 'too_few_buses';
  return (
    <>
    <Card>
      <Head>{t.coCost}</Head>
      <Picker label={t.coPlan} value={kind} onChange={setKind} options={kinds.map((k) => ({ value: k, label: t[PLAN_WORD[k]] }))} />
      <Hint>{rule}</Hint>
      {kind === 'daily' && <NumberField label={t.coCostDays} value={days} onChangeText={setDays} maxLength={3} />}
      {!big && <NumberField label={adding ? t.coCostMore : t.coCostBuses} value={adding ? more : buses} onChangeText={adding ? setMore : setBuses} maxLength={4} />}
      {wish && asked === wish && <Trouble text={got.error && (t[NO_PRICE[got.error.code]] ?? t.say(troubleOf(got.error)))} />}
      {q?.lines?.map((l, i) => <Line_ key={l.kind} first={!i} label={fill(t[BILL_LINE[l.kind]] ?? l.kind, { buses: t.n(l.buses ?? 0), days: t.n(l.days ?? 0), price: t.taka(l.price ?? 0) })} value={t.taka(l.amount)} />)}
      {q?.amount != null && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T w={700}>{t.coToPay}</T><T w={700}>{t.taka(q.amount)}</T></View>}
    </Card>
    {tooFew && <VehiclePlaces onDone={got.reload} />}
    </>
  );
}

/** A picture of the payment, with its transaction ID, and the receipts sent before. */
function Receipt({ payTo, picked }) {
  const t = useWords(), act = useAct(), photo = usePhoto(act.setError), [ref, setRef] = useState(''), [sent, setSent] = useState(false), [look, setLook] = useState(null);
  const got = useGet('/files?kind=receipt'), list = Array.isArray(got.data) ? got.data : [];
  const send = () => act.run(async () => {
    setSent(false);
    const title = ref.trim();
    if (!title) throw keyed('coNeedRef');
    if (!photo.uri) throw keyed('coNeedPicture');
    await sendPicture(`/files/receipt/org?${new URLSearchParams({ title: title.slice(0, 80), ...picked })}`, photo.uri);
    setRef(''); setSent(true); got.reload();
  });
  return (
    <Card>
      <Head>{t.coSendReceipt}</Head>
      <Hint>{t.coSendReceiptMore}</Hint>
      {picked && <T w={600}>{fill(t.coPayingFor, { what: [picked.kind === 'add' ? t.coPlAdd : t[PLAN_WORD[picked.plan]], fill(t.coForBuses, { n: t.n(picked.buses) }), picked.days && fill(t.coPlDays, { plan: '', n: t.n(picked.days) }).replace(/^, /, '')].filter(Boolean).join(' · ') })}</T>}
      <TextField label={t.coTransaction} value={ref} maxLength={80} autoCapitalize="characters" autoCorrect={false} onChangeText={(v) => { setSent(false); setRef(v); }} />
      {!!payTo && <Hint>{fill(t.coPayConfirm, { to: payTo })}</Hint>}
      {photo.uri && <Image source={{ uri: photo.uri }} resizeMode="contain" accessibilityLabel={t.coReceipt} style={{ height: 170, borderRadius: 10 }} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind="plain" icon="camera" label={t.camera} disabled={act.busy} onPress={() => photo.take('camera')} style={{ flex: 1 }} />
        <Btn small kind="plain" icon="image-outline" label={t.gallery} disabled={act.busy} onPress={() => photo.take('gallery')} style={{ flex: 1 }} />
      </View>
      <Trouble text={act.error} />
      {sent && <T w={600} c="okFg">{t.coReceiptSent}</T>}
      <Btn icon="cloud-upload-outline" label={t.coSendIt} busy={act.busy} onPress={send} />
      {list.length > 0 && <>
        <Hint>{t.coSentBefore}</Hint>
        <Rows>{list.slice(0, 20).map((f, i) => (
          <Row key={f.id} first={!i} icon="image-outline" title={f.title || '—'} sub={`${t.date(f.at)} · ${t.n(Math.ceil((f.size ?? 0) / 1000))} KB${f.type === 'application/pdf' ? ' · PDF' : ''}`}
            onPress={String(f.type ?? '').startsWith('image/') ? () => setLook(f) : undefined} />
        ))}</Rows>
      </>}
      {look && <Sheet title={look.title || t.coReceipt} onClose={() => setLook(null)}><ServerPicture path={`/files/${look.id}`} resizeMode="contain" accessibilityLabel={look.title} style={{ height: 420 }} /></Sheet>}
    </Card>
  );
}
