// Writing a parcel down, or changing one that waits: what it is (or its goods one by one, with pictures), from whom to whom,
// cash and the code at the door, and the route and branch it goes with. The same fields and checks as the web's form.
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Btn, Card, Choice, Empty, Foot, Head, Hint, T, useWords } from '../../common/ui.jsx';
import { api, sendPicture } from '../../common/api.js';
import { pick, ServerPicture } from '../../common/photo.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { NumberField, Picker, Screen, TextField, Toggle, faultOf, useAct } from '../kit.jsx';
import { fits, numberOf } from '../sums.js';
import { isPhone, parcelBody } from './ops.sums.js';
import '../words/ops.js';

const UNITS = ['piece', 'carton', 'sack', 'roll', 'dozen', 'kg'];
const MOST = 50;
let last = 0;
const newLine = (i) => ({ key: ++last, id: i?.id, name: i?.name ?? '', qty: i ? String(i.qty) : '', unit: i?.unit ?? 'piece', file: i?.photo ?? null, uri: null });

export default function ParcelForm({ parcel: p }) {
  const t = useWords(), nav = useNav(), place = usePlace(), org = useLive((s) => s.me?.org), act = useAct();
  const [f, setF] = useState({
    secure: p?.secure ?? !!org?.secureParcels, item: p?.item ?? '', weight: p?.weightKg != null ? String(p.weightKg) : '', senderName: p?.senderName ?? '', senderPhone: p?.senderPhone ?? '',
    receiverName: p?.receiverName ?? '', receiverPhone: p?.receiverPhone ?? '', pickup: p?.pickup ?? '', dropoff: p?.dropoff ?? '', cod: p?.cod ? String(p.cod) : '', routeId: p?.routeId ?? null, direction: p?.direction ?? '',
  });
  const [branch, setBranch] = useState(place.home), [lines, setLines] = useState(() => (p?.items ?? []).map(newLine)), [left, setLeft] = useState(null);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const routes = (useGet('/routes').data ?? []).filter((r) => place.inPlace(r.branch_id));
  const places = [org?.base, ...(useGet('/places').data ?? []).filter((x) => x.branchId == null || place.inPlace(x.branchId))].filter((x) => x?.name).map((x) => x.name);
  const cash = !!org?.costs || p?.cod > 0, route = routes.find((r) => r.id === f.routeId);
  const change = (key, what) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...what } : l)));
  const photo = (key, from) => act.run(async () => { const uri = await pick(from); if (uri) change(key, { uri }); });

  function fault() {
    const needPhone = !p || !!p.receiverPhone;
    const first = faultOf([['text', f.item, !lines.length], ['number', f.weight, true], ['text', f.pickup, true], ['text', f.senderName, true], ['text', f.dropoff, true], ['text', f.receiverName, true], ['text', f.receiverPhone, needPhone], ['number', f.cod, false],
      ...lines.flatMap((l) => [['text', l.name, true], ['number', l.qty, true]])]);
    if (first) return first;
    const w = numberOf(f.weight), cod = numberOf(f.cod);
    if (!(w > 0 && w <= 100_000)) return 'opBadWeight';
    if (cod != null && (cod < 0 || !Number.isInteger(cod))) return 'badNumber';
    if (lines.some((l) => !(numberOf(l.qty) > 0 && numberOf(l.qty) <= 100_000))) return 'opBadQty';
    if (!isPhone(f.senderPhone) || !isPhone(f.receiverPhone)) return 'badPhone';
    return '';
  }
  async function save() {
    const why = fault();
    if (why) return act.setError(why);
    const out = lines.map((l) => ({ id: l.id, name: l.name, qty: numberOf(l.qty), unit: l.unit }));
    const body = parcelBody({ ...f, weight: numberOf(f.weight), cod: cash ? numberOf(f.cod) ?? 0 : p?.cod ?? 0 }, out);
    let lost = [];
    const ok = await act.run(async () => {
      const made = await api(p ? `/admin/parcels/${p.id}` : '/admin/parcels', { method: p ? 'PATCH' : 'POST', body: p ? body : { ...body, branch_id: branch } });
      if (!lines.some((l) => l.uri)) return;
      const id = p?.id ?? made?.id, items = p ? (await api('/admin/parcels')).find((x) => x.id === p.id)?.items ?? [] : made?.items ?? [];
      for (const [n, l] of lines.entries()) {
        if (!l.uri) continue;
        try { await sendPicture(`/admin/parcels/${id}/items/${items[n].id}/photo`, l.uri); } catch { lost = [...lost, l.name]; }
      }
    });
    if (!ok) return undefined;
    if (lost.length) return setLeft(lost);
    return nav.back();
  }

  if (left) {
    return <Screen title={t.opSavedNoPics}><Card><Empty icon="image-outline" title={t.opSavedNoPics} more={`${left.join(', ')}: ${t.opPicsLost}`} /></Card><Btn label={t.close} onPress={nav.back} /></Screen>;
  }
  return (
    <Screen title={p ? `${t.edit}: #${p.id}` : t.opAdd}>
      <Head>{t.opThe}</Head>
      {lines.length > 0 && (
        <View style={{ gap: 10 }}>
          <Hint>{t.opGoodsHint}</Hint>
          {lines.map((l, n) => (
            <Card key={l.key}>
              <T w={800}>{t.opItem} {t.n(n + 1)}</T>
              <TextField label={t.name} value={l.name} onChangeText={(v) => change(l.key, { name: v })} maxLength={80} placeholder={t.opItemEg} />
              <NumberField label={t.opHowMany} value={l.qty} onChangeText={(v) => change(l.key, { qty: v })} />
              <Picker label={t.opUnit} value={l.unit} onChange={(unit) => change(l.key, { unit })} options={UNITS.map((u) => ({ value: u, label: t[`opU${u}`] }))} />
              {l.uri ? <Image source={{ uri: l.uri }} resizeMode="contain" style={{ height: 120, borderRadius: 10 }} /> : l.file && p ? <ServerPicture path={`/admin/parcels/${p.id}/pictures/${l.file}`} resizeMode="contain" style={{ height: 120, borderRadius: 10 }} /> : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn small kind="plain" icon="camera" label={t.camera} disabled={act.busy} onPress={() => photo(l.key, 'camera')} style={{ flex: 1 }} />
                <Btn small kind="plain" icon="image-outline" label={t.gallery} disabled={act.busy} onPress={() => photo(l.key, 'gallery')} style={{ flex: 1 }} />
              </View>
              <Btn small kind="bad" icon="delete-outline" label={t.opRemoveItem} onPress={() => setLines((list) => list.filter((x) => x.key !== l.key))} />
            </Card>
          ))}
          <Btn small kind="plain" icon="plus" label={t.opAddItem} disabled={lines.length >= MOST} onPress={() => setLines((list) => [...list, newLine()])} />
        </View>
      )}
      <TextField label={lines.length ? `${t.opWholeName} (${t.optional})` : t.opInside} hint={lines.length ? t.opWholeNameHint : undefined} placeholder={lines.length ? undefined : t.opInsideEg} value={f.item} onChangeText={set('item')} maxLength={120} />
      {!lines.length && <Btn small kind="quiet" label={t.opOneByOne} onPress={() => { setLines([{ ...newLine(), name: f.item }]); set('item')(''); }} />}
      <NumberField label={`${lines.length ? t.opWeightAll : t.opWeight} (${t.opKg})`} value={f.weight} onChangeText={set('weight')} />

      <Head>{t.from}</Head>
      <TextField label={t.opPickup} value={f.pickup} onChangeText={set('pickup')} maxLength={120} placeholder={org?.base?.name ?? undefined} />
      <Suggest text={f.pickup} names={places} onPick={set('pickup')} />
      <TextField label={t.opSenderName} value={f.senderName} onChangeText={set('senderName')} maxLength={80} />
      <TextField label={`${t.opSenderPhone} (${t.optional})`} value={f.senderPhone} onChangeText={set('senderPhone')} keyboardType="phone-pad" maxLength={20} />

      <Head>{t.to}</Head>
      <TextField label={t.opDropoff} value={f.dropoff} onChangeText={set('dropoff')} maxLength={120} placeholder={t.opDropoffEg} />
      <Suggest text={f.dropoff} names={places} onPick={set('dropoff')} />
      <TextField label={t.opReceiverName} value={f.receiverName} onChangeText={set('receiverName')} maxLength={80} />
      <TextField label={t.opReceiverPhone} hint={t.opReceiverPhoneHint} value={f.receiverPhone} onChangeText={set('receiverPhone')} keyboardType="phone-pad" maxLength={20} />

      <Head>{t.opAtDoor}</Head>
      {cash && <NumberField label={`${t.opCod} (৳, ${t.optional})`} hint={t.opCodHint} value={f.cod} onChangeText={set('cod')} />}
      <Toggle label={t.opSecure} sub={cash ? t.opSecureCash : t.opSecureMore} value={f.secure} onChange={set('secure')} />

      <Head>{t.opRouteBranch}</Head>
      <Picker label={t.opGoesWith} value={f.routeId} none={t.opAnyTrip} onChange={set('routeId')} options={routes.map((r) => ({ value: r.id, label: r.name }))} />
      {route && <Hint size={14}>{route.rules?.auto_parcels ? t.opAutoOn : t.opOfferedFirst}</Hint>}
      {route && <Choice value={f.direction ?? ''} onChange={set('direction')} options={[['', t.opEither], ['incoming', t.toBase], ['outgoing', t.fromBase]]} />}
      {!p && place.branches.length > 0 && (place.company || place.branches.length > 1) && (
        <Picker label={t.branch} value={branch} none={place.company ? t.wholeOrg : undefined} onChange={setBranch} options={place.branches.map((b) => ({ value: b.id, label: b.name }))} />
      )}
      <Foot error={act.error} onBack={nav.back} busy={act.busy} label={p ? t.save : t.opAddShort} onPress={save} />
    </Screen>
  );
}

/** A few saved places that fit what was typed; a press writes one in. */
function Suggest({ text, names, onPick }) {
  const shown = text.trim().length < 2 ? [] : [...new Set(names)].filter((n) => n !== text && fits(text, n)).slice(0, 4);
  if (!shown.length) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{shown.map((n) => <Btn key={n} small kind="plain" icon="map-marker" label={n} onPress={() => onPick(n)} />)}</View>;
}
