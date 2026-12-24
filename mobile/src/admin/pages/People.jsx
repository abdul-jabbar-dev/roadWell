// Riders and drivers of the place. Who asked to join comes first, to let in or turn away. Then everybody, by role and by search;
// one opens their own page. A driver can be added here with a login. As web/src/Admin.jsx People and AddDriver.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Head, Hint, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, DateField, FormSheet, List, Loading, Picker, Screen, SearchBox, TextField, useAct, useSearch } from '../kit.jsx';
import { countRole, driverBody, splitPeople } from './fleet.sums.js';
import { branchOptions, JoinCode, showsBranches } from './FleetData.jsx';
import { Thumb, usePictures } from './FleetMedia.jsx';
import PersonPage, { PersonRow, useVendorList } from './PersonPage.jsx';
import '../words/fleet.js';

export default function People() {
  const t = useWords(), nav = useNav(), place = usePlace(), got = useGet('/admin/users'), org = useGet('/admin/org'), vendors = useVendorList(), faces = usePictures('avatar');
  const [role, setRole] = useState(''), [adding, setAdding] = useState(false), [done, setDone] = useState('');
  const mine = useMemo(() => (Array.isArray(got.data) ? got.data : []).filter((u) => place.inPlace(u.branchId ?? null)), [got.data, place.id]); // eslint-disable-line
  const { waiting, members } = useMemo(() => splitPeople(mine), [mine]);
  const byRole = useMemo(() => (role ? members.filter((u) => u.role === role) : members), [members, role]);
  const [q, setQ, shown] = useSearch(byRole, (u) => [u.name, u.email, u.memberId, u.phone, u.tripPhone]);
  const code = place.branch?.joinCode ?? org.data?.joinCode;
  const reload = () => { got.reload(); org.reload(); faces.reload(); };
  return (
    <Screen title={t.pgPeople} refresh={reload}>
      <Hint>{`${t.n(countRole(members, 'rider'))} ${t.flRiders} · ${t.n(countRole(members, 'driver'))} ${t.flDrivers}`}</Hint>
      {done ? <Card><T>{done}</T></Card> : null}
      {place.can('people') && <Btn icon="plus" label={t.flAddDriver} onPress={() => { setDone(''); setAdding(true); }} />}
      <JoinCode code={code} who={place.branch ? `${t.flJoinWho} (${place.branch.name})` : t.flJoinWho} />
      <Loading got={got}>
        {waiting.length > 0 && (
          <>
            <Head>{`${t.flWaiting} (${t.n(waiting.length)})`}</Head>
            {waiting.map((u) => <Waiting key={u.id} u={u} vendors={vendors} onDone={got.reload} onOpen={() => nav.push(PersonPage, { id: u.id })} />)}
          </>
        )}
        <Head>{t.flEverybody}</Head>
        <Choice value={role} onChange={setRole} options={[['', t.all, t.n(members.length)], ['rider', t.flRiders, t.n(countRole(members, 'rider'))], ['driver', t.flDrivers, t.n(countRole(members, 'driver'))]]} />
        {byRole.length > 6 && <SearchBox value={q} onChange={setQ} label={t.flFindPerson} />}
        <List items={shown} max={50} empty={q ? t.notFound : t.flNobody} row={(u, first) => <PersonRow key={u.id} u={u} first={first} vendors={vendors} right={<Thumb id={faces.of(u.id)} icon="account" />} onPress={() => nav.push(PersonPage, { id: u.id })} />} />
      </Loading>
      <Hint size={14}>{t.flTwoNumbers}</Hint>
      <Hint size={14}>{place.company ? `${t.flPriorityNote} ${t.flTeamNote}` : t.flPriorityNote}</Hint>
      {adding && <AddDriver vendors={vendors} onClose={() => setAdding(false)} onDone={(text) => { setDone(text); got.reload(); }} />}
    </Screen>
  );
}

