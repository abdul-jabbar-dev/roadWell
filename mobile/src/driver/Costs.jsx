// What the driver paid on the way, trip by trip: one small button opens a form with the kind, the amount and a picture of the
// receipt if they like. A line of one's own is changed or deleted by tapping it. A finished trip's costs come from Me > history.
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { Btn, Card, Empty, Field, Foot, Head, Hint, Icon, Input, Page, Rows, Row, Sheet, T, Tile, Tiles, Trouble, useWords } from '../common/ui.jsx';
import { api, sendPicture } from '../common/api.js';
import { plainDigits, troubleOf } from './words.js';
import { useGet } from './live.js';
import { usePull } from '../common/person.jsx';
import { PhotoPick, usePhoto } from '../common/photo.jsx';
import { Money } from './Parcels.jsx';

const KINDS = [['fuel', 'gas-station'], ['toll', 'boom-gate'], ['case', 'gavel'], ['maintenance', 'hammer-wrench'], ['other', 'dots-horizontal']];
const NONE = 'none'; // paid for the vehicle, on no trip
const newOnce = () => Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('-');
const onlyDigits = (v, dot) => plainDigits(v).replace(dot ? /[^\d.]/g : /\D/g, '');

/** `trip`: the one that is driven now, chosen first. One that ended today can still be chosen, for what was forgotten. */
export default function Costs({ trip }) {
  const t = useWords(), { data: bills, reload } = useGet('/driver/bills', { on: trip });
  const [chosen, setChosen] = useState(null), [choosing, setChoosing] = useState(false), [adding, setAdding] = useState(false);
  useEffect(() => { setChosen(null); }, [trip]);
  if (!bills) return null;
  const sum = (list) => list.reduce((n, x) => n + x.amount, 0);
  const choices = [...bills.trips.map((b) => ({ ...b, key: String(b.id), label: `${t.dayOf(b.startAt)} ${t.at(b.startAt)}`, sub: b.name ?? b.bus })), ...(bills.vehicle || bills.loose.length ? [{ key: NONE, id: null, label: t.noTripCost, lines: bills.loose, total: sum(bills.loose) }] : [])];
  const bill = choices.find((b) => b.key === chosen) ?? choices.find((b) => b.id === trip) ?? choices[0];
  if (!bill) return null;
  const now = bill.id && bill.id === trip;
  return (
    <>
      <Head right={bill.total > 0 ? <T size={20} w={800}>{t.taka(bill.total)}</T> : null}>{t.costs}</Head>
      <Rows><Row first icon={bill.id ? 'road-variant' : 'bus-side'} title={now ? t.costsNow : bill.label} sub={now ? bill.label : bill.sub} chevron={false} right={choices.length > 1 ? <T size={15} w={600} c="accent">{t.change}</T> : null} onPress={choices.length > 1 ? () => setChoosing(true) : undefined} /></Rows>
      <Btn small kind="plain" icon="plus" label={t.addCost} onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start' }} />
      <Lines lines={bill.lines} onChanged={reload} />
      {choosing && <Sheet title={t.costsOf} onClose={() => setChoosing(false)}><Rows>{choices.map((b, i) => <Row key={b.key} first={!i} title={b.id && b.id === trip ? `${t.costsNow}, ${b.label}` : b.label} sub={b.sub} chevron={false} right={b.key === bill.key ? <Icon name="check" c="accent" /> : b.total ? t.taka(b.total) : null} onPress={() => { setChosen(b.key); setChoosing(false); }} />)}</Rows></Sheet>}
      {adding && <AddCost trip={bill} onClose={() => { setAdding(false); reload(); }} />}
    </>
  );
}

/** The bill of one of the driver's own trips, also one that is over: from Me > history. `trip`: its id. */
export function Bill({ trip, onBack }) {
  const t = useWords(), { data, error, reload } = useGet(`/driver/trips/${trip}/bill`, { lasting: false }), pull = usePull(reload), [adding, setAdding] = useState(false);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => s.remove(); }, [onBack]);
  const label = data ? `${t.dayOf(data.startAt)} ${t.at(data.startAt)}` : '', sub = data?.name ?? data?.bus ?? null, lines = data?.lines ?? [];
  return (
    <Page title={t.costs} onBack={onBack} refresh={pull}>
      {error && !data && <Trouble text={troubleOf(error)} />}
      {!data && !error && <Hint center>{t.wait}</Hint>}
      {data && <>
        <Card><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ flex: 1 }}><T size={17} w={800}>{label}</T>{sub ? <Hint>{sub}</Hint> : null}</View><T size={22} w={800}>{t.taka(data.total ?? 0)}</T></View></Card>
        {data.open ? <Btn small kind="plain" icon="plus" label={t.addCost} onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start' }} /> : <Hint>{t.costsClosed}</Hint>}
        {lines.length ? <Lines lines={lines} withDay onChanged={reload} /> : <Card><Empty icon="cash" title={t.noCosts} /></Card>}
      </>}
      {adding && data && <AddCost trip={{ id: data.id, label, sub }} onClose={() => { setAdding(false); reload(); }} />}
    </Page>
  );
}

