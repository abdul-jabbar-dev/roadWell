// One rider or driver: picture, contact, role, type, branch, a driver's contract and papers, what a rider sees in particular,
// and delete. Every change is sent at once, as the cells of the web's table (web/src/Admin.jsx People, web/src/Sight.jsx SeenBy).
// The server's rules (server/src/api.js): a dispatcher only lets people in; a driver's fixed number is never changed once written.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Pill, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { Call } from '../../common/trips.jsx';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, DateField, FormSheet, Loading, Picker, Screen, TextField, Toggle, useAct } from '../kit.jsx';
import { isDay } from '../sums.js';
import { plainDigits } from '../../common/words.js';
import { endOfDay, lastDayOf, notNamed, phoneFault, SIGHT_RIGHT } from './fleet.sums.js';
import { branchName, branchOptions, EndPill, showsBranches } from './FleetData.jsx';
import { Papers, PictureBox } from './FleetMedia.jsx';
import { DeleteAsk } from './FleetBus.jsx';
import Team from './Team.jsx';
import '../words/fleet.js';

/** The vendors, for those who may see them (the server: need('buses')). */
export function useVendorList() {
  const place = usePlace(), { data } = useGet(place.can('buses') ? '/admin/vendors' : null);
  return Array.isArray(data) ? data : [];
}
const CONTRACT = { permanent: 'flPermanent', contract: 'flContract', temporary: 'flTemporary' };
/** One person in a list. */
export function PersonRow({ u, first, vendors, right, onPress }) {
  const t = useWords(), vendor = u.vendorId ? vendors?.find((v) => v.id === u.vendorId)?.name : null;
  const what = u.role === 'driver' ? [t.flDriver, u.driverType && u.driverType !== 'permanent' && t[CONTRACT[u.driverType]], vendor].filter(Boolean).join(', ') : u.priority ? t.flPriorityRider : t.flRider;
  const sub = [what, u.memberId, u.role === 'driver' && u.phone ? u.phone : u.email, u.accessUntil != null && u.accessUntil <= Date.now() && t.flAccessEnded].filter(Boolean).join(' · ');
  return <Row first={first} title={u.name} sub={sub} right={right} onPress={onPress} />;
}

