// The plan: until when it runs, how many vehicles, what a month costs, how to pay, sending a receipt, and what was paid.
// Like web/src/Billing.jsx; only a company admin opens it. The service extends the plan when it has seen the receipt.
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Btn, Card, Head, Hint, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { sendPicture } from '../../common/api.js';
import { usePhoto, ServerPicture } from '../../common/photo.jsx';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { List, Loading, Screen, Stats, TextField, useAct } from '../kit.jsx';
import { BILL_STATE, METHOD, fill, reminderOf } from './company.sums.js';
import { NotHere, keyed } from './OrgParts.jsx';
import '../words/company.js';

export default function Billing() {
  const t = useWords(), place = usePlace(), company = place.can('company');
  const got = useGet(company ? '/admin/billing' : null), b = got.data;
  if (!company) return <NotHere title={t.pgBilling} />;
  const [tone, word] = BILL_STATE[b?.state] ?? ['done', null], note = reminderOf(b);
  const day = (ms) => (ms ? t.date(ms) : '—');
  return (
    <Screen title={t.pgBilling} refresh={got.reload}>
      <Loading got={got}>
        {note && <Card strong={b.state === 'expired'}><T w={600} c={b.state === 'expired' ? 'badFg' : 'text'}>{fill(t[note[0]], { day: day(note[1]), by: day(note[2]), n: t.n(b.daysLeft) })}</T></Card>}
        {word && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Hint>{t.coPlan}</Hint><Pill tone={tone}>{t[word]}</Pill></View>}
        <Stats items={[
          [b?.state === 'trial' || b?.state === 'paid' ? t.coRunsUntil : t.coEndedOn, day(b?.until ? b.until - 1 : null)],
          [t.coBusesInPlan, t.n(b?.maxBuses ?? 0)],
          [`${t.coPerMonth} (${t.n(b?.maxBuses ?? 0)} × ${t.taka(b?.pricePerBus ?? 0)})`, t.taka(b?.monthly ?? 0)],
        ]} />
        <Card>
          <Head>{t.coHowToPay}</Head>
          <T selectable>{b?.payTo ?? t.coPayContact}</T>
          <Hint>{t.coHowToPayMore}</Hint>
        </Card>
        <Receipt />
        <Head>{t.coPayments}</Head>
        <List items={b?.payments ?? []} max={24} empty={t.coNoPayments} row={(p, first) => (
          <Row key={p.id} first={first} icon="cash" title={t.taka(p.amount ?? 0)} chevron={false} right={day(p.at)}
            sub={[METHOD[p.method] ? (t[METHOD[p.method]] ?? METHOD[p.method]) : p.method, p.reference, p.from && p.until ? `${day(p.from)} – ${day(p.until - 1)}` : null, p.buses != null ? fill(t.coForBuses, { n: t.n(p.buses) }) : null].filter(Boolean).join(' · ')} />
        )} />
      </Loading>
    </Screen>
  );
}

/** A picture of the payment, with its transaction ID, and the receipts sent before. */
function Receipt() {
  const t = useWords(), act = useAct(), photo = usePhoto(act.setError), [ref, setRef] = useState(''), [sent, setSent] = useState(false), [look, setLook] = useState(null);
  const got = useGet('/files?kind=receipt'), list = Array.isArray(got.data) ? got.data : [];
  const send = () => act.run(async () => {
    setSent(false);
    const title = ref.trim();
    if (!title) throw keyed('coNeedRef');
    if (!photo.uri) throw keyed('coNeedPicture');
    await sendPicture(`/files/receipt/org?title=${encodeURIComponent(title.slice(0, 80))}`, photo.uri);
    setRef(''); setSent(true); got.reload();
  });
  return (
    <Card>
      <Head>{t.coSendReceipt}</Head>
      <Hint>{t.coSendReceiptMore}</Hint>
      <TextField label={t.coTransaction} value={ref} maxLength={80} autoCapitalize="characters" autoCorrect={false} onChangeText={(v) => { setSent(false); setRef(v); }} />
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
