// The settings of one branch: its name, code and address, holidays and shifts, who works there, the code to join, the
// vendors of its hired vehicles, and pausing or deleting it. Like BranchSettings of web/src/Branches.jsx.
// From the menu it is the branch that is chosen on top; from Branches, the one that was opened.
import { useEffect, useMemo, useState } from 'react';
import { Btn, Card, Empty, Head, Hint, Pill, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { refreshAll, useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { setPlace, usePlace } from '../place.js';
import { BranchPicker } from '../Where.jsx';
import { Confirm, Loading, Screen, TextField, useAct } from '../kit.jsx';
import { changed, groupBy } from '../sums.js';
import { fill, goodCode } from './company.sums.js';
import { CalendarPage, JoinCode, NotHere, keyed } from './OrgParts.jsx';
import Team from './Team.jsx';
import '../words/company.js';

/** From the menu: the chosen branch. */
export default function Branch() {
  const place = usePlace();
  return <BranchSettings id={place.branch?.id ?? null} />;
}

/** A page of another group, loaded only when it is opened: these pages do not wait for it, nor break with it. */
const other = (id) => (id === 'transport' ? require('./Transport.jsx') : require('./Reports.jsx')).default; // eslint-disable-line global-require

const patchBranch = async (id, body) => { await api(`/admin/branches/${id}`, { method: 'PATCH', body }); await refreshAll().catch(() => {}); };
const LEVEL = { company: 'lvCompany', branch: 'lvBranch', dispatcher: 'lvDispatcher', vendor: 'lvVendor' };

/** The settings of the branch `id`. */
export function BranchSettings({ id }) {
  const t = useWords(), place = usePlace(), nav = useNav(), b = place.branches.find((x) => x.id === id) ?? null;
  const [ask, setAsk] = useState(null);
  if (!place.can('branch')) return <NotHere title={t.pgBranch} />;
  if (!b) return <Screen title={t.pgBranch}><Card><Empty icon="office-building" title={t.coPickOne} more={t.coPickOneMore} /></Card><BranchPicker place={place} /></Screen>;
  const paused = b.status === 'paused';
  const go = (Page, props = {}) => () => nav.push(Page, { id: b.id, ...props });
  const remove = async () => { await api(`/admin/branches/${b.id}`, { method: 'DELETE' }); if (place.id === b.id) setPlace('all'); await refreshAll().catch(() => {}); nav.back(); };
  return (
    <Screen title={b.name}>
      <Hint>{[t.pgBranch, b.code, b.address].filter(Boolean).join(' · ')}</Hint>
      {paused && <Pill tone="warn">{t.branchPaused}</Pill>}
      {place.id !== b.id && !place.only && <Btn small kind="plain" icon="login" label={t.coWorkHere} onPress={() => setPlace(b.id)} />}
      <Head>{t.coConfig}</Head>
      <Rows>
        <Row first icon="pencil-outline" title={t.coGeneral} sub={t.coGeneralSub} onPress={go(BranchGeneral)} />
        <Row icon="calendar-clock" title={t.coHolidays} onPress={go(CalendarPage, { kind: 'holidays', branch: b.id })} />
        <Row icon="clock-outline" title={t.coShifts} onPress={go(CalendarPage, { kind: 'shifts', branch: b.id })} />
      </Rows>
      <Head>{t.coAccess}</Head>
      <Rows>
        <Row first icon="account-group" title={t.coMembers} onPress={go(BranchMembers)} />
        {b.joinCode ? <Row icon="key-variant" title={t.coJoinCode} right={b.joinCode} onPress={go(BranchJoin)} /> : null}
      </Rows>
      <Head>{t.coOperations}</Head>
      <Rows>
        <Row first icon="account-switch-outline" title={t.coVendors} onPress={go(BranchVendors)} />
        <Row icon="bus-side" title={t.coTypes} sub={t.coTypesSub} onPress={() => nav.push(other('transport'), {})} />
      </Rows>
      <Head>{t.coLifecycle}</Head>
      <Rows>
        <Row first icon={paused ? 'play' : 'stop'} title={paused ? t.coOpenAgain : t.coPause} sub={paused ? t.coOpenAgainMore : t.coPauseMore} chevron={false} onPress={() => setAsk(paused ? 'open' : 'pause')} />
        {place.can('company') && <Row icon="delete-outline" tone="badFg" title={t.coDeleteBranch} sub={t.coDeleteBranchMore} chevron={false} onPress={() => setAsk('delete')} />}
      </Rows>
      {ask === 'pause' && <Confirm title={fill(t.coPauseSure, { name: b.name })} text={t.coPauseSureMore} label={t.coPause} work={() => patchBranch(b.id, { status: 'paused' })} onClose={() => setAsk(null)} />}
      {ask === 'open' && <Confirm kind="go" title={t.coOpenAgain} text={t.coOpenAgainMore} label={t.coOpenAgain} work={() => patchBranch(b.id, { status: 'active' })} onClose={() => setAsk(null)} />}
      {ask === 'delete' && <Confirm title={fill(t.coDeleteSure, { name: b.name })} text={t.coDeleteSureMore} label={t.coDeleteBranch} work={remove} onClose={() => setAsk(null)} />}
    </Screen>
  );
}

const useBranch = (id) => usePlace().branches.find((x) => x.id === id) ?? null;

/** Name, code and address. */
function BranchGeneral({ id }) {
  const t = useWords(), b = useBranch(id), act = useAct(), nav = useNav();
  const [f, setF] = useState({ name: b?.name ?? '', code: b?.code ?? '', address: b?.address ?? '' });
  useEffect(() => { if (b && !f.name && !f.code) setF({ name: b.name ?? '', code: b.code ?? '', address: b.address ?? '' }); }, [b?.id]); // eslint-disable-line
  const save = () => act.run(async () => {
    const body = changed({ name: b?.name ?? '', code: b?.code ?? '', address: b?.address ?? '' }, { name: f.name.trim(), code: f.code.trim().toUpperCase(), address: f.address.trim() });
    if (body.name != null && body.name.length < 2) throw keyed('coNameShort');
    if (body.code != null && !goodCode(body.code)) throw keyed('coBadCode');
    if (Object.keys(body).length) await patchBranch(id, body); // only what changed: an old code the server would refuse now stays as it is
    nav.back();
  });
  return (
    <Screen title={t.coGeneral}>
      <TextField label={t.coBranchName} value={f.name} maxLength={80} onChangeText={(v) => setF({ ...f, name: v })} />
      <TextField label={t.coCode} value={f.code} autoCapitalize="characters" maxLength={12} onChangeText={(v) => setF({ ...f, code: v.toUpperCase() })} />
      <TextField label={`${t.coAddress} (${t.optional})`} value={f.address} maxLength={200} onChangeText={(v) => setF({ ...f, address: v })} />
      <Trouble text={act.error} />
      <Btn label={t.save} busy={act.busy} onPress={save} />
    </Screen>
  );
}

/** Who works in this branch. Only a company admin changes it, under Team. */
function BranchMembers({ id }) {
  const t = useWords(), place = usePlace(), nav = useNav(), b = useBranch(id), company = place.can('company');
  const got = useGet(company ? '/admin/team' : null);
  const members = (Array.isArray(got.data) ? got.data : []).filter((p) => p.level === 'company' || (p.branchIds ?? []).includes(id));
  return (
    <Screen title={t.coMembers} refresh={company ? got.reload : undefined}>
      <Hint>{b?.name}</Hint>
      {company ? (
        <Loading got={got}>
          <Rows>{members.map((p, i) => <Row key={p.id} first={!i} icon="account" title={`${p.name}${p.me ? ` (${t.coYou})` : ''}`} sub={p.email} right={<Pill>{t[LEVEL[p.level]] ?? p.level}</Pill>} chevron={false} />)}</Rows>
          <Btn small kind="plain" icon="key-variant" label={t.coChangeInTeam} onPress={() => nav.push(Team, {})} />
        </Loading>
      ) : (
        <Card>
          {b?.managers?.length ? <T>{t.lvBranch}: {b.managers.join(', ')}</T> : null}
          <Hint>{t.coOnlyCompany}</Hint>
        </Card>
      )}
    </Screen>
  );
}

/** The code riders of this branch enter to join. */
function BranchJoin({ id }) {
  const t = useWords(), b = useBranch(id);
  return <Screen title={t.coJoinCode}><JoinCode code={b?.joinCode} who={t.coJoinBranchWho} onNew={() => patchBranch(id, { new_code: true })} /></Screen>;
}

/** The vendors whose vehicles work in this branch. */
function BranchVendors({ id }) {
  const t = useWords(), nav = useNav(), got = useGet('/admin/fleet'), live = useLive((s) => s.buses);
  const hired = useMemo(() => {
    const here = new Map([...(live?.values() ?? [])].filter((x) => x.branchId === id).map((x) => [x.busId, x.name]));
    return groupBy((Array.isArray(got.data) ? got.data : []).filter((x) => x.vendorId && here.has(x.id)).map((x) => ({ ...x, name: here.get(x.id) })), 'vendor');
  }, [got.data, live, id]);
  return (
    <Screen title={t.coVendors} refresh={got.reload}>
      <Loading got={got}>
        {hired.length ? <Rows>{hired.map(([name, buses], i) => <Row key={name} first={!i} icon="account-switch-outline" title={name} sub={buses.map((x) => x.name).join(', ')} chevron={false} />)}</Rows> : <Card><Empty icon="bus-side" title={t.coAllOwn} more={t.coAllOwnMore} /></Card>}
      </Loading>
      <Btn small kind="plain" icon="history" label={t.coVendorResults} onPress={() => nav.push(other('reports'), {})} />
    </Screen>
  );
}