export default function PersonPage({ id }) {
  const t = useWords(), nav = useNav(), place = usePlace(), got = useGet('/admin/users'), vendors = useVendorList(), act = useAct();
  const [open, setOpen] = useState(null);
  const u = (Array.isArray(got.data) ? got.data : []).find((x) => x.id === id);
  const people = place.can('people'), pending = u?.status === 'pending';
  const patch = (body) => act.run(async () => { await api(`/admin/users/${id}`, { method: 'PATCH', body }); got.reload(); });
  if (!u) return <Screen title={t.pgPeople} refresh={got.reload}><Loading got={got}><Card><Empty icon="account" title={t.notFound} more={t.flGoneMore} /></Card></Loading></Screen>;
  const driver = u.role === 'driver';
  return (
    <Screen title={u.name} refresh={got.reload}>
      <PictureBox kind="avatar" owner={id} edit={people} icon="account" />
      <View style={{ alignItems: 'center', gap: 4 }}>
        <T size={20} w={800} center>{u.name}</T>
        <Hint center>{[u.email, u.memberId && `${t.id} ${u.memberId}`].filter(Boolean).join(' · ')}</Hint>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pill tone={driver ? 'plan' : 'done'}>{driver ? t.flDriver : u.priority ? t.flPriorityRider : t.flRider}</Pill>
          {pending && <Pill tone="warn">{t.flWaitingOne}</Pill>}
          {u.accessUntil != null && <EndPill until={u.accessUntil} />}
        </View>
      </View>
      <Trouble text={act.error} />

      {pending && (
        <Card>
          <T>{t.flAskedToJoin}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small kind="plain" label={t.flTurnAway} disabled={act.busy} onPress={() => setOpen('away')} style={{ flex: 1 }} />
            <Btn small icon="check" label={t.flLetIn} busy={act.busy} onPress={() => patch({ status: 'active' })} style={{ flex: 1.4 }} />
          </View>
        </Card>
      )}

      <Head>{t.flContact}</Head>
      {driver && u.phone ? (
        <Card>
          <T>{`${u.phone} · ${t.flFixed}`}</T>
          <Hint size={14}>{`${t.flForTrips}: ${u.tripPhone ?? t.flTheSame}`}</Hint>
          <Call name={u.name} phone={u.tripPhone ?? u.phone} />
        </Card>
      ) : (
        <Rows><Row first icon="phone" title={t.phone} right={u.phone || t.noPhone} onPress={people ? () => setOpen('phone') : undefined} /></Rows>
      )}
      {!driver && u.phone ? <Call name={u.name} phone={u.phone} /> : null}

      <Head>{t.flRoleHead}</Head>
      <Picker label={t.flRole} disabled={!people || act.busy} value={u.role} onChange={(r) => r !== u.role && setOpen(`role:${r}`)} options={[{ value: 'rider', label: t.flRider }, { value: 'driver', label: t.flDriver }]} />
      {place.company && people && <Rows><Row first icon="key-variant" title={t.flToTeam} sub={t.flToTeamMore} onPress={() => nav.push(Team)} /></Rows>}
      {u.role === 'rider' && <Toggle label={t.flPriorityRider} sub={t.flPriorityMore} value={u.priority} disabled={!people || act.busy} onChange={(v) => patch({ priority: v })} />}
      {driver && (
        <>
          <Picker label={t.flContractWord} disabled={!people || act.busy} value={u.driverType ?? 'permanent'} onChange={(v) => patch({ driver_type: v })} options={Object.entries(CONTRACT).map(([k, w]) => ({ value: k, label: t[w] }))} />
          {vendors.length > 0 && u.driverType !== 'permanent' && <Picker label={t.flVendor} none={t.flNoVendorPick} disabled={!people || act.busy} value={u.vendorId ?? null} onChange={(v) => patch({ vendor_id: v })} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />}
          {(u.driverType !== 'permanent' || u.accessUntil != null) && <Rows><Row first icon="calendar-clock" title={u.accessUntil != null && u.accessUntil <= Date.now() ? t.flAccessEnded : t.flAccessUntil} right={u.accessUntil == null ? t.flNotSet : t.date(u.accessUntil - 1)} onPress={people ? () => setOpen('until') : undefined} /></Rows>}
        </>
      )}
      {showsBranches(place) && (people ? <Picker label={t.branch} none={place.company ? t.wholeOrg : undefined} disabled={act.busy} value={u.branchId ?? null} onChange={(b) => patch({ branch_id: b })} options={branchOptions(place)} />
        : <Rows><Row first icon="office-building" title={t.branch} right={branchName(place, u.branchId, t)} /></Rows>)}

      {driver && people && <Papers kind="person_paper" owner={id} />}
      {u.role === 'rider' && !pending && <RiderSight id={id} />}
      {people && !pending && <Btn kind="bad" icon="delete-outline" label={t.flRemovePerson} onPress={() => setOpen('delete')} />}

      {open === 'phone' && <PhoneForm u={u} onClose={() => setOpen(null)} onDone={got.reload} />}
      {open === 'until' && <UntilForm u={u} onClose={() => setOpen(null)} onDone={got.reload} />}
      {open?.startsWith('role:') && <Confirm kind="go" title={`${u.email}: ${open.slice(5) === 'driver' ? t.flDriver : t.flRider}?`} text={t.flRoleMore} label={t.yes} work={() => api(`/admin/users/${id}`, { method: 'PATCH', body: { role: open.slice(5) } })} onClose={() => setOpen(null)} onDone={got.reload} />}
      {open === 'away' && <Confirm title={`${t.flTurnAway}: ${u.email}`} text={t.flTurnAwayMore} label={t.flTurnAway} work={() => api(`/admin/users/${id}`, { method: 'DELETE' })} onClose={() => setOpen(null)} onDone={() => { got.reload(); nav.back(); }} />}
      {open === 'delete' && <DeleteAsk kind="person" id={id} title={`${t.flRemovePerson}: ${u.email}`} path={`/admin/users/${id}`} onClose={() => setOpen(null)} onDone={() => { got.reload(); nav.back(); }} />}
    </Screen>
  );
}

