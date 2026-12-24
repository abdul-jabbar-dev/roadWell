// Instant trips, seen from the office (web: Instant.jsx): a hired vehicle with a driver from outside gets a private link; the
// driver opens it and is on the map. The link is shown once: the server keeps only a fingerprint of it.
import { useState } from 'react';
import { Linking, Share, View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Empty, Head, Hint, Pill, Row, T, useWords } from '../../common/ui.jsx';
import { api, SERVER } from '../../common/api.js';
import { troubleOf, wordsOf } from '../../common/words.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, FormSheet, List, Picker, TextField, Toggle, faultOf, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { smsOf, whatsappOf } from './trips.sums.js';
import Trip from './Trip.jsx';

const STATE = { waiting: ['plan', 'trLinkWaiting'], running: ['ok', 'trOnWay'], ended: ['done', 'trLinkEnded'], cancelled: ['done', 'trLinkCancelled'], expired: ['warn', 'trLinkOld'] };
const PHONE = /^(\+?[\d -]{6,20})?$/;
export const linkOf = (token) => `${SERVER}/#go/${token}`;
/** What the driver gets, in Bangla: they may read only Bangla (like the web). */
const messageOf = (org, made) => { const w = wordsOf('bn'); return `${org}: ${w.trLinkSay}${made.to ? ` ${w.trLinkGoTo}: ${made.to}।` : ''} ${linkOf(made.token)}`; };

export default function TripLinks() {
  const t = useWords(), place = usePlace(), nav = useNav(), act = useAct();
  const got = useGet('/admin/instant', { every: 30_000, lasting: false }), rows = (Array.isArray(got.data) ? got.data : []).filter((r) => place.inPlace(r.branchId));
  const [making, setMaking] = useState(false), [made, setMade] = useState(null), [ask, setAsk] = useState(null);
  const again = (r) => act.run(async () => { setMade({ ...(await api(`/admin/instant/${r.id}/link`, { method: 'POST' })), to: r.to, phone: r.driverPhone }); got.reload(); });
  return (
    <>
      <Btn icon="fast-forward" label={t.trNewLink} onPress={() => setMaking(true)} />
      <Hint>{t.trLinksHint}</Hint>
      {act.error ? <Card><T c="badFg">{t.say(act.error)}</T></Card> : null}
      {got.error && !got.data ? <Hint>{t.say(troubleOf(got.error))}</Hint> : null}
      <Head>{t.trLinksWeek}</Head>
      {!got.data && !got.error ? <Hint center>{t.wait}</Hint> : !rows.length ? <Card><Empty icon="fast-forward" title={t.trNoLinks} /></Card> : (
        <List items={rows} max={30} row={(r, first) => {
          const [tone, word] = STATE[r.state] ?? ['done', 'trLinkEnded'];
          return (
            <View key={r.id} style={{ gap: 0 }}>
              <Row first={first} icon="fast-forward" title={[r.vehicle || r.type || t.trVehicle, r.plate].filter(Boolean).join(', ')}
                sub={[`${t.dayOf(r.createdAt)}, ${t.at(r.createdAt)}`, r.driverName || t.trDriverUnknown, r.driverPhone, r.to ?? t.trDriverKnows, ...r.carries.map((p) => `#${p.id} ${p.item}`), r.state === 'waiting' && `${t.trLinkUntil} ${t.at(r.expiresAt)}`].filter(Boolean).join(' · ')}
                right={<Pill tone={tone}>{t[word]}</Pill>} onPress={r.tripId ? () => nav.push(Trip, { id: r.tripId }) : undefined} />
              {['waiting', 'running', 'expired'].includes(r.state) && (
                <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 10 }}>
                  <Btn small kind="plain" label={t.trNewLinkAgain} busy={act.busy} onPress={() => (r.state === 'expired' ? again(r) : setAsk({ kind: 'link', r }))} style={{ flex: 1 }} />
                  {r.state !== 'expired' && <Btn small kind="bad" label={t.cancel} onPress={() => setAsk({ kind: 'cancel', r })} style={{ flex: 1 }} />}
                </View>
              )}
            </View>
          );
        }} />
      )}
      {making && <NewLink onClose={() => setMaking(false)} onMade={(x) => { setMade(x); got.reload(); }} />}
      {made && <Made made={made} onClose={() => setMade(null)} />}
      {ask?.kind === 'cancel' && <Confirm title={t.trCancelSure} text={ask.r.state === 'running' ? t.trCancelRunning : ask.r.carries.length ? `${t.trCancelWaiting} ${t.trCancelGoods}` : t.trCancelWaiting} label={t.trCancelTrip} work={() => api(`/admin/instant/${ask.r.id}`, { method: 'DELETE' })} onClose={() => setAsk(null)} onDone={got.reload} />}
      {ask?.kind === 'link' && <Confirm title={t.trNewLinkSure} kind="go" text={ask.r.state === 'running' ? t.trNewLinkRunning : t.trNewLinkOld} label={t.trNewLinkAgain} work={async () => { setMade({ ...(await api(`/admin/instant/${ask.r.id}/link`, { method: 'POST' })), to: ask.r.to, phone: ask.r.driverPhone }); }} onClose={() => setAsk(null)} onDone={got.reload} />}
    </>
  );
}