/** Each line with its time, and when it was changed. One's own opens to be changed. `withDay`: an older trip, so the day too. */
function Lines({ lines, withDay, onChanged }) {
  const t = useWords(), [open, setOpen] = useState(null), when = (ms) => (withDay ? `${t.dayOf(ms)} ${t.at(ms)}` : t.at(ms));
  if (!lines.length) return <Hint>{t.noCosts}</Hint>;
  return (
    <>
      <Rows>{lines.map((x, i) => {
        const facts = [x.at && when(x.at), x.changedAt && `${t.changedAt} ${when(x.changedAt)}`, x.litres != null && `${t.n(x.litres)} ${t.litre}`, x.note, x.photo && t.hasPhoto, !x.mine && t.byOffice].filter(Boolean);
        return <Row key={x.key} first={!i} icon={(KINDS.find(([k]) => k === x.kind) ?? KINDS[4])[1]} title={t[x.kind] ?? x.kind} sub={facts.join(', ')} chevron={!!x.mine} right={<T size={17} w={800}>{t.taka(x.amount)}</T>} onPress={x.mine ? () => setOpen(x) : undefined} />;
      })}</Rows>
      {lines.some((x) => x.mine) && <Hint size={14}>{t.tapToChange}</Hint>}
      {open && <Change line={open} onClose={(changed) => { setOpen(null); if (changed) onChanged(); }} />}
    </>
  );
}

/** A new cost: what it was for, then how much. `trip`: { id, label, sub }; id null is the vehicle, on no trip. */
export function AddCost({ trip, onClose }) {
  const t = useWords(), [kind, setKind] = useState(null), [f, setF] = useState({ amount: '', litres: '', odometer: '', note: '' }), [saved, setSaved] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false); // saved: the key, when only the picture is still to be sent
  const once = useMemo(newOnce, [kind]); // pressed again on a bad connection, it is still one entry
  const fuel = kind === 'fuel', ready = saved || (kind && Number(f.amount) > 0 && (!fuel || Number(f.litres) > 0)), photo = usePhoto(setError);
  const digits = (k, dot) => ({ editable: !saved, onChangeText: (v) => { setError(''); setF({ ...f, [k]: onlyDigits(v, dot) }); } });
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
    <Sheet title={kind ? t[kind] : t.addCost} lead={[trip.label, trip.sub].filter(Boolean).join(', ')} busy={busy} onClose={onClose} foot={<Foot error={error} back={saved ? t.withoutPhoto : undefined} onBack={onClose} busy={busy} disabled={!ready} label={saved ? t.sendPhoto : t.save} onPress={submit} />}>
      <Field label={t.costKind}><Tiles>{KINDS.map(([k, icon]) => <Tile key={k} icon={icon} label={t[k]} on={kind === k} onPress={saved ? undefined : () => { setError(''); setKind(k); }} />)}</Tiles></Field>
      {kind && <>
        <View style={{ gap: 6 }}><T size={18} w={800}>{t.paid}</T><Money accessibilityLabel={t.paid} autoFocus value={f.amount} editable={amount.editable} onChange={amount.onChangeText} /></View>
        {fuel ? <><Field label={t.litres}><Input keyboardType="decimal-pad" maxLength={7} value={f.litres} {...digits('litres', true)} /></Field><Field label={t.odometer}><Input keyboardType="number-pad" maxLength={8} value={f.odometer} {...digits('odometer')} /></Field></>
          : <Field label={t.note}><Input value={f.note} maxLength={200} editable={!saved} onChangeText={(note) => setF({ ...f, note })} /></Field>}
        <PhotoPick of={photo} disabled={busy} />
      </>}
    </Sheet>
  );
}

/** One's own line, changed afterwards (the server keeps the time of the change), or deleted after a second press. */
function Change({ line, onClose }) {
  const t = useWords(), fuel = line.kind === 'fuel', [f, setF] = useState({ amount: String(line.amount ?? ''), litres: line.litres != null ? String(line.litres) : '', note: line.note ?? '' }), [sure, setSure] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const ready = f.amount !== '' && (fuel ? Number(f.litres) > 0 : Number(f.amount) > 0);
  const digits = (k, dot) => (v) => { setError(''); setSure(false); setF({ ...f, [k]: onlyDigits(v, dot) }); };
  const attempt = async (work) => { setBusy(true); setError(''); try { await work(); onClose(true); } catch (e) { setError(troubleOf(e)); setBusy(false); } };
  const save = () => attempt(() => api(`/driver/costs/${line.key}`, { method: 'PATCH', body: { amount: Number(f.amount), ...(fuel ? { litres: Number(f.litres) } : { note: f.note.trim() }) } }));
  const remove = () => (sure ? attempt(() => api(`/driver/costs/${line.key}`, { method: 'DELETE' })) : setSure(true));
  return (
    <Sheet title={`${t.changeCost}: ${t[line.kind] ?? line.kind}`} busy={busy} onClose={() => onClose(false)} foot={<Foot error={error} onBack={() => onClose(false)} busy={busy} disabled={!ready} label={t.save} onPress={save} />}>
      <View style={{ gap: 6 }}><T size={18} w={800}>{t.paid}</T><Money accessibilityLabel={t.paid} value={f.amount} editable={!busy} onChange={digits('amount')} /></View>
      {fuel ? <Field label={t.litres}><Input keyboardType="decimal-pad" maxLength={7} value={f.litres} onChangeText={digits('litres', true)} /></Field>
        : <Field label={t.note}><Input value={f.note} maxLength={200} onChangeText={(note) => setF({ ...f, note })} /></Field>}
      <Btn small kind={sure ? 'stop' : 'bad'} icon="delete-outline" label={t.remove} disabled={busy} onPress={remove} style={{ alignSelf: 'flex-start' }} />
    </Sheet>
  );
}