/** A rider's number can change; a driver's number is fixed once it is written, so the office asks first. */
function PhoneForm({ u, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(u.phone ?? ''), driver = u.role === 'driver';
  return (
    <FormSheet title={t.phone} lead={driver ? t.flFixedWarn : undefined} label={driver && v.trim() ? t.flMakeFixed : t.save} fault={() => phoneFault(v)}
      save={() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { phone: plainDigits(v).trim() } })} onClose={onClose} onDone={onDone}>
      <TextField label={t.phone} keyboardType="phone-pad" value={v} onChangeText={setV} maxLength={20} />
    </FormSheet>
  );
}
function UntilForm({ u, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(lastDayOf(u.accessUntil));
  return (
    <FormSheet title={t.flAccessUntil} lead={t.flUntilLead} fault={() => (v.trim() && !isDay(v) ? 'badDate' : '')} save={() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { access_until: v.trim() ? endOfDay(v) : null } })} onClose={onClose} onDone={onDone}>
      <DateField label={`${t.flLastLogin} (${t.optional})`} value={v} onChangeText={setV} />
    </FormSheet>
  );
}

const SAYS = [{ value: 'show', label: 'flSees' }, { value: 'hide', label: 'flNotSees' }];
const KIND_WORD = { route: 'route', bus: 'flBus', trip: 'flTrip' };
/** What this rider is shown or not shown in particular; everything else is as for every rider. */
function RiderSight({ id }) {
  const t = useWords(), place = usePlace(), got = useGet(`/admin/sight/person/${id}`), routes = useGet('/routes'), buses = useGet('/buses'), act = useAct();
  const data = got.data, things = data?.things ?? [];
  const save = (kind, ref, says) => act.run(async () => { await api(`/admin/sight/person/${id}`, { method: 'PUT', body: { kind, ref_id: ref, says } }); got.reload(); });
  const says = SAYS.map((s) => ({ value: s.value, label: t[s.label] }));
  const add = (label, kind, items, how) => { const free = notNamed(things, kind, items); return place.can(SIGHT_RIGHT[kind]) && free.length > 0 && <Picker label={label} value={null} disabled={act.busy} onChange={(v) => v != null && save(kind, v, how)} options={free.map((x) => ({ value: x.id, label: x.name }))} />; };
  const routeList = (Array.isArray(routes.data) ? routes.data : []).filter((r) => place.inPlace(r.branch_id ?? null)).map((r) => ({ id: r.id, name: r.name }));
  const busList = (Array.isArray(buses.data) ? buses.data : []).filter((b) => !b.guest && place.inPlace(b.branchId ?? null)).map((b) => ({ id: b.busId, name: b.name }));
  return (
    <View style={{ gap: 10 }}>
      <Head>{t.flSeesHead}</Head>
      {got.error && !data ? <Trouble text={got.error.message} /> : null}
      {data && <Hint size={14}>{things.length ? t.flSeesElse : t.flSeesSame}</Hint>}
      {things.map((x) => (
        <Card key={`${x.kind}${x.id}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}><T w={600}>{x.name}</T><Hint size={14}>{x.goods ? t.flParcels : t[KIND_WORD[x.kind]]}</Hint></View>
            {place.can(SIGHT_RIGHT[x.kind]) && <Btn small kind="quiet" icon="close" accessibilityLabel={`${t.remove}: ${x.name}`} disabled={act.busy} onPress={() => save(x.kind, x.id, null)} />}
          </View>
          <Picker label={t.flThisRider} disabled={!place.can(SIGHT_RIGHT[x.kind]) || act.busy} value={x.says} onChange={(v) => save(x.kind, x.id, v)} options={says} />
        </Card>
      ))}
      {data && add(t.flShowTrip, 'trip', data.trips, 'show')}
      {data && add(t.flShowRoute, 'route', routeList, 'hide')}
      {data && add(t.flShowBus, 'bus', busList, 'hide')}
      <Trouble text={act.error} />
    </View>
  );
}