/** The link, once: to send at once by WhatsApp, SMS or any app of the phone. */
function Made({ made, onClose }) {
  const t = useWords(), org = useLive((s) => s.me?.org?.name) ?? 'Routewell', text = messageOf(org, made);
  const open = (url) => Linking.openURL(url).catch(() => {});
  return (
    <FormSheet title={t.trLinkReady} label={t.done} save={async () => {}} onClose={onClose}>
      <T>{t.trLinkSend}</T>
      {made.phone ? <Btn icon="message-text" label={t.trWhatsapp} onPress={() => open(whatsappOf(made.phone, text))} /> : null}
      {made.phone ? <Btn kind="plain" label={t.trSms} onPress={() => open(smsOf(made.phone, text))} /> : null}
      <Btn kind="plain" icon="share-variant" label={t.trShare} onPress={() => Share.share({ message: text }).catch(() => {})} />
      <Card><T selectable size={14}>{linkOf(made.token)}</T></Card>
      <Hint>{`${t.trLinkOnce} ${t.dayOf(made.expiresAt)}, ${t.at(made.expiresAt)}.`}</Hint>
      {made.parcel ? <Hint>{`#${made.parcel.id}: ${t.trLinkParcel}`}</Hint> : null}
    </FormSheet>
  );
}

const MAP = 'map';
/** A new instant trip: what kind of vehicle, where to, and who drives, when it is known. */
function NewLink({ onClose, onMade }) {
  const t = useWords(), place = usePlace(), types = useGet('/admin/types'), places = useGet('/places'), base = useGet('/base');
  const usable = (Array.isArray(types.data) ? types.data : []).filter((x) => x.status === 'active');
  const saved = (Array.isArray(places.data) ? places.data : []).filter((p) => p.branchId == null || place.inPlace(p.branchId));
  const [f, setF] = useState({ type: null, to: null, vehicle: '', plate: '', driver: '', phone: '', note: '', riders: false, branch: place.home });
  const set = (k) => (v) => setF({ ...f, [k]: v }), kind = usable.find((x) => x.id === f.type);
  const spot = f.to === 'base' ? base.data : saved.find((p) => p.id === f.to);
  const fault = () => {
    if (!f.type) return 'trChooseType';
    if (f.to === MAP) return 'onWeb';
    if (!PHONE.test(f.phone.trim())) return 'badPhone';
    return faultOf([['text', f.driver, false]]);
  };
  const save = async () => {
    const x = await api('/admin/instant', { method: 'POST', body: { type_id: f.type, vehicle: f.vehicle.trim(), plate: f.plate.trim(), driver_name: f.driver.trim(), driver_phone: f.phone.trim(), to: spot ? { name: spot.name.slice(0, 80), lat: spot.lat, lng: spot.lng } : null, note: f.note.trim(), riders: f.riders, branch_id: f.branch ?? null } });
    onMade({ ...x, to: spot?.name, phone: f.phone.trim() });
  };
  const where = [{ value: 'base', label: base.data?.name ?? t.trBase }, ...saved.map((p) => ({ value: p.id, label: p.name, sub: t.trSavedPlace })), { value: MAP, label: t.trOnMap, sub: t.onWeb }];
  if (types.data && !usable.length) return <FormSheet title={t.trInstantTitle} label={t.close} save={async () => {}} onClose={onClose}><T>{t.trNoTypes}</T></FormSheet>;
  return (
    <FormSheet title={t.trInstantTitle} lead={t.trInstantLead} label={t.trMakeLink} fault={fault} save={save} onClose={onClose}>
      <Picker label={t.trWhatVehicle} value={f.type} onChange={set('type')} options={usable.map((x) => ({ value: x.id, label: x.name, sub: [x.seats && `${t.n(x.seats)} ${t.trSeatsWord}`, x.loadKg && t.amount(x.loadKg, 'kg')].filter(Boolean).join(' + ') || undefined }))} />
      {kind?.seats ? <Hint>{`${t.trCountsOn} ${t.n(kind.seats)} ${t.trSeatsWord}.`}</Hint> : null}
      <Picker label={t.trWhereTo} value={f.to} none={t.trDriverKnows} onChange={set('to')} options={where} />
      {!f.to ? <Hint>{t.trNoPlaceHint}</Hint> : f.to === MAP ? <Hint>{t.onWeb}</Hint> : null}
      {kind?.loadKg ? <Hint>{t.trGoodsOnWeb}</Hint> : null}
      <TextField label={`${t.trDriverName} (${t.optional})`} value={f.driver} maxLength={80} onChangeText={set('driver')} />
      <TextField label={`${t.trDriverPhone} (${t.optional})`} hint={t.trDriverPhoneHint} keyboardType="phone-pad" value={f.phone} maxLength={20} onChangeText={set('phone')} />
      <TextField label={`${t.trVehicle} (${t.optional})`} placeholder={t.trVehicleLike} value={f.vehicle} maxLength={60} onChangeText={set('vehicle')} />
      <TextField label={`${t.trPlate} (${t.optional})`} value={f.plate} maxLength={30} onChangeText={set('plate')} />
      <TextField label={`${t.trNoteDriver} (${t.optional})`} placeholder={t.trNoteLike} value={f.note} maxLength={200} onChangeText={set('note')} />
      <Toggle label={t.trRidersSee} value={f.riders} onChange={set('riders')} />
      {place.company && place.branches.length > 0 && <Picker label={t.branch} value={f.branch} none={t.wholeOrg} onChange={set('branch')} options={place.branches.map((b) => ({ value: b.id, label: b.name }))} />}
      {!place.company && place.branches.length > 1 && <Picker label={t.branch} value={f.branch} onChange={set('branch')} options={place.branches.map((b) => ({ value: b.id, label: b.name }))} />}
    </FormSheet>
  );
}
