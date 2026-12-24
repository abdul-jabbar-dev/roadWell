// What the driver paid on the way, trip by trip: one button for each thing, one small form, and a picture of the receipt if they like.
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Card, Field, Foot, Head, Hint, Icon, Input, Rows, Row, Sheet, T, Tile, Tiles, Trouble, useOnce, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { api, sendPicture } from '../common/api.js';
import { plainDigits, troubleOf } from './words.js';
import { useGet } from './live.js';
import { PhotoPick, usePhoto } from '../common/photo.jsx';
import { Money } from './Parcels.jsx';

const KINDS = [['fuel', 'gas-station'], ['toll', 'boom-gate'], ['case', 'gavel'], ['maintenance', 'hammer-wrench'], ['other', 'dots-horizontal']];
const NONE = 'none'; // paid for the vehicle, on no trip

/** `trip`: the one that is driven now. It is shown first; one that ended today can still be chosen, for what was forgotten. */
export default function Costs({ trip }) {
  const t = useWords(), c = useColors(), { data: bills, reload } = useGet('/driver/bills', { on: trip });
  const [chosen, setChosen] = useState(null), [choosing, setChoosing] = useState(false), [kind, setKind] = useState(null), [sure, setSure] = useState(null), [error, setError] = useState(''); // sure: the entry whose ✕ was pressed once
  useEffect(() => { setChosen(null); }, [trip]);
  if (!bills) return null;
  const sum = (list) => list.reduce((n, x) => n + x.amount, 0);
  const choices = [...bills.trips.map((b) => ({ ...b, key: String(b.id), label: `${t.dayOf(b.startAt)} ${t.at(b.startAt)}`, sub: b.name ?? b.bus })), ...(bills.vehicle || bills.loose.length ? [{ key: NONE, id: null, label: t.noTripCost, lines: bills.loose, total: sum(bills.loose) }] : [])];
  const bill = choices.find((b) => b.key === chosen) ?? choices[0];
  if (!bill) return null;
  const remove = async (key) => {
    if (sure !== key) return setSure(key);
    setError('');
    try { await api(`/driver/costs/${key}`, { method: 'DELETE' }); } catch (e) { setError(troubleOf(e)); }
    setSure(null); reload();
  };
  const now = bill.id && bill.id === trip;
  return (
    <>
      <Head right={bill.total > 0 ? <T size={20} w={800}>{t.taka(bill.total)}</T> : null}>{t.costs}</Head>
      <Rows><Row first icon={bill.id ? 'road-variant' : 'bus-side'} title={now ? t.costsNow : bill.label} sub={now ? bill.label : bill.sub} chevron={false} right={choices.length > 1 ? <T size={15} w={600} c="accent">{t.change}</T> : null} onPress={choices.length > 1 ? () => setChoosing(true) : undefined} /></Rows>
      <Tiles>{KINDS.map(([k, icon]) => <Tile key={k} icon={icon} label={t[k]} onPress={() => setKind(k)} />)}</Tiles>
      {bill.lines.length > 0 ? <Card style={{ paddingVertical: 4, gap: 0 }}>{bill.lines.map((x, i) => (
        <View key={x.key} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
          <View style={{ flex: 1 }}><T w={600}>{t[x.kind] ?? x.kind}</T>{[x.litres != null && `${t.n(x.litres)} ${t.litre}`, x.note, x.photo && t.hasPhoto, !x.mine && t.byOffice].some(Boolean) && <Hint size={14}>{[x.litres != null && `${t.n(x.litres)} ${t.litre}`, x.note, x.photo && t.hasPhoto, !x.mine && t.byOffice].filter(Boolean).join(', ')}</Hint>}</View>
          <T size={17} w={800}>{t.taka(x.amount)}</T>
          {x.mine ? <Pressable accessibilityRole="button" accessibilityLabel={`${t.remove}: ${t[x.kind]}`} onPress={() => remove(x.key)} style={{ minWidth: 44, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: sure === x.key ? c.bad : 'transparent' }}>{sure === x.key ? <T size={15} w={600} c="onBad">{t.remove}</T> : <Icon name="delete-outline" c="muted" />}</Pressable> : <View style={{ width: 44 }} />}
        </View>))}</Card> : <Hint>{t.noCosts}</Hint>}
      <Trouble text={error} />
      {choosing && <Sheet title={t.costsOf} onClose={() => setChoosing(false)}><Rows>{choices.map((b, i) => <Row key={b.key} first={!i} title={b.id && b.id === trip ? `${t.costsNow}, ${b.label}` : b.label} sub={b.sub} chevron={false} right={b.key === bill.key ? <Icon name="check" c="accent" /> : b.total ? t.taka(b.total) : null} onPress={() => { setChosen(b.key); setSure(null); setChoosing(false); }} />)}</Rows></Sheet>}
      {kind && <Pay key={kind} kind={kind} trip={bill} onClose={() => { setKind(null); reload(); }} />}
    </>
  );
}

function Pay({ kind, trip, onClose }) {
  const t = useWords(), [f, setF] = useState({ amount: '', litres: '', odometer: '', note: '' }), [saved, setSaved] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false); // saved: the key, when only the picture is still to be sent
  const once = useOnce(() => Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('-')); // pressed again on a bad connection, it is still one entry
  const fuel = kind === 'fuel', ready = saved || (Number(f.amount) > 0 && (!fuel || Number(f.litres) > 0)), photo = usePhoto(setError);
  const digits = (k, dot) => ({ editable: !saved, onChangeText: (v) => { setError(''); setF({ ...f, [k]: plainDigits(v).replace(dot ? /[^\d.]/g : /\D/g, '') }); } });
  async function submit() {
    setBusy(true); setError('');
    let key = saved;
    try {
      key ??= (await api('/driver/costs', { method: 'POST', body: { kind, once, trip: trip.id, amount: Number(f.amount), ...(fuel ? { litres: Number(f.litres), odometer: f.odometer ? Number(f.odometer) : null } : { note: f.note.trim() }) } })).key;
      if (photo.uri) await sendPicture(`/driver/costs/${key}/photo`, photo.uri);
      onClose();
    } catch (e) { setSaved(key ?? null); setError(key ? 'photoLeft' : troubleOf(e)); setBusy(false); }
  }
  const amount = digits('amount');
  return (
    <Sheet title={t[kind]} lead={[trip.label, trip.sub].filter(Boolean).join(', ')} busy={busy} onClose={onClose} foot={<Foot error={error} back={saved ? t.withoutPhoto : undefined} onBack={onClose} busy={busy} disabled={!ready} label={saved ? t.sendPhoto : t.save} onPress={submit} />}>
      <View style={{ gap: 6 }}><T size={18} w={800}>{t.paid}</T><Money accessibilityLabel={t.paid} autoFocus value={f.amount} editable={amount.editable} onChange={amount.onChangeText} /></View>
      {fuel ? <><Field label={t.litres}><Input keyboardType="decimal-pad" maxLength={7} value={f.litres} {...digits('litres', true)} /></Field><Field label={t.odometer}><Input keyboardType="number-pad" maxLength={8} value={f.odometer} {...digits('odometer')} /></Field></>
        : <Field label={t.note}><Input value={f.note} maxLength={200} editable={!saved} onChangeText={(note) => setF({ ...f, note })} /></Field>}
      <PhotoPick of={photo} disabled={busy} />
    </Sheet>
  );
}
