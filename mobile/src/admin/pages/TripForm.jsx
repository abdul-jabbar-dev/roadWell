// A new trip (web: Trips.jsx, NewTrip): its kind, the vehicle, the route or the places of a trip without one, the times of its
// stops, the driver, the seats it offers and the parcels it takes. The server judges every vehicle and driver by the rules of a
// trip while the form is filled (/admin/trips/check), plans the way (/admin/plan) and starts it (/admin/trips).
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Choice, Foot, Head, Hint, Icon, Pill, Row, Rows, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { troubleOf } from '../../common/words.js';
import { useColors } from '../../common/look.js';
import { useGet, useLive } from '../live.js';
import { fill } from './company.sums.js';
import '../words/company.js';
import { useNav } from '../nav.jsx';
import { Confirm, NumberField, Picker, Screen, TextField, TimeField, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { numberOf } from '../sums.js';
import { Checks, optionOf } from './TripChange.jsx';
import { KINDS, badTimeAt, checkBody, forCargo, forPeople, judged, lateAt, startBody, suits, timesOf, toInput } from './trips.sums.js';
import Trip from './Trip.jsx';

const NO_ROUTE = 'none';
const KIND_WORD = { passenger: ['passenger', 'trKindPassenger'], parcel: ['parcel', 'trKindParcel'], mixed: ['mixed', 'trKindMixed'], charter: ['charter', 'trKindCharter'] };
const list = (d) => (Array.isArray(d) ? d : []);
const kg = (n) => Math.round((n ?? 0) * 10) / 10;

/** `prefill`: { route, direction, bus, driver, type } of a trip that another page wants started. */
export default function TripForm({ prefill }) {
  const t = useWords(), c = useColors(), nav = useNav(), place = usePlace(), act = useAct(), buses = useLive((s) => s.buses);
  const dayPlan = useGet('/me').data?.dayPlan;
  const types = useGet('/admin/types'), users = useGet('/admin/users'), routesGot = useGet('/routes'), base = useGet('/base').data, saved = useGet('/places');
  const [f, setF] = useState({ type: prefill?.type ?? 'passenger', bus: prefill?.bus ?? null, driver: prefill?.driver ?? null, direction: prefill?.direction ?? 'incoming', route: prefill?.route != null ? String(prefill.route) : null, seats: '', note: '', audience: 'all', auto: {}, missing: [] });
  const [spots, setSpots] = useState(null), [typed, setTyped] = useState({}), [plan, setPlan] = useState(null), [planError, setPlanError] = useState(''), [fit, setFit] = useState(null), [picked, setPicked] = useState([]), [leaving, setLeaving] = useState(false), dirty = useRef(false);
  const change = (patch) => { dirty.current = true; setF((x) => ({ ...x, ...patch })); };

  const kindOf = (b) => list(types.data).find((x) => x.id === b?.typeId) ?? null;
  const fleet = useMemo(() => [...buses.values()].filter((b) => !b.guest && place.inPlace(b.branchId)).sort((a, b) => String(a.name).localeCompare(String(b.name))), [buses, place.id]); // eslint-disable-line
  const drivers = useMemo(() => list(users.data).filter((u) => u.role === 'driver' && u.status !== 'pending' && place.inPlace(u.branchId)), [users.data, place.id]); // eslint-disable-line
  const usable = useMemo(() => list(routesGot.data).filter((r) => r.stops?.length > 1 && place.inPlace(r.branch_id)), [routesGot.data, place.id]); // eslint-disable-line
  const places = list(saved.data).filter((p) => p.branchId == null || place.inPlace(p.branchId));
  const bus = fleet.find((b) => b.busId === f.bus), kind = kindOf(bus), free = f.route === NO_ROUTE, route = usable.find((r) => String(r.id) === f.route);
  const people = forPeople(f.type), cargo = forCargo(f.type);
  const busyDrivers = useMemo(() => new Set([...buses.values()].filter((b) => b.trip).map((b) => b.driverId)), [buses]);

  const parcelsGot = useGet(cargo ? '/admin/parcels' : null), loadable = list(parcelsGot.data).filter((p) => p.status === 'waiting' && !p.forLink && (p.branchId == null || place.inPlace(p.branchId)));
  const weight = loadable.filter((p) => picked.includes(p.id)).reduce((n, p) => n + (p.weightKg ?? 0), 0), over = kind?.loadKg != null ? weight - kind.loadKg : 0;

  // The way: the route in this direction, or the places of a trip without one. Only where they are matters, not their names.
  const where = free ? (spots ?? []).map((p) => `${p.lat},${p.lng}`).join(';') : '';
  useEffect(() => {
    setPlan(null); setPlanError('');
    const body = free ? (spots?.length > 1 ? { route_id: null, points: spots.map(({ lat, lng }, i) => ({ name: `Place ${i + 1}`, lat, lng })) } : null) : route ? { route_id: route.id, direction: f.direction } : null;
    if (!body) return undefined;
    let old = false;
    api('/admin/plan', { method: 'POST', body }).then((p) => !old && setPlan(p), (e) => !old && setPlanError(troubleOf(e)));
    return () => { old = true; };
  }, [route?.id, f.direction, free, where]); // eslint-disable-line

  // The server's judgement, again whenever a choice changes; the start itself still says what is wrong.
  const asked = JSON.stringify(checkBody(f, plan, typed, kind));
  useEffect(() => {
    let old = false;
    const wait = setTimeout(() => api('/admin/trips/check', { method: 'POST', body: JSON.parse(asked) }).then((x) => !old && setFit(x), () => !old && setFit(null)), 300);
    return () => { old = true; clearTimeout(wait); };
  }, [asked]);
  const stopped = fit?.checks?.some((c) => c.level === 'stop');

  const chooseType = (type) => { change({ type, bus: suits(type, kind) ? f.bus : null }); if (!forCargo(type)) setPicked([]); };
  /** The vehicle's usual driver and route are filled in; one that is not free now stays empty, to be chosen by hand. */
  const chooseBus = (id) => {
    const b = fleet.find((x) => x.busId === id), d = drivers.find((x) => x.id === b?.defaultDriverId);
    const usual = { driver: d && !busyDrivers.has(d.id) ? d.id : null, route: usable.some((r) => r.id === b?.defaultRouteId) ? String(b.defaultRouteId) : null };
    const pick = (k) => (k === 'route' && f.route === NO_ROUTE ? f.route : null) ?? usual[k] ?? (f[k] !== f.auto[k] ? f[k] : null);
    const next = { driver: pick('driver'), route: pick('route') };
    const missing = [b?.defaultDriverId && !usual.driver && 'trUsualDriverBusy', b?.defaultRouteId && !usual.route && 'trUsualRouteEmpty'].filter(Boolean);
    change({ ...next, bus: id, seats: '', auto: usual, missing, audience: b?.audience ?? 'all' });
    if (next.route !== f.route) setTyped({});
  };
  const chooseRoute = (v) => { change({ route: v }); setTyped({}); setSpots(v === NO_ROUTE ? spots ?? [] : null); };
  const addSpot = (p) => p && setSpots((l) => ((l ?? []).length < 20 ? [...(l ?? []), { key: ((l ?? []).at(-1)?.key ?? 0) + 1, name: String(p.name ?? '').slice(0, 80), lat: p.lat, lng: p.lng }] : l));

  const times = plan ? timesOf(plan.stops, typed) : [], late = plan ? lateAt(times) : -1;
  const nameAt = (i) => spots?.[i]?.name?.trim() ?? '';
  const copyLast = () => {
    const last = plan.last, at = new Map(last.stops.map((s) => [s.id, toInput(s.at)]));
    setTyped(Object.fromEntries(plan.stops.filter((s) => s.id > 0 && at.has(s.id)).map((s) => [s.id, at.get(s.id)])));
    const lastBus = fleet.find((b) => b.busId === last.bus_id && !b.trip);
    change({ audience: last.audience ?? 'all', driver: f.driver ?? (drivers.some((d) => d.id === last.driver_id) && !busyDrivers.has(last.driver_id) ? last.driver_id : null), bus: f.bus ?? lastBus?.busId ?? null });
  };

  const fault = () => {
    if (!f.bus) return 'trChooseVehicle';
    if (!f.route) return 'trChooseRoute';
    if (!f.driver) return 'trChooseDriver';
    if (!plan) return free ? 'trTwoPlaces' : 'trNoPlanYet';
    if (bus?.trip || bus?.status === 'broken' || !suits(f.type, kind) || judged(fit, 'buses', f.bus).stop) return 'trVehicleNo';
    if (busyDrivers.has(f.driver) || judged(fit, 'drivers', f.driver).stop) return 'trDriverNo';
    if (free && spots.some((p) => !p.name.trim())) return 'trNameEvery';
    if (badTimeAt(plan.stops, typed) >= 0) return 'badTime';
    if (late > 0) return 'trEarlier';
    if (people && kind && f.seats !== '') { const n = numberOf(f.seats); if (!Number.isInteger(n) || n < 0 || n > (kind.seats ?? 0)) return 'badNumber'; }
    if (over > 0.001) return 'trTooHeavy';
    if (stopped) return 'trNotPossibleMore';
    return '';
  };
  const start = () => {
    const wrong = fault();
    if (wrong) return act.setError(wrong);
    return act.run(async () => {
      const { id, filled } = await api('/admin/trips', { method: 'POST', body: startBody(f, plan, typed, kind, (spots ?? []).map((p) => p.name)) });
      // The trip runs now. A parcel that could not go on it (somebody else took it) stays in the list, and we say so.
      const left = [], on = cargo && filled?.parcels ? list(await api('/admin/parcels').catch(() => [])).filter((p) => p.tripId === id).map((p) => p.id) : [];
      for (const p of cargo ? picked.filter((x) => !on.includes(x)) : []) await api(`/admin/parcels/${p}/load`, { method: 'POST', body: { trip_id: id } }).catch((e) => left.push(`#${p}: ${t.say(troubleOf(e))}`));
      const note = filled ? [filled.seats > 0 && `${t.trSeatsGiven}: ${t.n(filled.seats)}.`, filled.parcels > 0 && `${t.trParcelsGotOn}: ${t.n(filled.parcels)}.`, filled.left?.length > 0 && `${t.trNotOnIt}: ${filled.left.join('; ')}.`].filter(Boolean).join(' ') : '';
      nav.back();
      nav.push(Trip, { id, started: { note, error: left.length ? `${t.trSomeParcelsLeft} ${left.join('. ')}` : '' } });
    });
  };
  const later = plan && times[0] - Date.now() > 300_000;

  const busOptions = fleet.map((b) => {
    const k = kindOf(b), no = b.trip ? t.trOnTrip : b.status === 'broken' ? t.broken : !suits(f.type, k) ? (k ? t.trNotMadeFor : t.trNoType) : null, x = judged(fit, 'buses', b.busId);
    const o = optionOf(t, x, b.busId, `${b.name}, ${b.plate}`);
    return { ...o, label: no ? `${b.name}, ${b.plate} (${no})` : o.label, sub: [k && [k.name, k.seats && `${t.n(k.seats)} ${t.trSeatsWord}`, k.loadKg && t.amount(k.loadKg, 'kg')].filter(Boolean).join(', '), o.sub].filter(Boolean).join(' · ') || undefined };
  });
  const driverOptions = drivers.map((d) => { const o = optionOf(t, judged(fit, 'drivers', d.id), d.id, d.name); return busyDrivers.has(d.id) ? { ...o, label: `${d.name} (${t.trOnTrip})` } : { ...o, sub: [d.tripPhone ?? d.phone, o.sub].filter(Boolean).join(' · ') || undefined }; });
  const routeOptions = [{ value: NO_ROUTE, label: t.trNoRoute, sub: t.trNoRouteSub }, ...usable.map((r) => ({ value: String(r.id), label: r.name, sub: `${t.n(r.stops.length)} ${t.few(r.stops.length, t.stopsWord)}` }))];
  const back = () => (dirty.current ? setLeaving(true) : nav.back());

  return (
    <Screen title={t.trNew}>
      <Picker label={t.trKind} value={f.type} onChange={chooseType} options={KINDS.map((k) => ({ value: k, label: t[KIND_WORD[k][0]], sub: t[KIND_WORD[k][1]] }))} />
      <Picker label={t.trVehicle} value={f.bus} onChange={chooseBus} options={busOptions} />
      {!fleet.some((b) => suits(f.type, kindOf(b))) && fleet.length > 0 ? <Hint>{t.trNoVehicleFor}</Hint> : null}
      {!fleet.length ? <Hint>{t.trNoVehicles}</Hint> : null}
      {f.missing.length > 0 && <Card><T>{f.missing.map((k) => t[k]).join('. ')}.</T></Card>}
      {!free && <Choice options={[['incoming', t.trIncoming], ['outgoing', t.trOutgoing]]} value={f.direction} onChange={(direction) => { change({ direction }); setTyped({}); }} />}
      <Picker label={t.route} value={f.route} onChange={chooseRoute} options={routeOptions} />
      {!usable.length && routesGot.data ? <Hint>{t.trNoRoutesYet}</Hint> : null}

      {free && (
        <Card>
          <Hint>{!spots?.length ? t.trWhereStart : spots.length === 1 ? t.trWhereGo : t.trMorePlaces}</Hint>
          {spots?.map((p, i) => (
            <View key={p.key} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              <View style={{ flex: 1 }}><TextField label={`${t.n(i + 1)}. ${i ? t.trDeliverTo : t.trStartFrom}`} value={p.name} maxLength={80} onChangeText={(name) => { dirty.current = true; setSpots(spots.map((x) => (x === p ? { ...x, name } : x))); }} /></View>
              <Btn small kind="plain" icon="close" accessibilityLabel={`${t.remove} ${t.n(i + 1)}`} onPress={() => { setTyped({}); setSpots(spots.filter((x) => x !== p)); }} />
            </View>
          ))}
          {base && !spots?.length && <Btn small kind="plain" icon="map-marker" label={`${t.trStartAt} ${base.name}`} onPress={() => addSpot(base)} />}
          {places.length > 0 && (spots?.length ?? 0) < 20 && <Picker label={t.trAddSaved} value={null} none={t.choose} onChange={(v) => addSpot(places.find((p) => p.id === v))} options={places.map((p) => ({ value: p.id, label: p.name }))} />}
          <Hint size={14}>{t.trMapOnWeb}</Hint>
        </Card>
      )}

      {(route || (free && spots?.length > 1)) && !plan && !planError ? <Hint>{t.trPlanning}</Hint> : null}
      {planError ? <Hint>{t.say(planError)}</Hint> : null}
      {plan?.last && !free && <Btn small kind="plain" icon="history" label={`${t.trUseLast} (${t.at(plan.last.stops[0]?.at)})`} onPress={copyLast} />}
      {plan && (
        <>
          <Head right={<Hint>{t.far(plan.meters ?? 0)}</Hint>}>{free ? t.trTimes : f.direction === 'outgoing' ? t.trOutgoing : t.trIncoming}</Head>
          <Rows>
            {plan.stops.map((s, i) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
                <View style={{ flex: 1 }}><T w={600}>{free ? nameAt(i) || `${t.trPlace} ${t.n(i + 1)}` : s.name}</T>{s.id < 0 && !free ? <Hint size={14}>{t.trNewStop}</Hint> : null}{late === i ? <Hint size={14} c="badFg">{t.trEarlier}</Hint> : null}</View>
                <View style={{ width: 120 }}><TimeField label={`${t.time}`} value={typed[s.id] ?? toInput(times[i])} onChangeText={(v) => { dirty.current = true; const { [s.id]: _, ...rest } = typed; setTyped(v.trim() ? { ...rest, [s.id]: v } : rest); }} hint={null} /></View>
              </View>
            ))}
          </Rows>
          <Hint>{t.trTimesHint}{!typed[plan.stops[0].id] ? ` ${t.trStartsNow}` : ''}</Hint>
          {!free && <Hint size={14}>{t.trPathOnWeb}</Hint>}
          {(plan.custom || free) && <TextField label={`${t.trReason} (${t.optional})`} placeholder={t.trReasonLike} value={f.note} maxLength={200} onChangeText={(note) => change({ note })} />}
        </>
      )}

      <Picker label={t.trDriver} value={f.driver} onChange={(driver) => change({ driver })} options={driverOptions} />
      {!drivers.length && users.data ? <Hint>{t.trNoDrivers}</Hint> : null}
      {people && kind ? <NumberField label={`${t.trSeatsOffered} (${t.trItHas} ${t.n(kind.seats ?? 0)})`} placeholder={t.trAllWork} value={f.seats} onChangeText={(seats) => change({ seats })} /> : null}
      {people && bus && !kind ? <Hint>{t.trNoSeatCount}</Hint> : null}

      {cargo && (
        <>
          <Head>{t.trParcelsTake}</Head>
          {!loadable.length ? <Hint>{parcelsGot.data ? t.trNoParcelWaits : t.wait}</Hint> : (
            <Rows>
              {loadable.map((p, i) => { const on = picked.includes(p.id); return <Row key={p.id} first={!i} title={`#${p.id} ${p.item ?? ''}`} sub={[p.dropoff, t.amount(kg(p.weightKg), 'kg'), p.cod > 0 && t.taka(p.cod)].filter(Boolean).join(' · ')} chevron={false} right={<Icon name={on ? 'check-circle' : 'circle-outline'} c={on ? 'okFg' : 'muted'} />} onPress={() => { dirty.current = true; setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id]); }} />; })}
            </Rows>
          )}
          {kind?.loadKg != null && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T>{t.amount(kg(weight), 'kg')} / {t.amount(kind.loadKg, 'kg')}</T><Pill tone={over > 0.001 ? 'bad' : 'ok'}>{over > 0.001 ? `${t.amount(kg(over), 'kg')} ${t.trTooMuch}` : t.trWithin}</Pill></View>}
        </>
      )}

      {(f.bus || f.driver) && fit ? <Checks checks={fit.checks} fine={f.bus && f.driver && f.route ? t.trNothingAgainst : null} /> : null}
      {dayPlan ? <Hint>{fill(t.coDayNote, { n: t.n(dayPlan.hours) })}</Hint> : null}
      <Foot error={act.error} busy={act.busy} onBack={back} back={t.cancel} label={later ? `${t.trStartAtTime} ${t.at(times[0])}` : t.trStartNow} onPress={start} />
      {leaving && <Confirm title={t.trLeaveSure} text={t.trLeaveMore} label={t.trLeave} work={async () => {}} onClose={() => setLeaving(false)} onDone={nav.back} />}
    </Screen>
  );
}
