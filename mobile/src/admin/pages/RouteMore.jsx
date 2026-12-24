// About one route: its regular riders, its rules, and which riders see it. As on the web (Rules.jsx, Sight.jsx).
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Empty, Foot, Head, Hint, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { FormSheet, InfoRow, List, Loading, Picker, Screen, SearchBox, Toggle, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { fits } from '../sums.js';
import { TRIP_KINDS, rulesFault, sightBody } from './routes.sums.js';
import { fresh, usePeople, useRoutes } from './RouteBits.jsx';
import '../words/routes.js';

const list = (x) => (Array.isArray(x) ? x : []);
const WAY = { incoming: 'toBase', outgoing: 'fromBase' };

// ---------- regular riders ----------
export function RouteRiders({ route }) {
  const t = useWords(), place = usePlace(), edit = place.can('trips'), got = useGet(`/admin/routes/${route.id}/riders`);
  const people = usePeople(edit), riders = list(got.data), [open, setOpen] = useState(null), act = useAct();
  const free = useMemo(() => people.filter((u) => u.role === 'rider' && u.status !== 'pending' && place.inPlace(u.branchId) && !riders.some((r) => r.id === u.id)), [people, riders, place.id]); // eslint-disable-line
  const add = (id) => id && act.run(async () => { await api(`/admin/routes/${route.id}/riders/${id}`, { method: 'PUT', body: {} }); got.reload(); });
  return (
    <Screen title={t.rtRiders} refresh={got.reload}>
      <Hint>{route.name}</Hint>
      <Loading got={got}>
        {!riders.length && <Card><Empty icon="account-group" title={t.rtNoRiders} more={route.rules?.auto_seats ? t.rtRidersAuto : t.rtRidersHow} /></Card>}
        {riders.length > 0 && <List items={riders} max={50} row={(r, first) => (
          <Row key={r.id} first={first} title={r.name} sub={[r.memberId, r.stop ?? t.rtNoStop, t[WAY[r.direction]] ?? t.rtBothWays].filter(Boolean).join(', ')} chevron={edit} onPress={edit ? () => setOpen(r) : undefined} />
        )} />}
        {edit && free.length > 0 && <Picker label={t.rtAddRider} value={null} options={free.map((u) => ({ value: u.id, label: u.name, sub: u.memberId || u.email || undefined }))} onChange={add} />}
        {act.error ? <T c="badFg">{t.say(act.error)}</T> : null}
      </Loading>
      {open && <RiderForm route={route} r={open} onClose={() => setOpen(null)} onDone={() => got.reload()} />}
    </Screen>
  );
}
function RiderForm({ route, r, onClose, onDone }) {
  const t = useWords(), [stop, setStop] = useState(r.stopId ?? null), [way, setWay] = useState(r.direction ?? null), act = useAct();
  const stops = list(route.stops).slice(0, -1); // not the end
  const go = (work) => async () => { if (await act.run(work)) { onClose(); onDone(); } };
  const path = `/admin/routes/${route.id}/riders/${r.id}`;
  return (
    <Sheet title={r.name} lead={route.name} busy={act.busy} onClose={onClose} foot={<Foot error={act.error} onBack={onClose} busy={act.busy} label={t.save} onPress={go(() => api(path, { method: 'PUT', body: { stop_id: stop, direction: way } }))} />}>
      <Picker label={t.rtTheirStop} value={stop} none={t.rtNoStop} options={stops.map((s) => ({ value: s.id, label: s.name }))} onChange={setStop} />
      <Picker label={t.rtWhichWay} value={way} none={t.rtBothWays} options={[{ value: 'incoming', label: t.toBase }, { value: 'outgoing', label: t.fromBase }]} onChange={setWay} />
      <Btn small kind="bad" icon="delete-outline" label={t.rtNotRegular} busy={act.busy} onPress={go(() => api(path, { method: 'DELETE' }))} />
    </Sheet>
  );
}

// ---------- rules ----------
const RULE_KEYS = ['kinds', 'types', 'drivers', 'auto_seats', 'auto_parcels', 'members_only'];
export function RouteRules({ id }) {
  const t = useWords(), place = usePlace(), got = useRoutes(place), route = got.routes.find((r) => r.id === id);
  const types = list(useGet('/admin/types').data), people = usePeople(), drivers = people.filter((u) => u.role === 'driver');
  const [edit, setEdit] = useState(false), r = route?.rules;
  const names = (ids, from) => (Array.isArray(ids) ? ids.map((x) => from.find((y) => y.id === x)?.name).filter(Boolean).join(', ') : t.rtAny);
  return (
    <Screen title={t.rtRules} refresh={got.reload}>
      {route && <Hint>{route.name}</Hint>}
      <Loading got={got}>
        {!r ? <Card><Empty icon="gavel" title={t.rtGone} /></Card> : <>
          <Rows>
            <InfoRow first label={t.rtKinds} value={Array.isArray(r.kinds) ? r.kinds.map((k) => t[k] ?? k).join(', ') : t.rtAny} />
            <InfoRow label={t.rtVehicles} value={names(r.types, types)} />
            <InfoRow label={t.rtDrivers} value={names(r.drivers, drivers)} />
            <InfoRow label={t.rtOnStart} value={[r.auto_seats && t.rtAutoSeats, r.auto_parcels && t.rtAutoParcels].filter(Boolean).join('. ') || t.rtNothingAuto} />
            <InfoRow label={t.seats} value={r.members_only ? t.rtMembersOnly : t.rtAnyBooks} />
          </Rows>
          {place.can('routes') && <View><Btn small kind="plain" icon="pencil-outline" label={t.rtChangeRules} onPress={() => setEdit(true)} /></View>}
          <Hint size={14}>{t.rtRulesNote}</Hint>
        </>}
      </Loading>
      {edit && r && <RulesForm route={route} types={types} drivers={drivers} onClose={() => setEdit(false)} onDone={fresh} />}
    </Screen>
  );
}
/** Anything, or only what is chosen. `value`: null for anything, else the ids. */
function Pick({ label, any, some, options, value, onChange }) {
  return (
    <View style={{ gap: 8 }}>
      <T w={600}>{label}</T>
      <Choice options={[['any', any], ['some', some]]} value={value ? 'some' : 'any'} onChange={(k) => onChange(k === 'any' ? null : [])} />
      {value && <Picker many label={some} value={value} options={options} onChange={onChange} />}
    </View>
  );
}
function RulesForm({ route, types, drivers, onClose, onDone }) {
  const t = useWords(), [r, setR] = useState(() => Object.fromEntries(RULE_KEYS.map((k) => [k, route.rules[k] ?? (k.includes('_') ? false : null)])));
  const set = (k) => (v) => setR((x) => ({ ...x, [k]: v }));
  return (
    <FormSheet title={t.rtRules} lead={route.name} label={t.rtSaveRules} fault={() => rulesFault(r)} onClose={onClose} onDone={onDone} save={() => api(`/admin/routes/${route.id}/rules`, { method: 'PUT', body: r })}>
      <Head>{t.rtWhoDrives}</Head>
      <Pick label={t.rtKinds} any={t.rtAnyKind} some={t.rtOnlyKinds} options={TRIP_KINDS.map((k) => ({ value: k, label: t[k] }))} value={r.kinds} onChange={set('kinds')} />
      <Pick label={t.rtVehicles} any={t.rtAnyVehicle} some={t.rtOnlyTypes} options={types.map((x) => ({ value: x.id, label: x.name, sub: [x.seats && `${t.n(x.seats)} ${t.seats}`, x.loadKg && `${t.n(x.loadKg)} ${t.rtKg}`].filter(Boolean).join(' + ') || undefined }))} value={r.types} onChange={set('types')} />
      <Pick label={t.rtDrivers} any={t.rtAnyDriver} some={t.rtOnlyDrivers} options={drivers.map((d) => ({ value: d.id, label: d.name }))} value={r.drivers} onChange={set('drivers')} />
      <Head>{t.rtOnStart}</Head>
      <Toggle label={t.rtAutoSeats} sub={t.rtAutoSeatsMore} value={r.auto_seats} onChange={set('auto_seats')} />
      <Toggle label={t.rtAutoParcels} sub={t.rtAutoParcelsMore} value={r.auto_parcels} onChange={set('auto_parcels')} />
      <Head>{t.rtBooking}</Head>
      <Toggle label={t.rtMembersOnly} sub={t.rtMembersOnlyMore} value={r.members_only} onChange={set('members_only')} />
    </FormSheet>
  );
}

// ---------- who sees it ----------
const MOST = 8;
export function RouteSight({ id, name, kind = 'route' }) {
  const t = useWords(), place = usePlace(), edit = place.can('routes'), got = useGet(`/admin/sight/${kind}/${id}`, { lasting: false });
  const people = usePeople(edit), act = useAct(), [q, setQ] = useState(''), [open, setOpen] = useState(null);
  const d = got.data, shown = list(d?.people), only = !!d && (d.goods || d.others === 'none');
  const save = (more) => act.run(async () => { await api(`/admin/sight/${kind}/${id}`, { method: 'PUT', body: sightBody({ ...d, ...more }) }); got.reload(); });
  const found = useMemo(() => (q.trim() ? people.filter((u) => u.role === 'rider' && u.status !== 'pending' && !shown.some((p) => p.id === u.id) && fits(q, u.name, u.memberId, u.email)) : []), [q, people, shown]);
  return (
    <Screen title={t.rtWhoSees} refresh={got.reload}>
      <Hint>{name}</Hint>
      <Loading got={got}>
        {d && <>
          {d.goods ? <Hint>{t.rtGoodsSight}</Hint> : <>
            {edit ? <Choice options={[['all', t.rtEveryRider], ['none', t.rtOnlyChosen]]} value={d.others} onChange={(others) => save({ others })} /> : <T w={600}>{d.others === 'none' ? t.rtOnlyChosen : t.rtEveryRider}</T>}
            {!only && <Toggle label={t.rtHideNew} disabled={!edit} value={d.hideNew} onChange={(hideNew) => save({ hideNew })} />}
            <Hint size={14}>{only ? (shown.some((p) => p.says === 'show') ? t.rtNobodyElse : t.rtNobodyChosen) : d.hideNew ? t.rtHideNewMore : t.rtAddToHide}</Hint>
          </>}
          {act.error ? <T c="badFg">{t.say(act.error)}</T> : null}
          {shown.length > 0 && <Rows>{shown.map((p, i) => <Row key={p.id} first={!i} title={p.name} sub={p.memberId ?? p.email ?? undefined} right={p.says === 'show' ? t.rtSees : t.rtNotSees} chevron={edit} onPress={edit ? () => setOpen(p) : undefined} />)}</Rows>}
          {edit && <>
            <SearchBox value={q} onChange={setQ} label={t.rtFindRider} />
            {found.length > 0 && <Rows>{found.slice(0, MOST).map((u, i) => <Row key={u.id} first={!i} icon="plus" title={u.name} sub={[u.memberId, u.email].filter(Boolean).join(', ') || undefined} chevron={false} onPress={() => { setQ(''); save({ people: [...shown, { id: u.id, says: only || d.hideNew ? 'show' : 'hide' }] }); }} />)}</Rows>}
            {q.trim() !== '' && !found.length && <Hint size={14}>{t.rtNoSuchRider}</Hint>}
            {found.length > MOST && <Hint size={14}>{t.rtWriteMore}</Hint>}
          </>}
        </>}
      </Loading>
      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <Choice options={[['show', t.rtSees], ['hide', t.rtNotSees]]} value={open.says} onChange={(says) => { setOpen(null); save({ people: shown.map((x) => (x.id === open.id ? { ...x, says } : x)) }); }} />
          <Btn small kind="bad" icon="delete-outline" label={t.rtTakeOff} onPress={() => { setOpen(null); save({ people: shown.filter((x) => x.id !== open.id) }); }} />
        </Sheet>
      )}
    </Screen>
  );
}
