// The people with admin rights, what each may open, and in which branches. Like web/src/Team.jsx; only a company admin
// opens it. Drivers and riders are not here: they are under People, in their branch.
import { useMemo, useState } from 'react';
import { Btn, Card, Hint, Pill, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { refreshAll, useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Confirm, List, Loading, Picker, Screen, SearchBox, useSearch } from '../kit.jsx';
import { fill, inBranch } from './company.sums.js';
import { NotHere, Note } from './OrgParts.jsx';
import TeamAccess from './TeamAccess.jsx';
import TeamRoles from './TeamRoles.jsx';
import '../words/company.js';

export const LEVEL = { company: 'lvCompany', branch: 'lvBranch', dispatcher: 'lvDispatcher', vendor: 'lvVendor' };

export default function Team() {
  const t = useWords(), place = usePlace(), nav = useNav(), company = place.can('company');
  const got = useGet(company ? '/admin/team' : null), vendors = useGet(company ? '/admin/vendors' : null).data;
  const [branch, setBranch] = useState(null), [open, setOpen] = useState(null), [ask, setAsk] = useState(null), [done, setDone] = useState('');
  const team = useMemo(() => (Array.isArray(got.data) ? got.data : []).filter((p) => inBranch(p, branch)), [got.data, branch]);
  const [q, setQ, shown] = useSearch(team, (p) => [p.name, p.email, p.phone]);
  if (!company) return <NotHere title={t.pgTeam} />;
  const nameOf = (id) => place.branches.find((b) => b.id === id)?.name;
  const access = (p) => (p.level === 'vendor' ? `${t.lvVendor}: ${(Array.isArray(vendors) ? vendors : []).find((v) => v.id === p.vendorId)?.name ?? '…'}`
    : (p.level === 'company' ? t.allBranches : (p.branchIds ?? []).map(nameOf).filter(Boolean).join(', ') || t.coNoBranch) + (p.trackAll ? ` · ${t.coFollowsAll}` : ''));
  const edit = (p) => { setOpen(null); setDone(''); nav.push(TeamAccess, { person: p, onDone: setDone }); };
  const count = Array.isArray(got.data) ? got.data.length : null;
  return (
    <Screen title={t.pgTeam} refresh={got.reload}>
      <Hint>{count != null ? `${fill(t.coPeopleCount, { n: t.n(count) })} ` : ''}{t.coTeamMore}</Hint>
      <Btn icon="plus" label={t.coAddPerson} onPress={() => edit(null)} />
      <Rows><Row first icon="lock-outline" title={t.coPermissions} sub={t.coPermissionsSub} onPress={() => nav.push(TeamRoles, {})} /></Rows>
      {done ? <Card><T w={600}>{done}</T></Card> : null}
      {place.branches.length > 0 && <Picker label={t.branch} value={branch} none={t.allBranches} onChange={setBranch} options={place.branches.map((b) => ({ value: b.id, label: b.name }))} />}
      {team.length > 8 && <SearchBox value={q} onChange={setQ} label={t.coSearchPerson} />}
      <Loading got={got}>
        <List items={shown} max={50} empty={t.coNobody} row={(p, first) => (
          <Row key={p.id} first={first} icon="account" title={`${p.name}${p.me ? ` (${t.coYou})` : ''}`} sub={[p.email, access(p)].filter(Boolean).join('\n')}
            right={<Pill tone={p.level === 'company' ? 'ok' : 'plan'}>{t[LEVEL[p.level]] ?? p.level}</Pill>} onPress={p.me ? undefined : () => setOpen(p)} />
        )} />
      </Loading>
      <Note>{t.coTeamNotPeople}</Note>
      {open && (
        <Sheet title={open.name} lead={[open.email, open.phone].filter(Boolean).join(' · ')} onClose={() => setOpen(null)}>
          <Hint>{t[LEVEL[open.level]]}: {access(open)}</Hint>
          <Btn icon="key-variant" label={t.coChangeAccess} onPress={() => edit(open)} />
          <Btn kind="bad" icon="delete-outline" label={t.coRemoveFromTeam} onPress={() => { setAsk(open); setOpen(null); }} />
        </Sheet>
      )}
      {ask && <Confirm title={fill(t.coRemoveSure, { name: ask.name })} text={t.coRemoveSureMore} label={t.remove}
        work={async () => { await api(`/admin/users/${ask.id}`, { method: 'DELETE' }); got.reload(); await refreshAll().catch(() => {}); }} onClose={() => setAsk(null)} />}
    </Screen>
  );
}
