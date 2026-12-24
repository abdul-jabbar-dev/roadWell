// The branches of the organization: how each one is now, a new one, and the settings of one. Like web/src/Branches.jsx;
// only a company admin opens it.
import { useMemo, useRef, useState } from 'react';
import { Btn, Card, Empty, Hint, Pill, Row, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { refreshAll, useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { FormSheet, List, Picker, Screen, SearchBox, TextField, useSearch } from '../kit.jsx';
import { branchCounts, branchState, codeOf, fill, goodCode } from './company.sums.js';
import { NotHere, keyed } from './OrgParts.jsx';
import { BranchSettings } from './Branch.jsx';
import '../words/company.js';

export default function Branches() {
  const t = useWords(), place = usePlace(), nav = useNav(), got = useGet(place.can('company') ? '/admin/branches' : null);
  const live = useLive((s) => s.buses), buses = useMemo(() => [...(live?.values() ?? [])], [live]);
  const list = Array.isArray(got.data) ? got.data : place.branches;
  const [q, setQ, shown] = useSearch(list, (b) => [b.name, b.code, b.address]);
  const [adding, setAdding] = useState(false);
  if (!place.can('company')) return <NotHere title={t.pgBranches} />;
  const open = (id) => nav.push(BranchSettings, { id });
  return (
    <Screen title={t.pgBranches} refresh={got.reload}>
      <Hint>{t.coBranchesMore}</Hint>
      <Btn icon="plus" label={t.coNewBranch} onPress={() => setAdding(true)} />
      {list.length > 8 && <SearchBox value={q} onChange={setQ} />}
      {!list.length && got.data ? <Card><Empty icon="office-building" title={t.coNoBranches} more={t.coNoBranchesMore} /></Card> : (
        <List items={shown} max={40} empty={t.notFound} row={(b, first) => {
          const [tone, word, n] = branchState(b, buses), c = branchCounts(b, buses);
          return <Row key={b.id} first={first} icon="office-building" title={b.name} onPress={() => open(b.id)}
            sub={`${b.code ?? ''} · ${fill(t.coBranchLine, { buses: t.n(c.buses), road: t.n(c.onRoad), riders: t.n(b.riders ?? 0) })}`}
            right={<Pill tone={tone}>{n ? fill(t[word], { n: t.n(n) }) : t[word]}</Pill>} />;
        }} />
      )}
      {adding && <NewBranch branches={list} onClose={() => setAdding(false)} onDone={(id) => { got.reload(); if (id) open(id); }} />}
    </Screen>
  );
}

/** A new branch: name, a short code made from the name, the address, and maybe a copy of the routes of another branch. */
function NewBranch({ branches, onClose, onDone }) {
  const t = useWords(), made = useRef(null);
  const [f, setF] = useState({ name: '', code: '', address: '', copy: null }), [typed, setTyped] = useState(false);
  const code = typed ? f.code : codeOf(f.name, branches);
  const fault = () => (f.name.trim().length < 2 ? 'coNameShort' : !goodCode(code) ? 'coBadCode' : '');
  const save = async () => {
    const body = { name: f.name.trim(), code: code.trim().toUpperCase(), address: f.address.trim(), copy_routes_from: f.copy };
    if (fault()) throw keyed(fault());
    made.current = (await api('/admin/branches', { method: 'POST', body }))?.id ?? null;
    await refreshAll().catch(() => {});
  };
  return (
    <FormSheet title={t.coNewBranch} lead={t.coNewBranchMore} label={t.coCreateBranch} fault={fault} save={save} onClose={onClose} onDone={() => onDone(made.current)}>
      <TextField label={t.name} value={f.name} placeholder={t.coBranchExample} maxLength={80} onChangeText={(v) => setF({ ...f, name: v })} />
      <TextField label={t.coCode} hint={t.coCodeHint} value={code} autoCapitalize="characters" maxLength={12} onChangeText={(v) => { setTyped(true); setF({ ...f, code: v.toUpperCase() }); }} />
      <TextField label={`${t.coAddress} (${t.optional})`} value={f.address} maxLength={200} onChangeText={(v) => setF({ ...f, address: v })} />
      {branches.length > 0 && <Picker label={t.coStartRoutes} value={f.copy} none={t.coStartEmpty} onChange={(v) => setF({ ...f, copy: v })} options={branches.map((b) => ({ value: b.id, label: fill(t.coCopyOf, { name: b.name }) }))} />}
      <Hint>{t.coNextTeam}</Hint>
    </FormSheet>
  );
}
