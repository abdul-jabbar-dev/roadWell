// One parcel: what it is, from whom to whom, where it is now, its goods and their counts, the proof of an earlier delivery,
// and what the office can do with it. It reads the same live list as the Parcels page, so it changes when the parcel moves.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Head, Hint, Pill, Row, Rows, Sheet, T, Trouble, useWords, Empty, Foot } from '../../common/ui.jsx';
import { Call } from '../../common/trips.jsx';
import { ServerPicture } from '../../common/photo.jsx';
import { useColors } from '../../common/look.js';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, FormSheet, InfoRow, Loading, NumberField, Screen, TextField, faultOf, useAct } from '../kit.jsx';
import { api } from '../../common/api.js';
import { numberOf } from '../sums.js';
import { countOf, gapOf, parcelState } from './ops.sums.js';
import { receiverText, shareText, useParcels } from './ParcelBits.jsx';
import ParcelForm from './ParcelForm.jsx';
import { ChangeList } from './ReportChanges.jsx';
import '../words/ops.js';

const pictureAt = (parcel, file) => `/admin/parcels/${parcel}/pictures/${file}`;

export default function ParcelOne({ id }) {
  const t = useWords(), got = useParcels(), place = usePlace(), nav = useNav(), me = useLive((s) => s.me), act = useAct();
  const [open, setOpen] = useState(null);
  const p = Array.isArray(got.data) ? got.data.find((x) => x.id === id) : null;
  const may = place.can('trips'), done = () => got.reload();
  const run = (work) => act.run(async () => { await work(); got.reload(); });
  if (!p) {
    return <Screen title={`#${id}`} refresh={got.reload}><Loading got={got}><Card><Empty icon="package-variant-closed" title={t.opGone} more={t.opGoneMore} /></Card></Loading></Screen>;
  }
  const [tone, word] = parcelState(p), counted = countOf(p), live = p.status !== 'delivered';
  return (
    <Screen title={`#${p.id} ${p.item ?? ''}`} refresh={got.reload}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Pill tone={tone}>{t[word]}</Pill>
        {counted && <Pill tone={counted[0]}>{t[counted[1]]}</Pill>}
        {p.locked && live && <Pill tone="bad">{t.opLocked}</Pill>}
      </View>
      {p.note ? <Hint>{p.note}</Hint> : null}
      <Trouble text={act.error} />

      {may && p.status === 'waiting' && (
        <View style={{ gap: 8 }}>
          <Btn icon="bus-side" label={t.opLoad} onPress={() => setOpen('load')} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small kind="plain" icon="pencil-outline" label={t.edit} onPress={() => nav.push(ParcelForm, { parcel: p })} style={{ flex: 1 }} />
            <Btn small kind="bad" icon="delete-outline" label={t.remove} onPress={() => setOpen('delete')} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {may && (p.status === 'on_trip' || p.status === 'failed') && (
        <View style={{ gap: 8 }}>
          <Btn icon="check-circle" label={t.opDeliver} onPress={() => setOpen('deliver')} />
          <Btn small kind="plain" icon="close" label={t.opUnload} busy={act.busy} onPress={() => run(() => api(`/admin/parcels/${p.id}/unload`, { method: 'POST' }))} />
        </View>
      )}

      <Head>{t.opWay}</Head>
      <Rows>
        <Row first icon="map-marker" title={`${p.pickup ?? ''} → ${p.dropoff ?? ''}`} sub={[p.routeName && `${t.route}: ${p.routeName}`, p.direction && t[p.direction === 'incoming' ? 'toBase' : 'fromBase']].filter(Boolean).join(' · ') || undefined} chevron={false} />
        <InfoRow label={t.opWeight} value={p.weightKg != null ? `${t.n(p.weightKg)} ${t.opKg}` : null} />
        <InfoRow label={t.opCod} value={p.cod > 0 ? t.taka(p.cod) : null} />
        <InfoRow label={t.opTrip} value={p.busName ? [p.busName, p.driverName].filter(Boolean).join(', ') : p.forLink ? t.opForLink : null} />
        <InfoRow label={t.opAdded} value={p.createdAt ? t.dayOf(p.createdAt) : null} />
      </Rows>
      {p.status === 'delivered' && (
        <Card>
          <T w={600}>{t.opGotBy} {p.receivedBy}</T>
          <Hint>{[p.doneAt && `${t.dayOf(p.doneAt)} ${t.at(p.doneAt)}`, p.cashTaken != null && `${t.taka(p.cashTaken)} ${t.opTaken}`].filter(Boolean).join(' · ')}</Hint>
          {p.cashTaken != null && p.cashTaken < p.cod && <T c="badFg" w={600}>{t.taka(p.cod - p.cashTaken)} {t.opLessAsked}</T>}
        </Card>
      )}

      <Head>{t.opPeople}</Head>
      <Card>
        <T w={600}>{t.opSender}: {p.senderName}</T>
        <Call name={p.senderName} phone={p.senderPhone} />
        <T w={600}>{t.opReceiver}: {p.receiverName}</T>
        <Call name={p.receiverName} phone={p.receiverPhone} />
      </Card>

      {p.secure && live && p.code ? (
        <Card>
          <T w={600}>{t.opCode}: <T size={20} w={800}>{t.digits(p.code)}</T></T>
          <Hint size={14}>{t.opCodeMore}</Hint>
          {p.receiverPhone ? <Btn small kind="plain" icon="share-variant" label={t.opTell} onPress={() => shareText(receiverText(me?.org, p), t.opTell)} /> : null}
        </Card>
      ) : null}
      {!p.code && p.receiverPhone && live && p.items?.length > 0 ? <Btn small kind="plain" icon="share-variant" label={t.opTellList} onPress={() => shareText(receiverText(me?.org, p), t.opTellList)} /> : null}

      {p.items?.length > 0 && <Goods p={p} may={may} onSeen={done} />}
      {(p.photo || p.sign) && <Proof p={p} />}

      <Head>{t.opHistory}</Head>
      <ChangeList kind="parcel" id={p.id} />

      {open === 'load' && <LoadSheet p={p} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'deliver' && <HandOver p={p} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'delete' && <Confirm title={`${t.opDeleteSure} #${p.id}?`} text={`${p.item}, ${p.receiverName}. ${t.removeSure}`} label={t.opDelete} work={() => api(`/admin/parcels/${p.id}`, { method: 'DELETE' })} onClose={() => setOpen(null)} onDone={() => { done(); nav.back(); }} />}
    </Screen>
  );
}

/** What was ordered, loaded and received, with pictures, and the notes of the driver. */
function Goods({ p, may, onSeen }) {
  const t = useWords(), c = useColors(), act = useAct();
  const said = [[t.opAtLoad, p.loadNote, p.loadPhoto], [t.opAtHand, p.gotNote, p.gotPhoto]].filter(([, note, photo]) => note || photo);
  const Gap = ({ n, of }) => { const g = gapOf(n, of); return g ? <T size={14} c="badFg" w={600}>{t.n(g.n)} {g.less ? t.opLess : t.opMore}</T> : null; };
  return (
    <>
      <Head>{t.opGoods}</Head>
      <Rows>
        {p.items.map((i, n) => (
          <View key={i.id} style={{ flexDirection: 'row', gap: 10, padding: 12, borderTopWidth: n ? 1 : 0, borderColor: c.line }}>
            {i.photo ? <ServerPicture path={pictureAt(p.id, i.photo)} accessibilityLabel={i.name} style={{ width: 56, height: 56, borderRadius: 8 }} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <T w={600}>{i.name}</T>
              <Hint size={14}>{t.opOrdered}: {t.amount(i.qty, i.unit)}</Hint>
              <Hint size={14}>{t.opLoaded}: {i.loaded == null ? '—' : t.n(i.loaded)}</Hint><Gap n={i.loaded} of={i.qty} />
              <Hint size={14}>{t.opReceived}: {i.received == null ? '—' : t.n(i.received)}</Hint><Gap n={i.received} of={i.loaded ?? i.qty} />
            </View>
          </View>
        ))}
      </Rows>
      <Hint size={14}>{p.driverName ? `${p.driverName}: ${t.opCountsHow}` : t.opCountsHow}</Hint>
      {said.map(([when, note, photo]) => (
        <Card key={when}><T w={600}>{when}</T>{note ? <T>{note}</T> : null}{photo ? <ServerPicture path={pictureAt(p.id, photo)} accessibilityLabel={when} resizeMode="contain" style={{ height: 200, borderRadius: 10 }} /> : null}</Card>
      ))}
      {p.differs === 'open' && may && <><Trouble text={act.error} /><Btn kind="warn" icon="check" label={t.opSeen} busy={act.busy} onPress={() => act.run(async () => { await api(`/admin/parcels/${p.id}/seen`, { method: 'POST' }); onSeen(); })} /></>}
    </>
  );
}

/** Photos and signatures of earlier deliveries. They are deleted 90 days after the delivery. */
function Proof({ p }) {
  const t = useWords(), c = useColors();
  return (
    <>
      <Head>{t.opProof}</Head>
      <Card>
        {p.photo && <ServerPicture path={`/admin/parcels/${p.id}/proof/photo`} accessibilityLabel={t.opProofPhoto} resizeMode="contain" style={{ height: 240, borderRadius: 10 }} fallback={<Hint>{t.opNoPicture}</Hint>} />}
        {p.sign && <ServerPicture path={`/admin/parcels/${p.id}/proof/sign`} accessibilityLabel={t.opProofSign} resizeMode="contain" style={{ height: 140, borderRadius: 10, backgroundColor: c.dark ? c.text : c.card }} fallback={<Hint>{t.opNoPicture}</Hint>} />}
        <Hint size={14}>{t.opProofKept}</Hint>
      </Card>
    </>
  );
}

/** The running trips that can take it; those that cannot say why. */
function LoadSheet({ p, onClose, onDone }) {
  const t = useWords(), got = useGet(`/admin/parcels/${p.id}/trips`, { lasting: false }), act = useAct(), [trip, setTrip] = useState(null);
  const trips = Array.isArray(got.data) ? [...got.data].sort((a, b) => b.ok - a.ok) : null, chosen = trips?.find((x) => x.tripId === trip);
  const go = async () => { if (!chosen) return act.setError('opPickTrip'); if (await act.run(() => api(`/admin/parcels/${p.id}/load`, { method: 'POST', body: { trip_id: chosen.tripId } }))) { onClose(); onDone(); } return undefined; };
  return (
    <Sheet title={`${t.opLoad}: #${p.id}`} lead={`${p.item}, ${p.dropoff}`} busy={act.busy} onClose={onClose} foot={trips?.length ? <Foot error={act.error} onBack={onClose} busy={act.busy} label={chosen ? `${t.opPutOn} ${chosen.bus}` : t.opLoad} onPress={go} /> : null}>
      <Loading got={got}>
        {!trips?.length ? <Empty icon="bus-side" title={t.opNoTrip} more={t.opNoTripMore} /> : (
          <Rows>{trips.map((x, i) => (
            <Row key={x.tripId} first={!i} title={x.bus} tone={x.ok ? 'text' : 'muted'} onPress={x.ok ? () => setTrip(x.tripId) : undefined} chevron={false}
              sub={[x.line ?? t.opOwnRoute, `${t.n(x.kg)} / ${t.n(x.limit)} ${t.opKg}`, x.why ?? (x.sameRoute ? t.opSameRoute : x.passes ? `${t.opPasses} ${x.passes}` : null)].filter(Boolean).join(' · ')}
              right={trip === x.tripId ? <Pill tone="ok">{t.opChosen}</Pill> : null} />
          ))}</Rows>
        )}
      </Loading>
    </Sheet>
  );
}

/** The office finishes one by hand, without the code, for a driver whose phone is off. */
function HandOver({ p, onClose, onDone }) {
  const t = useWords(), [name, setName] = useState(p.receiverName ?? ''), [cash, setCash] = useState(p.cod > 0 ? String(p.cod) : '');
  const n = numberOf(cash), less = p.cod > 0 && n != null && !Number.isNaN(n) ? p.cod - n : 0;
  const fault = () => faultOf([['text', name, true], ...(p.cod > 0 ? [['number', cash, true]] : [])]) || (p.cod > 0 && (n < 0 || !Number.isInteger(n)) ? 'badNumber' : '');
  const save = () => api(`/admin/parcels/${p.id}/deliver`, { method: 'POST', body: { received_by: name.trim(), ...(p.cod > 0 && { cash: n }) } });
  return (
    <FormSheet title={`${t.opDeliver}: #${p.id}`} lead={t.opDeliverLead} label={t.opDeliver} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      <Hint>{p.item}, {p.dropoff}</Hint>
      <TextField label={t.opWhoTook} value={name} onChangeText={setName} maxLength={80} />
      {p.cod > 0 && <NumberField label={`${t.opCashGot} (৳)`} value={cash} onChangeText={setCash} hint={less > 0 ? `${t.taka(less)} ${t.opLessThan} ${t.taka(p.cod)}` : `${t.taka(p.cod)} ${t.opAsked}`} />}
    </FormSheet>
  );
}
