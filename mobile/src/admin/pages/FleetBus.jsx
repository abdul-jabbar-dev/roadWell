// One vehicle: its picture and papers, what it is, who drives it usually, its owner, fuel use, next service, and trips
// blocked or not. Every change is sent at once, as the cells of the web's table (web/src/Admin.jsx Buses, BusFacts).
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Pill, Row, Rows, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, DateField, FormSheet, Loading, NumberField, Picker, Screen, TextField, Toggle, useAct } from '../kit.jsx';
import { isDay, numberOf } from '../sums.js';
import { endOfDay, endState, firstFault, lastDayOf, numberFault } from './fleet.sums.js';
import { branchOptions, EndPill, showsBranches, useCapacity, useFleet } from './FleetData.jsx';
import { Papers, PictureBox } from './FleetMedia.jsx';
import BusSeats from './BusSeats.jsx';
import { setActive } from './VehiclePlaces.jsx';
import '../words/fleet.js';

/** The pictures a vehicle can have on the map, with their words. */
export const BUS_ICONS = [['bus', 'flIcBus'], ['coach', 'flIcCoach'], ['double', 'flIcDouble'], ['mini', 'flIcMini'], ['truck', 'flIcTruck'], ['car', 'flIcCar']];
const CONDITION = [['empty', 'empty'], ['seats', 'seats'], ['full', 'full'], ['broken', 'broken']];
/** [tone, word] of what a vehicle does now. */
export function nowOf(b, t) {
  if (b.status === 'broken') return ['bad', t.broken];
  if (!b.trip) return ['done', t.flFree];
  return b.paused ? ['warn', t.paused] : [b.online ? 'ok' : 'warn', t.flOnTrip];
}

export default function FleetBus({ id }) {
  const t = useWords(), nav = useNav(), d = useFleet(), { place } = d, act = useAct(), cap = useCapacity();
  const [open, setOpen] = useState(null);
  const b = d.list.find((x) => x.busId === id), f = d.facts.get(id) ?? {}, edit = place.can('buses');
  const patch = (body) => act.run(async () => { await api(`/admin/buses/${id}`, { method: 'PATCH', body }); d.reload(); });
  if (!b) return <Screen title={t.pgTransport} refresh={d.reload}><Loading got={d.got}><Card><Empty icon="bus-side" title={t.notFound} more={t.flGoneMore} /></Card></Loading></Screen>;
  const [tone, word] = nowOf(b, t), type = d.types.find((x) => x.id === b.typeId);
  const route = d.routes.find((r) => r.id === b.routeId)?.name;
  return (
    <Screen title={b.name} refresh={d.reload}>
      <PictureBox kind="bus" owner={id} edit={edit} icon="bus-side" />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Pill tone={tone}>{word}</Pill>
        {f.blocked && <Pill tone="bad">{t.flBlocked}</Pill>}
        {f.serviceDue != null && endState(f.serviceDue)[0] !== 'ok' && <EndPill until={f.serviceDue} />}
        {b.trip && <Hint>{[route ?? b.trip.title, b.trip.driverName].filter(Boolean).join(' · ')}</Hint>}
      </View>
      <Trouble text={act.error} />

      <Head>{t.flAbout}</Head>
      <Rows>
        <Row first icon="pencil-outline" title={`${b.name} · ${b.plate}`} sub={t.flNamePlate} onPress={edit ? () => setOpen('name') : undefined} />
      </Rows>
      <Picker label={t.flType} none={t.flNoType} disabled={!edit || act.busy} value={b.typeId ?? null} onChange={(v) => patch({ type_id: v })}
        options={d.types.filter((x) => x.status === 'active' || x.id === b.typeId).map((x) => ({ value: x.id, label: x.name, sub: cap(x) }))} />
      <Picker label={t.flCondition} none={t.flWorking} disabled={!edit || act.busy} value={b.status ?? null} onChange={(v) => patch({ status: v })} options={CONDITION.map(([k, w]) => ({ value: k, label: t[w] }))} />
      <Picker label={t.flFor} disabled={!edit || act.busy} value={b.audience === 'priority' ? 'priority' : 'all'} onChange={(v) => patch({ audience: v })} options={[{ value: 'all', label: t.flEveryone }, { value: 'priority', label: t.flPriority }]} />
      <Picker label={t.flIcon} disabled={!edit || act.busy} value={b.icon ?? 'bus'} onChange={(v) => patch({ icon: v })} options={BUS_ICONS.map(([k, w]) => ({ value: k, label: t[w] }))} />
      {showsBranches(place) && <Picker label={t.branch} none={place.company ? t.wholeOrg : undefined} disabled={!edit || act.busy} value={b.branchId ?? null} onChange={(v) => patch({ branch_id: v })} options={branchOptions(place)} />}

      <Head>{t.flUsual}</Head>
      <Hint size={14}>{t.flUsualTrip}</Hint>
      <Picker label={t.route} none={t.none} disabled={!edit || act.busy} value={b.defaultRouteId ?? null} onChange={(v) => patch({ default_route_id: v })} options={d.routes.map((r) => ({ value: r.id, label: r.name }))} />
      <Picker label={t.flDriver} none={t.none} disabled={!edit || act.busy} value={b.defaultDriverId ?? null} onChange={(v) => patch({ default_driver_id: v })} options={d.drivers.map((u) => ({ value: u.id, label: u.name, sub: u.phone }))} />

      <Head>{t.flOffice}</Head>
      {(d.vendors.length > 0 || f.vendorId) && <Picker label={t.flOwner} none={t.flOwnBus} disabled={!edit || act.busy} value={f.vendorId ?? null} onChange={(v) => patch({ vendor_id: v })} options={d.vendors.map((v) => ({ value: v.id, label: v.name, sub: v.phone }))} />}
      <Rows>
        <Row first icon="gas-station" title={t.flKmPerL} right={f.kmPerL == null ? t.flNotSet : `${t.n(f.kmPerL)} ${t.km}`} onPress={edit ? () => setOpen('km') : undefined} />
        <Row icon="wrench" title={t.flNextService} right={f.serviceDue == null ? t.flNotSet : t.date(f.serviceDue - 1)} onPress={edit ? () => setOpen('service') : undefined} />
      </Rows>
      <Toggle label={t.flBlockTrips} sub={t.flBlockMore} value={!!f.blocked} disabled={!edit || act.busy} onChange={(v) => patch({ blocked: v })} />

      {type?.seats ? (b.trip?.seats ? <Rows><Row first icon="seat-passenger" title={t.flSeatsOut} sub={t.flSeatsOutSub} onPress={() => nav.push(BusSeats, { busId: id, tripId: b.trip.id, name: b.name })} /></Rows> : <Hint size={14}>{t.flSeatsWhenTrip}</Hint>) : null}

      {edit && <Papers kind="bus_paper" owner={id} />}
      {edit && <Btn kind="plain" icon="minus" label={t.flTurnOff} onPress={() => setOpen('off')} />}
      {edit && <Btn kind="bad" icon="delete-outline" label={t.flRemoveBus} onPress={() => setOpen('delete')} />}

      {open === 'name' && <NameForm b={b} onClose={() => setOpen(null)} onDone={d.reload} />}
      {open === 'km' && <KmForm id={id} now={f.kmPerL} onClose={() => setOpen(null)} onDone={d.reload} />}
      {open === 'service' && <ServiceForm id={id} now={f.serviceDue} onClose={() => setOpen(null)} onDone={d.reload} />}
      {open === 'off' && <Confirm title={`${t.flTurnOff}: ${b.name}`} text={t.flTurnOffSure} label={t.flTurnOff} work={() => setActive(id, false)} onClose={() => setOpen(null)} onDone={() => { d.reload(); nav.back(); }} />}
      {open === 'delete' && <DeleteAsk kind="bus" id={id} title={`${t.flRemoveBus}: ${b.name}`} path={`/admin/buses/${id}`} onClose={() => setOpen(null)} onDone={() => { d.reload(); nav.back(); }} />}
    </Screen>
  );
}

