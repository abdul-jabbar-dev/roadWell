// The vehicles of the place: what each one is, who drives it usually, its state now and what ends soon. One opens its own page.
// From here: transport types, vendors, papers that end, and (with costs on) fuel and trip costs. As web/src/Admin.jsx Buses.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Hint, Pill, Row, Rows, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { FormSheet, List, Loading, Picker, Screen, SearchBox, TextField, useSearch } from '../kit.jsx';
import { busBody, serviceSoon } from './fleet.sums.js';
import { branchOptions, showsBranches, useCapacity, useFleet } from './FleetData.jsx';
import { Thumb, usePictures } from './FleetMedia.jsx';
import FleetBus, { BUS_ICONS, nowOf } from './FleetBus.jsx';
import FleetTypes from './FleetTypes.jsx';
import VehiclePlaces from './VehiclePlaces.jsx';
import VendorList from './VendorList.jsx';
import FleetPapers from './FleetPapers.jsx';
import { FuelPage, CostPage } from './FleetMoney.jsx';
import '../words/fleet.js';

export default function Transport() {
  const t = useWords(), nav = useNav(), d = useFleet(), { place } = d, me = useLive((s) => s.me), pics = usePictures('bus');
  const [adding, setAdding] = useState(false);
  const soon = useMemo(() => serviceSoon(d.list, d.facts), [d.list, d.facts]);
  const [q, setQ, shown] = useSearch(d.list, (b) => [b.name, b.plate, b.trip?.driverName, d.routes.find((r) => r.id === b.defaultRouteId)?.name, d.drivers.find((u) => u.id === b.defaultDriverId)?.name]);
  const edit = place.can('buses'), costs = !!me?.org?.costs;
  const reload = () => { d.reload(); pics.reload(); };
  return (
    <Screen title={t.pgTransport} refresh={reload}>
      <Rows>
        <Row first icon="bus-side" title={t.flTypes} sub={t.flTypesSub} onPress={() => nav.push(FleetTypes)} />
        {edit && <Row icon="office-building" title={t.flVendors} sub={t.flVendorsSub} onPress={() => nav.push(VendorList)} />}
        {edit && <Row icon="calendar-clock" title={t.flCompliance} sub={t.flComplianceSub} onPress={() => nav.push(FleetPapers)} />}
        {edit && costs && <Row icon="gas-station" title={t.flFuel} sub={t.flFuelSub} onPress={() => nav.push(FuelPage)} />}
        {edit && costs && <Row icon="cash" title={t.flCost} sub={t.flCostSub} onPress={() => nav.push(CostPage)} />}
      </Rows>
      {soon.length > 0 && <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Pill tone="warn">{t.flServiceDue}</Pill><Hint style={{ flex: 1 }}>{soon.map((b) => `${b.name}, ${t.date(d.facts.get(b.busId).serviceDue - 1)}`).join('; ')}</Hint></Card>}
      {edit && <Btn icon="plus" label={t.flAddBus} onPress={() => setAdding(true)} />}
      <Hint size={14}>{t.flUsualHint}</Hint>
      <Loading got={d.got}>
        {d.list.length > 6 && <SearchBox value={q} onChange={setQ} label={t.flFindBus} />}
        <List items={shown} max={60} empty={q ? t.notFound : t.flNoBuses} row={(b, first) => <BusRow key={b.busId} b={b} first={first} pic={pics.of(b.busId)} d={d} onPress={() => nav.push(FleetBus, { id: b.busId })} />} />
      </Loading>
      {edit && <VehiclePlaces off onDone={d.reload} />}
      {adding && <AddBus d={d} onClose={() => setAdding(false)} onDone={d.reload} />}
    </Screen>
  );
}

function BusRow({ b, first, pic, d, onPress }) {
  const t = useWords(), f = d.facts.get(b.busId) ?? {}, [tone, word] = nowOf(b, t);
  const driver = d.drivers.find((u) => u.id === b.defaultDriverId)?.name;
  const sub = [b.plate, b.trip ? b.trip.driverName : driver, f.vendor, f.blocked && t.flBlocked, f.serviceDue != null && f.serviceDue <= Date.now() && t.flServiceOver].filter(Boolean).join(' · ');
  return (
    <Row first={first} title={b.name} sub={sub} onPress={onPress}
      right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Pill tone={tone}>{word}</Pill><Thumb id={pic} icon="bus-side" /></View>} />
  );
}

/** A new vehicle. What is usual for it is filled in for each new trip, and can be changed then. */
function AddBus({ d, onClose, onDone }) {
  const t = useWords(), { place } = d, cap = useCapacity();
  const [f, setF] = useState({ name: '', plate: '', icon: 'bus', audience: 'all', type_id: null, default_route_id: null, default_driver_id: null });
  const [branch, setBranch] = useState(place.home);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const made = busBody(f, branch);
  return (
    <FormSheet title={t.flAddBus} label={t.flAddBusGo} fault={() => made.fault ?? ''} save={() => api('/admin/buses', { method: 'POST', body: made.body })} onClose={onClose} onDone={onDone}>
      <TextField label={t.name} hint={t.flNameHint} placeholder={t.flNameEg} value={f.name} onChangeText={set('name')} maxLength={60} />
      <TextField label={t.flPlate} placeholder="DHAKA-METRO-03" autoCapitalize="characters" value={f.plate} onChangeText={set('plate')} maxLength={30} />
      <Picker label={t.flType} none={t.flNoType} value={f.type_id} onChange={set('type_id')} options={d.types.filter((x) => x.status === 'active').map((x) => ({ value: x.id, label: x.name, sub: cap(x) }))} />
      <Hint size={14}>{t.flUsualTrip}</Hint>
      <Picker label={`${t.route} (${t.optional})`} none={t.none} value={f.default_route_id} onChange={set('default_route_id')} options={d.routes.map((r) => ({ value: r.id, label: r.name }))} />
      <Picker label={`${t.flDriver} (${t.optional})`} none={t.none} value={f.default_driver_id} onChange={set('default_driver_id')} options={d.drivers.map((u) => ({ value: u.id, label: u.name, sub: u.phone }))} />
      <Picker label={t.flIcon} value={f.icon} onChange={set('icon')} options={BUS_ICONS.map(([k, w]) => ({ value: k, label: t[w] }))} />
      <Picker label={t.flFor} value={f.audience} onChange={set('audience')} options={[{ value: 'all', label: t.flEveryone }, { value: 'priority', label: t.flPriority }]} />
      {showsBranches(place) && <Picker label={t.branch} none={place.company ? t.wholeOrg : undefined} value={branch} onChange={setBranch} options={branchOptions(place)} />}
    </FormSheet>
  );
}
