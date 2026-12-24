// A trip with parcels: one card for each, the goods to count, and one small form to hand it over.
import { useState } from 'react';
import { Linking, Pressable, Vibration, View } from 'react-native';
import { Btn, Card, Empty, Field, Foot, Head, Hint, Icon, Input, Pill, Sheet, T, Tile, Tiles, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { api, sendPicture } from '../common/api.js';
import { plainDigits, troubleOf } from './words.js';
import { useCount } from './parcels.js';
import { same } from './sums.js';
import { PhotoPick, ServerPicture, usePhoto } from '../common/photo.jsx';
import { useLive } from './live.js';

// The office reads the reason in English; the driver sees a picture and their own words.
const REASONS = [['nobodyHome', 'door-closed', 'Nobody home'], ['noAnswer', 'phone-missed', 'Phone not answered'], ['noAddress', 'map-marker-question-outline', 'Address not found'], ['refused', 'hand-back-left-outline', 'Receiver refused']];

export default function Parcels({ mine, stops, next }) {
  const t = useWords(), c = useColors(), { left, failed, done, cash, settle, reload } = mine;
  const [open, setOpen] = useState(null), [giving, setGiving] = useState(null), [counting, setCounting] = useState(null); // open: at first the one on top
  const shown = left.some((p) => p.id === open) || failed.some((p) => p.id === open) ? open : left[0]?.id, total = left.length + failed.length + done;
  const card = (p) => <Parcel key={p.id} p={p} open={p.id === shown} onOpen={() => setOpen(p.id)} onGive={() => setGiving(p)} onCount={() => setCounting(p)} stop={stops.find((s) => same(s.name, p.dropoff))} near={!!next && same(next.name, p.dropoff)} settle={settle} />;
  return (
    <>
      {cash > 0 && <Card style={{ backgroundColor: c.note, borderColor: c.noteLine, flexDirection: 'row', alignItems: 'center' }}><Icon name="cash" size={28} /><View style={{ flex: 1 }}><T w={600}>{t.cash}</T><Hint size={14}>{t.cashMore}</Hint></View><T size={24} w={800}>{t.taka(cash)}</T></Card>}
      {total > 0 && <View style={{ gap: 6 }}><T w={600}>{t.n(done)} / {t.n(total)} {t.delivered}</T><View style={{ height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden' }}><View style={{ height: 8, width: `${(done / total) * 100}%`, backgroundColor: c.dark ? c.okFg : c.ok }} /></View></View>}
      {!total && <Card><Empty icon="package-variant-closed" title={t.noParcels} more={t.noParcelsMore} /></Card>}
      {total > 0 && !left.length && !failed.length && <Card><Empty good icon="check-circle" title={t.allDone} /></Card>}
      {left.map(card)}
      {failed.length > 0 && <Head>{t.failedOnes}</Head>}
      {failed.map(card)}
      {counting && <CountGoods key={`c${counting.id}`} p={counting} onClose={() => setCounting(null)} onDone={() => { settle(counting.id, {}); setCounting(null); reload(); }} />}
      {giving && <Give key={`g${giving.id}`} p={giving} onClose={() => { setGiving(null); reload(); }} onDone={(taken) => { Vibration.vibrate(150); settle(giving.id, { status: 'delivered', cashTaken: taken }); setGiving(null); }} />}
    </>
  );
}

function Parcel({ p, open, onOpen, onGive, onCount, stop, near, settle }) {
  const t = useWords(), c = useColors();
  const [asking, setAsking] = useState(false), [other, setOther] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const fail = async (reason) => {
    setBusy(true); setError('');
    try { await api(`/driver/parcels/${p.id}/failed`, { method: 'POST', body: { reason } }); setAsking(false); setOther(null); settle(p.id, { status: 'failed', note: reason }); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  if (!open) return (
    <Pressable accessibilityRole="button" onPress={onOpen} android_ripple={{ color: c.ripple }} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 8, overflow: 'hidden' }}>
      <View style={{ flex: 1 }}><T size={17} w={600}>{p.dropoff}</T><Hint size={14} numberOfLines={1}>#{p.id} {p.item}</Hint></View>{p.cod > 0 && <T w={800}>{t.taka(p.cod)}</T>}<Icon name="chevron-right" c="muted" />
    </Pressable>
  );
  const known = REASONS.find((r) => r[2] === p.note), toCount = p.items.length > 0 && !p.loadedAt; // first what gets on, then what is handed over
  // A stop of the trip has a point on the map; any other address is searched for as it is written.
  const way = () => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop ? `${stop.lat},${stop.lng}` : p.dropoff)}`).catch(() => {});
  return (
    <Card strong>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><Hint style={{ flex: 1 }}>#{p.id} {p.item}, {t.n(p.weightKg)} {t.kg}</Hint>{near && <Pill tone="warn">{t.nearNext}</Pill>}</View>
      <T size={22} w={800}>{p.dropoff}</T>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="account" c="muted" /><T>{p.receiverName}</T></View>
      {toCount && <T>{t.pickUp}: <T w={600}>{p.pickup}</T></T>}
      {p.items.length > 0 && <View>{p.items.map((i) => <Goods key={i.id} parcel={p.id} item={i} right={<T w={600}>{t.amount(i.loaded ?? i.qty, i.unit)}</T>}>{i.loaded != null && <Gap n={i.loaded} of={i.qty} unit={i.unit} />}</Goods>)}</View>}
      {(p.cod > 0 || p.needsCode) && <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>{p.cod > 0 && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Icon name="cash" /><T size={18} w={800}>{t.lang === 'en' ? `${t.take} ${t.taka(p.cod)}` : `${t.taka(p.cod)} ${t.take}`}</T></View>}{p.needsCode && <Icon name="key-variant" />}</View>}
      {p.status === 'failed' && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.note, borderRadius: 10, padding: 10 }}><Icon name={known?.[1] ?? 'alert'} /><T style={{ flex: 1 }}>{known ? t[known[0]] : p.note}</T></View>}
      {p.locked && <Trouble text="locked" />}
      <View style={{ flexDirection: 'row', gap: 8 }}>{p.receiverPhone && <Btn small kind="plain" icon="phone" label={t.call} onPress={() => Linking.openURL(`tel:${p.receiverPhone.replace(/[^\d+]/g, '')}`).catch(() => {})} style={{ flex: 1 }} />}<Btn small kind="plain" icon="directions" label={t.directions} onPress={way} style={{ flex: 1 }} /></View>
      {asking ? <View style={{ gap: 10 }}>
        <T size={18} w={800}>{t.why}</T>
        {[REASONS.slice(0, 2), REASONS.slice(2)].map((two, i) => <Tiles key={i}>{two.map(([k, icon, text]) => <Tile key={k} icon={icon} label={t[k]} busy={busy} onPress={() => fail(text)} />)}</Tiles>)}
        {other == null ? <Btn small kind="quiet" label={t.otherReason} onPress={() => setOther('')} />
          : <View style={{ gap: 8 }}><Input accessibilityLabel={t.otherReason} placeholder={t.otherReason} value={other} maxLength={200} autoFocus onChangeText={setOther} /><Btn small label={t.send} busy={busy} disabled={!other.trim()} onPress={() => fail(other.trim())} /></View>}
        <Btn small kind="plain" label={t.back} onPress={() => setAsking(false)} />
      </View> : <>
        {toCount ? <Btn label={t.countGoods} onPress={onCount} /> : !p.locked && <Btn label={t.give} onPress={onGive} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {p.items.length > 0 && !toCount && <Btn small kind="quiet" label={t.countAgain} onPress={onCount} style={{ flex: 1 }} />}
          {p.status !== 'failed' && <Btn small kind="quiet" label={t.problem} onPress={() => setAsking(true)} style={{ flex: 1 }} />}
        </View>
      </>}
      <Trouble text={error} />
    </Card>
  );
}

/** '2 cartons less', or nothing. */
function Gap({ n, of, unit }) { const t = useWords(); return n === of ? null : <T size={14} w={600} c="badFg">{t.amount(Math.abs(n - of), unit)} {n < of ? t.fewer : t.extra}</T>; }
function Goods({ parcel, item, right, children }) {
  const c = useColors(), [big, setBig] = useState(false), path = item.photo && `/driver/parcels/${parcel}/pictures/${item.photo}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: c.line }}>
      {path && <Pressable accessibilityRole="imagebutton" accessibilityLabel={item.name} onPress={() => setBig(true)}><ServerPicture path={path} style={{ width: 48, height: 48, borderRadius: 8 }} /></Pressable>}
      <View style={{ flex: 1 }}><T>{item.name}</T>{children}</View>{right}
      {big && <Sheet title={item.name} onClose={() => setBig(false)}><ServerPicture path={path} resizeMode="contain" style={{ width: '100%', height: 380 }} /></Sheet>}
    </View>
  );
}
function CountLines({ p, count, disabled }) {
  const t = useWords(), c = useColors(), round = { width: 46, height: 46, borderRadius: 10, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' };
  return (
    <View>{p.items.map((i) => {
      const text = count.n[i.id], now = Number(text) || 0, want = count.want(i), dot = i.unit === 'kg' || !Number.isInteger(i.qty), off = text !== '' && now !== want;
      const step = (by) => count.set(i.id, String(Math.max(0, Math.round((now + by) * 10) / 10)));
      return (
        <Goods key={i.id} parcel={p.id} item={i} right={
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${i.name}: ${t.oneLess}`} disabled={disabled || now <= 0} onPress={() => step(-1)} style={round}><Icon name="minus" c={now <= 0 ? 'muted' : 'text'} /></Pressable>
            <Input accessibilityLabel={i.name} keyboardType={dot ? 'decimal-pad' : 'number-pad'} maxLength={7} editable={!disabled} value={dot || text === '' ? text : t.n(text)} selectTextOnFocus onChangeText={(v) => count.set(i.id, plainDigits(v).replace(dot ? /[^\d.]/g : /\D/g, ''))} style={{ width: 66, minHeight: 46, height: 46, paddingHorizontal: 4, paddingVertical: 2, textAlign: 'center', ...(off && { borderColor: c.dark ? c.badFg : c.bad }) }} />
            <Pressable accessibilityRole="button" accessibilityLabel={`${i.name}: ${t.oneMore}`} disabled={disabled} onPress={() => step(1)} style={round}><Icon name="plus" /></Pressable>
          </View>}>
          <Hint size={14}>{t.amount(want, i.unit)}</Hint>{text !== '' && <Gap n={now} of={want} unit={i.unit} />}
        </Goods>
      );
    })}</View>
  );
}
/** Only when a count differs: what happened, in words or in a picture. */
const Happened = ({ note, setNote, photo, disabled }) => { const t = useWords(); return <><Field label={t.whatHappened}><Input value={note} maxLength={200} editable={!disabled} onChangeText={setNote} /></Field><PhotoPick of={photo} /></>; };

function CountGoods({ p, onClose, onDone }) {
  const t = useWords(), count = useCount(p.items, 'loaded'), [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), photo = usePhoto(setError); // saved: only the picture is still to be sent
  async function submit() {
    setBusy(true); setError('');
    let safe = saved;
    try {
      if (!safe) { await api(`/driver/parcels/${p.id}/count`, { method: 'POST', body: { items: count.list(), note: count.off ? note.trim() : '' } }); safe = true; }
      if (count.off && photo.uri) await sendPicture(`/driver/parcels/${p.id}/photo/load`, photo.uri);
      onDone();
    } catch (e) { setSaved(safe); setError(safe ? 'countPhotoLeft' : troubleOf(e)); setBusy(false); }
  }
  return (
    <Sheet title={t.countGoods} lead={`#${p.id} ${p.item}`} busy={busy} onClose={saved ? onDone : onClose}
      foot={<Foot error={error} back={saved ? t.withoutPhoto : undefined} onBack={saved ? onDone : onClose} busy={busy} disabled={!count.ready} kind={count.off ? 'warn' : 'go'} label={saved ? t.sendPhoto : count.off ? t.saveOff : t.allRight} onPress={submit} />}>
      <CountLines p={p} count={count} disabled={saved} />
      {count.off && <Happened note={note} setNote={setNote} photo={photo} disabled={saved} />}
    </Sheet>
  );
}

/** The amount and one button. The office can ask for more care with a parcel: then the amount is fixed, and the receiver tells the code. */
function Give({ p, onClose, onDone }) {
  const t = useWords(), costs = useLive((s) => s.me?.org?.costs), money = p.cod > 0 || (costs && !p.needsCode), goods = p.items.length > 0;
  const [amount, setAmount] = useState(p.cod ? String(p.cod) : ''), [code, setCode] = useState(''), [other, setOther] = useState(null), [note, setNote] = useState(''); // other: the name, when someone else took it
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState(null); // saved: it is delivered, and only the picture is still to be sent
  const count = useCount(p.items, 'received'), photo = usePhoto(setError);
  const less = p.cod - Number(amount), ready = count.ready && (!p.cod || amount !== '') && (!p.needsCode || code.length === 4) && (other == null || other.trim());
  const digits = (set) => (v) => { setError(''); set(plainDigits(v).replace(/\D/g, '')); };
  async function submit() {
    setBusy(true); setError('');
    let safe = saved;
    const paid = p.needsCode ? { cash_taken: p.cod > 0, code } : amount !== '' && (p.cod > 0 || Number(amount) > 0) ? { cash: Number(amount) } : {};
    try {
      if (!safe) {
        await api(`/driver/parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: other?.trim() ?? p.receiverName, ...paid, ...(goods && { items: count.list(), note: count.off ? note.trim() : '' }) } });
        safe = { cash: paid.cash ?? (paid.cash_taken ? p.cod : null) };
      }
      if (count.off && photo.uri) await sendPicture(`/driver/parcels/${p.id}/photo/handover`, photo.uri);
      onDone(safe.cash);
    } catch (e) { if (e.code === 'wrong_code') setCode(''); setSaved(safe); setError(safe ? 'countPhotoLeft' : troubleOf(e)); setBusy(false); }
  }
  const leave = saved ? () => onDone(saved.cash) : onClose;
  return (
    <Sheet title={`#${p.id} ${p.item}`} lead={p.receiverName} busy={busy} onClose={leave} foot={<Foot error={error} back={saved ? t.withoutPhoto : undefined} onBack={leave} busy={busy} disabled={!ready} label={saved ? t.sendPhoto : t.done} onPress={submit} />}>
      {goods && <><T size={18} w={800}>{t.countTogether}</T><CountLines p={p} count={count} disabled={!!saved} />{count.off && <Happened note={note} setNote={setNote} photo={photo} disabled={!!saved} />}</>}
      {money && !saved && (p.needsCode ? <View><T size={18} w={800}>{t.askCash}</T><T size={36} w={800}>{t.taka(p.cod)}</T></View>
        : <View style={{ gap: 6 }}><T size={18} w={800}>{t.howMuch}</T>{!p.cod && <Hint>{t.optional}</Hint>}<Money value={amount} onChange={digits(setAmount)} />{p.cod > 0 && amount !== '' && less > 0 && <T w={600} c="badFg">{t.taka(less)} {t.lessPaid}</T>}</View>)}
      {p.needsCode && !saved && <View style={{ gap: 6 }}><T size={18} w={800}>{t.askCode}</T><Input accessibilityLabel={t.askCode} keyboardType="number-pad" autoComplete="off" autoFocus={!goods} value={t.digits(code)} maxLength={4} onChangeText={digits(setCode)} style={{ fontSize: 34, letterSpacing: 14, textAlign: 'center' }} /></View>}
      {!saved && (other == null ? <Btn small kind="quiet" icon="account-switch-outline" label={t.someoneElse} onPress={() => setOther('')} /> : <Field label={t.theirName}><Input value={other} maxLength={80} autoFocus onChangeText={setOther} /></Field>)}
    </Sheet>
  );
}
/** An amount in taka, large. */
export function Money({ value, onChange, ...rest }) {
  const t = useWords();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T size={34} w={800}>৳</T><Input keyboardType="number-pad" autoComplete="off" maxLength={10} value={value === '' ? '' : t.n(value)} onChangeText={onChange} style={{ flex: 1, minWidth: 0, fontSize: 32, minHeight: 64 }} {...rest} /></View>;
}