function NameForm({ b, onClose, onDone }) {
  const t = useWords(), [name, setName] = useState(b.name), [plate, setPlate] = useState(b.plate ?? '');
  const fault = () => firstFault(!name.trim() && 'required', plate.trim().length < 2 && 'flPlateShort');
  return (
    <FormSheet title={t.flNamePlate} fault={fault} save={() => api(`/admin/buses/${b.busId}`, { method: 'PATCH', body: { name: name.trim(), plate: plate.trim() } })} onClose={onClose} onDone={onDone}>
      <TextField label={t.name} value={name} onChangeText={setName} maxLength={60} />
      <TextField label={t.flPlate} autoCapitalize="characters" value={plate} onChangeText={setPlate} maxLength={30} />
    </FormSheet>
  );
}
function KmForm({ id, now, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(now == null ? '' : String(now));
  return (
    <FormSheet title={t.flKmPerL} lead={t.flKmLead} fault={() => numberFault(v, { min: 0.1, max: 100 })} save={() => api(`/admin/buses/${id}`, { method: 'PATCH', body: { km_per_l: numberOf(v) } })} onClose={onClose} onDone={onDone}>
      <NumberField label={`${t.flKmPerL} (${t.optional})`} placeholder={t.flNotSet} value={v} onChangeText={setV} />
    </FormSheet>
  );
}
function ServiceForm({ id, now, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(lastDayOf(now));
  return (
    <FormSheet title={t.flNextService} lead={t.flServiceLead} fault={() => (v.trim() && !isDay(v) ? 'badDate' : '')} save={() => api(`/admin/buses/${id}`, { method: 'PATCH', body: { service_due: v.trim() ? endOfDay(v) : null } })} onClose={onClose} onDone={onDone}>
      <DateField label={`${t.flNextService} (${t.optional})`} value={v} onChangeText={setV} />
    </FormSheet>
  );
}

/** "Sure?" before deleting, with what is deleted with it and what stays (as the server says, /admin/links). */
export function DeleteAsk({ kind, id, title, path, label, onClose, onDone }) {
  const t = useWords(), { data } = useGet(`/admin/links/${kind}/${id}`);
  const goes = data?.onDelete ?? [], stays = data?.onKeep ?? [];
  const text = [t.removeSure, goes.length && `${t.flGoesWith}: ${goes.join(', ')}.`, stays.length && `${t.flStays}: ${stays.join(', ')}.`, data && !goes.length && !stays.length && t.flNothingWith].filter(Boolean).join('\n\n');
  return <Confirm title={title} text={text} label={label ?? t.remove} work={() => api(path, { method: 'DELETE' })} onClose={onClose} onDone={onDone} />;
}
