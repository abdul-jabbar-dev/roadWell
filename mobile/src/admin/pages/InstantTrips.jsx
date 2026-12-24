// Instant trips: a link for a hired vehicle with a driver from outside. The driver opens it, needs no account, and is seen on the
// map. The link is shown once: the server keeps only its fingerprint, so a lost one is replaced by a new one. Needs "trips".
import { useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { Btn, Card, Empty, Foot, Hint, Pill, Row, Sheet, T, useWords } from '../../common/ui.jsx';
import { api, SERVER } from '../../common/api.js';
import { plainDigits } from '../../common/words.js';
import { Call } from '../../common/trips.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, List, Loading, Picker, Screen, TextField, Toggle, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { INSTANT_STATE, instantActs, instantLink, isSpot } from './routes.sums.js';
import { BranchField, usePlaces } from './RouteBits.jsx';
import RouteMap from './RouteMap.jsx';
import '../words/routes.js';

const list = (x) => (Array.isArray(x) ? x : []);
const PHONE = /^(\+?[\d -]{6,20})?$/;

export default function InstantTrips() {
  const t = useWords(), nav = useNav(), place = usePlace(), got = useGet('/admin/instant', { every: 60_000 }), [open, setOpen] = useState(null), [made, setMade] = useState(null);
  const rows = useMemo(() => list(got.data).filter((r) => r.branchId == null || place.inPlace(r.branchId)), [got.data, place.id]); // eslint-disable-line
  return (
    <Screen title={t.rtInstant} refresh={got.reload}>
      <Hint>{t.rtInstantLead}</Hint>
      {place.can('trips') && <View><Btn small icon="plus" label={t.rtMakeLink} onPress={() => nav.push(InstantNew, { onMade: got.reload })} /></View>}
      <Loading got={got}>
        <T size={17} w={800}>{t.rtLastWeek}</T>
        <List items={rows} max={60} empty={t.rtNoInstant} row={(r, first) => {
          const [tone, word] = INSTANT_STATE[r.state] ?? ['done', 'rtInEnded'];
          return <Row key={r.id} first={first} title={r.vehicle || r.type || t.rtVehicle} sub={[[r.plate || t.rtPlateUnknown, r.driverName || t.rtDriverUnknown].join(', '), r.to ?? t.rtDriverKnows, ...list(r.carries).map((p) => `#${p.id} ${p.item ?? ''}`), `${t.dayOf(r.createdAt)} ${t.clock(r.createdAt)}`].join('\n')} right={<Pill tone={tone}>{t[word]}</Pill>} onPress={() => setOpen(r)} />;
        }} />
      </Loading>
      {open && <OneLink r={open} onClose={() => setOpen(null)} onLink={(x) => { setOpen(null); setMade(x); got.reload(); }} onDone={got.reload} />}
      {made && <LinkSheet made={made} onClose={() => setMade(null)} />}
    </Screen>
  );
}

/** What can be done with one: call the driver, a new link, cancel it. */
function OneLink({ r, onClose, onLink, onDone }) {
  const t = useWords(), act = useAct(), can = instantActs(r), [ask, setAsk] = useState(null);
  const again = async () => { let x; if (await act.run(async () => { x = await api(`/admin/instant/${r.id}/link`, { method: 'POST' }); })) onLink({ ...x, to: r.to, phone: r.driverPhone }); };
  return (
    <Sheet title={r.vehicle || r.type || t.rtVehicle} lead={t[INSTANT_STATE[r.state]?.[1]] ?? ''} busy={act.busy} onClose={onClose}>
      {r.state === 'waiting' && <Hint>{t.rtLinkUntil} {t.dayOf(r.expiresAt)} {t.clock(r.expiresAt)}</Hint>}
      <T>{[r.plate, r.driverName].filter(Boolean).join(', ') || t.rtDriverUnknown}</T>
      <T>{t.rtWhereTo}: {r.to ?? t.rtDriverKnows}</T>
      {r.tripId ? <Hint size={14}>{t.rtTripNo} {t.n(r.tripId)}</Hint> : null}
      {r.driverPhone ? <Call name={r.driverName || r.driverPhone} phone={r.driverPhone} /> : null}
      {act.error ? <T w={600} c="badFg">{t.say(act.error)}</T> : null}
      {can.link && <Btn small kind="plain" icon="share-variant" busy={act.busy} label={t.rtNewLink} onPress={() => (r.state === 'expired' ? again() : setAsk('link'))} />}
      {can.cancel && <Btn small kind="bad" icon="close" label={t.rtCancelTrip} onPress={() => setAsk('cancel')} />}
      {ask === 'link' && <Confirm title={t.rtNewLinkSure} text={r.state === 'running' ? t.rtNewLinkRunning : t.rtNewLinkMore} label={t.rtNewLink} kind="go" work={async () => { const x = await api(`/admin/instant/${r.id}/link`, { method: 'POST' }); onLink({ ...x, to: r.to, phone: r.driverPhone }); }} onClose={() => setAsk(null)} />}
      {ask === 'cancel' && <Confirm title={t.rtCancelSure} text={r.state === 'running' ? t.rtCancelRunning : `${t.rtCancelMore}${list(r.carries).length ? ` ${t.rtCancelParcels}` : ''}`} label={t.rtCancelTrip} work={() => api(`/admin/instant/${r.id}`, { method: 'DELETE' })} onClose={() => setAsk(null)} onDone={() => { onClose(); onDone(); }} />}
    </Sheet>
  );
}

/** The link, once: sent with the phone's own sharing (WhatsApp, SMS, …). The message is in Bangla, for the driver. */
export function LinkSheet({ made, onClose }) {
  const t = useWords(), url = instantLink(SERVER, made.token), org = useLive((s) => s.me?.org?.name);
  const text = `${org ? `${org}: ` : ''}${t.rtLinkText}${made.to ? ` ${t.rtLinkTo} ${made.to}${t.rtLinkStop}` : ''} ${url}`;
  const share = () => Share.share({ message: text }).catch(() => {});
  return (
    <Sheet title={t.rtLinkReady} onClose={onClose} foot={<Foot label={t.done} onPress={onClose} />}>
      <T>{t.rtLinkHow}</T>
      <Btn icon="share-variant" label={t.rtSendLink} onPress={share} />
      <Card><T selectable size={14}>{url}</T></Card>
      {!url.startsWith('https:') && <Hint c="badFg">{t.rtNoHttps}</Hint>}
      <Hint size={14}>{t.rtLinkOnce} {made.expiresAt ? `${t.dayOf(made.expiresAt)} ${t.clock(made.expiresAt)}` : ''}</Hint>
      {made.parcel ? <Hint size={14}>#{made.parcel.id}</Hint> : null}
    </Sheet>
  );
}

const ON_MAP = 'map';
/** A new instant trip: what kind of vehicle, where to, and (if known) the driver and the vehicle. */
export function InstantNew({ onMade }) {
  const t = useWords(), nav = useNav(), place = usePlace(), act = useAct(), base = useGet('/base').data, types = list(useGet('/admin/types').data).filter((x) => x.status === 'active');
  const { places } = usePlaces(place);
  const [f, setF] = useState({ type: null, to: 'none', name: '', driver: '', phone: '', vehicle: '', plate: '', note: '', riders: false });
  const [at, setAt] = useState(null), [branch, setBranch] = useState(place.home), [made, setMade] = useState(null);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const kind = types.find((x) => x.id === (f.type ?? (types.length === 1 ? types[0].id : null)));
  const where = [{ value: 'none', label: t.rtDriverKnows }, ...(isSpot(base) ? [{ value: 'base', label: base.name ?? t.rtBase }] : []), ...places.map((p) => ({ value: `p${p.id}`, label: p.name, sub: t[`rtKind_${p.kind}`] })), { value: ON_MAP, label: t.rtOnMap }];
  const save = async () => {
    const spot = f.to === 'base' ? base : places.find((p) => `p${p.id}` === f.to);
    const to = f.to === ON_MAP ? (at && f.name.trim() ? { name: f.name.trim(), ...at } : null) : spot ? { name: spot.name, lat: spot.lat, lng: spot.lng } : null;
    const phone = plainDigits(f.phone.trim());
    const fault = !kind ? 'rtChooseType' : f.to === ON_MAP && !at ? 'rtTapMapFirst' : f.to === ON_MAP && !f.name.trim() ? 'rtNeedPlaceName' : !PHONE.test(phone) ? 'badPhone' : '';
    if (fault) return act.setError(fault);
    let x;
    const body = { type_id: kind.id, vehicle: f.vehicle.trim(), plate: f.plate.trim(), driver_name: f.driver.trim(), driver_phone: phone, to, note: f.note.trim(), riders: f.riders, branch_id: branch ?? null };
    if (await act.run(async () => { x = await api('/admin/instant', { method: 'POST', body }); })) { setMade({ ...x, to: to?.name, phone }); onMade?.(); }
    return undefined;
  };
  if (made) return <Screen title={t.rtLinkReady}><LinkSheet made={made} onClose={() => nav.back()} /></Screen>;
  return (
    <Screen title={t.rtInstantNew}>
      <Hint>{t.rtInstantNewLead}</Hint>
      {!types.length ? <Card><Empty icon="bus-side" title={t.rtNoTypes} /></Card> : <>
        <Picker label={t.rtVehicleKind} value={kind?.id ?? null} options={types.map((x) => ({ value: x.id, label: x.name, sub: [x.seats && `${t.n(x.seats)} ${t.seats}`, x.loadKg && `${t.n(x.loadKg)} ${t.rtKg}`].filter(Boolean).join(' + ') || undefined }))} onChange={set('type')} />
        <Picker label={t.rtWhereTo} value={f.to} options={where} onChange={set('to')} />
        {f.to === 'none' && <Hint size={14}>{t.rtNoPlaceMore}</Hint>}
        {f.to === ON_MAP && <>
          <RouteMap points={[]} pick={at} onPress={setAt} height={260} />
          <Hint size={14}>{at ? `${t.rtPicked}: ${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}` : t.rtTapMap}</Hint>
          <TextField label={t.rtPlaceName} value={f.name} onChangeText={set('name')} maxLength={80} />
        </>}
        <T size={17} w={800}>{t.rtDriverVehicle}</T>
        <TextField label={`${t.rtDriverName} (${t.optional})`} value={f.driver} onChangeText={set('driver')} maxLength={80} />
        <TextField label={`${t.phone} (${t.optional})`} hint={t.rtPhoneHint} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={20} />
        <TextField label={`${t.rtVehicle} (${t.optional})`} value={f.vehicle} onChangeText={set('vehicle')} maxLength={60} placeholder={t.rtVehicleHint} />
        <TextField label={`${t.rtPlate} (${t.optional})`} value={f.plate} onChangeText={set('plate')} maxLength={30} />
        <TextField label={`${t.rtNoteDriver} (${t.optional})`} value={f.note} onChangeText={set('note')} maxLength={200} placeholder={t.rtNoteDriverHint} />
        <Toggle label={t.rtRidersSee} value={f.riders} onChange={set('riders')} />
        <BranchField place={place} value={branch} onChange={setBranch} />
        <Hint size={14}>{t.rtGoodsLater}</Hint>
        {act.error ? <T w={600} c="badFg">{t.say(act.error)}</T> : null}
        <Btn icon="share-variant" label={t.rtMakeLink} busy={act.busy} onPress={save} />
      </>}
    </Screen>
  );
}
