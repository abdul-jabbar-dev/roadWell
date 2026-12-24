// The windows of the Today tab: people who wait to join, what a trip on the road has cost, a parcel whose count differs, and the
// notices of the day. The same as the web (Today.jsx Requests, TripBill.jsx, Goods.jsx GoodsModal, Dashboard.jsx Notices).
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Field, Head, Hint, Input, Pill, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { ServerPicture } from '../../common/photo.jsx';
import { useGet } from '../live.js';
import { Confirm, FormSheet, Loading, Picker, useAct } from '../kit.jsx';
import { COST, gapsOf, mayDrop } from './today.sums.js';
import '../words/today.js';

/** People who asked to join, let in or turned away one by one. */
export function Requests({ people, place, onDone, onClose }) {
  const t = useWords(), act = useAct(), [branch, setBranch] = useState({}), [away, setAway] = useState(null);
  const options = place.branches.map((b) => ({ value: b.id, label: b.name }));
  const letIn = (u) => act.run(async () => { await api(`/admin/users/${u.id}`, { method: 'PATCH', body: { status: 'active', ...(u.id in branch && { branch_id: branch[u.id] }) } }); onDone(); });
  return (
    <Sheet title={t.tdJoinTitle} lead={t.tdJoinLead} busy={act.busy} onClose={onClose}>
      {!people.length && <Empty icon="account-group" title={t.tdNobodyWaits} />}
      {people.map((u) => (
        <Card key={u.id}>
          <View><T w={800}>{u.name}</T>{u.email ? <Hint size={14}>{u.email}</Hint> : null}{u.role ? <Hint size={14}>{t[`tdRole_${u.role}`] ?? u.role}</Hint> : null}</View>
          {place.can('people') && options.length > 0 && <Picker label={t.tdBranchOf} value={branch[u.id] ?? u.branchId} options={options} onChange={(b) => setBranch({ ...branch, [u.id]: b })} />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small icon="check" label={t.tdLetIn} busy={act.busy} onPress={() => letIn(u)} style={{ flex: 1 }} />
            <Btn small kind="plain" label={t.tdTurnAway} disabled={act.busy} onPress={() => setAway(u)} style={{ flex: 1 }} />
          </View>
        </Card>
      ))}
      <Trouble text={act.error} />
      {away && <Confirm title={`${t.tdTurnAway}: ${away.name}`} text={t.tdTurnAwayMore} label={t.tdTurnAway} work={() => api(`/admin/users/${away.id}`, { method: 'DELETE' })} onDone={onDone} onClose={() => setAway(null)} />}
    </Sheet>
  );
}

/** What was paid on a trip so far, with the receipts. */
export function Bill({ tripId, name, onClose }) {
  const t = useWords(), got = useGet(`/admin/trips/${tripId}/bill`, { lasting: false }), [shown, setShown] = useState(null), b = got.data;
  return (
    <Sheet title={`${t.tdCostsOf} ${name ?? b?.bus ?? ''}`.trim()} lead={t.tdCostsLead} onClose={onClose}>
      <Loading got={got}>
        {b && <>
          <Card><T size={24} w={800}>{t.taka(b.total ?? 0)}</T><Hint>{[b.name, b.driver, b.startAt && t.at(b.startAt)].filter(Boolean).join(' · ')}</Hint></Card>
          {(b.lines ?? []).length ? <Rows>{b.lines.map((x, i) => (
            <Row key={x.key ?? i} first={i === 0} icon={x.kind === 'fuel' ? 'gas-station' : 'cash'} chevron={!!x.file}
              title={`${t[COST[x.kind] ?? 'tdCostOther']} ${t.taka(x.amount ?? 0)}`}
              sub={[x.litres != null && `${t.n(x.litres)} ${t.tdLitres}`, x.note, x.by, x.at && t.at(x.at)].filter(Boolean).join(' · ')}
              right={x.file ? t.tdReceipt : undefined} onPress={x.file ? () => setShown(x.file) : undefined} />
          ))}</Rows> : <Card><Empty icon="cash" title={t.tdNoCosts} /></Card>}
        </>}
      </Loading>
      {shown && <Card><ServerPicture path={`/files/${shown}`} style={{ width: '100%', height: 360, borderRadius: 10 }} resizeMode="contain" fallback={<Hint>{t.tdNoPicture}</Hint>} /><Btn small kind="plain" label={t.close} onPress={() => setShown(null)} /></Card>}
    </Sheet>
  );
}

/** A parcel whose count differs: what was ordered, loaded and received, and "I have seen it". */
export function Goods({ parcel: p, onSeen, onClose }) {
  const t = useWords(), act = useAct();
  const seen = async () => { if (await act.run(() => api(`/admin/parcels/${p.id}/seen`, { method: 'POST' }))) { onSeen(); onClose(); } };
  const said = [[t.tdWhenLoading, p.loadNote], [t.tdAtHandover, p.gotNote]].filter(([, note]) => note);
  return (
    <Sheet title={`${t.tdParcel} #${p.id}`} lead={[p.pickup, p.dropoff].filter(Boolean).join(' → ')} busy={act.busy} onClose={onClose}
      foot={<View style={{ gap: 10 }}><Trouble text={act.error} /><Btn icon="check" label={t.tdSeenDiff} busy={act.busy} onPress={seen} /></View>}>
      <Rows>{(p.items ?? []).map((i, n) => (
        <Row key={i.id ?? n} first={n === 0} chevron={false} title={i.name}
          sub={`${t.tdOrdered} ${t.n(i.qty)}${i.unit ? ` ${i.unit}` : ''} · ${t.tdLoaded} ${i.loaded == null ? '—' : t.n(i.loaded)} · ${t.tdReceived} ${i.received == null ? '—' : t.n(i.received)}`} />
      ))}</Rows>
      {gapsOf(p).map((g, n) => <Pill key={n} tone="bad">{`${g.name}: ${t.n(g.n)} / ${t.n(g.of)} ${g.step === 'loaded' ? t.tdLoaded : t.tdReceived}`}</Pill>)}
      <Hint>{p.driverName ? `${p.driverName}: ${t.tdCountsNote}` : t.tdCountsNote}</Hint>
      {said.map(([when, note]) => <Field key={when} label={when}><T>{note}</T></Field>)}
    </Sheet>
  );
}

/** The notices of the day: everyone sees them at once. The office posts and deletes them. */
export function Notices({ notices, routes, place, onChange }) {
  const t = useWords(), [open, setOpen] = useState(false), [drop, setDrop] = useState(null);
  return (
    <>
      <Head right={place.can('trips') ? <Btn small kind="quiet" icon="bullhorn" label={t.tdPost} onPress={() => setOpen(true)} /> : null}>{t.tdNotices}</Head>
      {notices.length ? <Rows>{notices.map((n, i) => (
        <Row key={n.id} first={i === 0} icon="bullhorn" chevron={false} title={n.text} sub={[n.route_name ?? t.tdAllRoutes, n.created_at && `${t.dayOf(n.created_at)} ${t.at(n.created_at)}`].filter(Boolean).join(' · ')}
          right={mayDrop(n, place) ? <Btn small kind="bad" icon="delete-outline" accessibilityLabel={t.tdDropNotice} onPress={() => setDrop(n)} /> : null} />
      ))}</Rows> : <Card><Empty icon="bullhorn" title={t.tdNoNotices} /></Card>}
      {open && <NoticeForm routes={routes} place={place} onDone={onChange} onClose={() => setOpen(false)} />}
      {drop && <Confirm title={t.tdDropNotice} text={t.tdDropMore} label={t.tdDropNotice} work={() => api(`/admin/notices/${drop.id}`, { method: 'DELETE' })} onDone={onChange} onClose={() => setDrop(null)} />}
    </>
  );
}

function NoticeForm({ routes, place, onDone, onClose }) {
  const t = useWords(), [text, setText] = useState(''), [route, setRoute] = useState(null), [branch, setBranch] = useState(place.home);
  const branches = [...(place.company ? [{ value: null, label: t.wholeOrg }] : []), ...place.branches.map((b) => ({ value: b.id, label: b.name }))];
  return (
    <FormSheet title={t.tdPost} lead={t.tdPostLead} label={t.tdPost} onClose={onClose} onDone={onDone}
      fault={() => (!text.trim() ? 'required' : text.trim().length > 1500 ? 'tdTooLong' : '')}
      save={() => api('/admin/notices', { method: 'POST', body: { text: text.trim(), route_id: route, branch_id: branch } })}>
      <Field label={t.tdNoticeText}><Input accessibilityLabel={t.tdNoticeText} multiline maxLength={1500} value={text} onChangeText={setText} style={{ minHeight: 120, textAlignVertical: 'top' }} /></Field>
      <Picker label={t.route} value={route} none={t.tdAllRoutes} options={routes.map((r) => ({ value: r.id, label: r.name }))} onChange={setRoute} />
      {place.id === 'all' && branches.length > 1 && <Picker label={t.tdWhoSees} value={branch} options={branches} onChange={setBranch} />}
    </FormSheet>
  );
}
