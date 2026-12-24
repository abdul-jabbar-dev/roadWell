// Parcels of an organization or branch: written down, put on a trip, delivered. The same as the web's Parcels page.
// The list is asked again when the server says that parcels moved (live.js `cargo`).
import { useMemo, useState } from 'react';
import { Btn, Card, Choice, Hint, Pill, Row, T, useWords } from '../../common/ui.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { List, Loading, Screen, SearchBox, useSearch } from '../kit.jsx';
import { cashToday, countOf, parcelState, shownParcels } from './ops.sums.js';
import { useParcels } from './ParcelBits.jsx';
import ParcelOne from './ParcelOne.jsx';
import ParcelForm from './ParcelForm.jsx';
import '../words/ops.js';

export default function Parcels() {
  const t = useWords(), place = usePlace(), nav = useNav(), got = useParcels(), cargo = useLive((s) => s.cargo);
  const differing = useGet(place.can('trips') ? '/admin/parcels/differing' : null, { on: cargo });
  const [show, setShow] = useState('open');
  const all = Array.isArray(got.data) ? got.data : null;
  const mine = useMemo(() => (all ?? []).filter((p) => place.inPlace(p.branchId)), [all, place.id, place.branches.length]); // eslint-disable-line
  const rows = useMemo(() => shownParcels(mine, show), [mine, show]);
  const [q, setQ, found] = useSearch(rows, (p) => [p.id, p.item, p.receiverName, p.receiverPhone, p.senderName, p.pickup, p.dropoff, p.routeName, p.busName]);
  const wrong = (Array.isArray(differing.data) ? differing.data : []).filter((p) => place.inPlace(p.branchId));
  const cash = cashToday(mine), open = (p) => nav.push(ParcelOne, { id: p.id });
  const count = (s) => (all ? t.n(shownParcels(mine, s).length) : null);
  return (
    <Screen title={t.pgParcels} refresh={() => { got.reload(); differing.reload(); }}>
      <Hint>{cash ? `${t.taka(cash)} ${t.opCashToday}` : t.opLead}</Hint>
      {place.can('trips') && <Btn icon="plus" label={t.opAdd} onPress={() => nav.push(ParcelForm, {})} />}
      {wrong.length > 0 && (
        <Card>
          <T w={800} c="badFg">{t.opDiffList} ({t.n(wrong.length)})</T>
          {wrong.slice(0, 5).map((p) => <Row key={p.id} first title={`#${p.id} ${p.item}`} sub={p.busName ?? undefined} right={<Pill tone="bad">{t.opDiffers}</Pill>} onPress={() => open(p)} />)}
        </Card>
      )}
      <Choice value={show} onChange={setShow} options={[['open', t.opOpen, count('open')], ['waiting', t.opWaitingShort, count('waiting')], ['delivered', t.opDeliveredShort, null]]} />
      <SearchBox value={q} onChange={setQ} label={t.opSearch} />
      <Loading got={got}>
        <List max={50} items={found} empty={show === 'delivered' ? t.opNoneDelivered : t.opNone} row={(p, first) => <ParcelRow key={p.id} p={p} first={first} onPress={() => open(p)} />} />
      </Loading>
    </Screen>
  );
}

function ParcelRow({ p, first, onPress }) {
  const t = useWords(), [tone, word] = parcelState(p), counted = countOf(p);
  const sub = [`${p.pickup ?? ''} → ${p.dropoff ?? ''}`, p.receiverName, p.busName, counted?.[0] === 'bad' && t[counted[1]], p.locked && p.status !== 'delivered' && t.opLocked].filter(Boolean).join(' · ');
  return <Row first={first} icon="package-variant-closed" title={`#${p.id} ${p.item ?? ''}`} sub={sub} onPress={onPress} right={<Pill tone={tone}>{t[word]}</Pill>} />;
}