/** Someone who asked to join: let in, or turn away. Before that, the branch can be set. */
function Waiting({ u, vendors, onDone, onOpen }) {
  const t = useWords(), place = usePlace(), act = useAct(), [asking, setAsking] = useState(false);
  const patch = (body) => act.run(async () => { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); onDone(); });
  const vendor = u.vendorId ? vendors.find((v) => v.id === u.vendorId)?.name ?? t.flAVendor : null;
  return (
    <Card>
      <T w={600} onPress={onOpen}>{u.name}</T>
      <Hint>{[u.email, u.role === 'driver' && (vendor ? `${t.flDriver}, ${vendor}` : t.flDriver), u.phone].filter(Boolean).join(' · ')}</Hint>
      {showsBranches(place) && place.can('people') && <Picker label={t.branch} none={place.company ? t.wholeOrg : undefined} disabled={act.busy} value={u.branchId ?? null} onChange={(b) => patch({ branch_id: b })} options={branchOptions(place)} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind="plain" label={t.flTurnAway} disabled={act.busy} onPress={() => setAsking(true)} style={{ flex: 1 }} />
        <Btn small icon="check" label={t.flLetIn} busy={act.busy} onPress={() => patch({ status: 'active' })} style={{ flex: 1.4 }} />
      </View>
      <Trouble text={act.error} />
      {asking && <Confirm title={`${t.flTurnAway}: ${u.email}`} text={t.flTurnAwayMore} label={t.flTurnAway} work={() => api(`/admin/users/${u.id}`, { method: 'DELETE' })} onClose={() => setAsking(false)} onDone={onDone} />}
    </Card>
  );
}

const KINDS = [['permanent', 'flPermanent', 'flPermanentMore'], ['contract', 'flContract', 'flContractMore'], ['temporary', 'flTemporary', 'flTemporaryMore']];
/** A new driver with a login. Somebody with an account already joins with the code, and their role is changed in the list. */
function AddDriver({ vendors, onClose, onDone }) {
  const t = useWords(), place = usePlace();
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '', kind: 'permanent', vendor: null, until: '' }), [branch, setBranch] = useState(place.home);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v })), made = driverBody(f, branch);
  return (
    <FormSheet title={t.flAddDriver} lead={t.flAddDriverLead} label={t.flAddDriverGo} fault={() => made.fault ?? ''}
      save={() => api('/admin/users', { method: 'POST', body: made.body })} onClose={onClose} onDone={() => onDone(`${f.name.trim()} ${t.flDriverMade} ${f.email.trim().toLowerCase()}`)}>
      <TextField label={t.name} value={f.name} onChangeText={set('name')} maxLength={80} />
      <TextField label={t.flFixedPhone} hint={t.flFixedHint} keyboardType="phone-pad" value={f.phone} onChangeText={set('phone')} maxLength={20} />
      <Hint size={14}>{t.flLoginGive}</Hint>
      <TextField label={t.email} keyboardType="email-address" autoCapitalize="none" autoComplete="off" value={f.email} onChangeText={set('email')} maxLength={120} />
      <TextField label={t.password} hint={t.flPasswordHint} secureTextEntry autoCapitalize="none" autoComplete="new-password" value={f.password} onChangeText={set('password')} maxLength={100} />
      <Picker label={t.flHowWork} value={f.kind} onChange={set('kind')} options={KINDS.map(([k, w, more]) => ({ value: k, label: t[w], sub: t[more] }))} />
      {f.kind !== 'permanent' && vendors.length > 0 && <Picker label={t.flVendor} none={t.flNoVendorPick} value={f.vendor} onChange={set('vendor')} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />}
      {f.kind !== 'permanent' && <DateField label={f.kind === 'contract' ? `${t.flLastLogin} (${t.optional})` : t.flLastLogin} value={f.until} onChangeText={set('until')} />}
      {showsBranches(place) && <Picker label={t.branch} none={place.company ? t.wholeOrg : undefined} value={branch} onChange={setBranch} options={branchOptions(place)} />}
    </FormSheet>
  );
}
