// Saved places: branches, depots, factories. Chosen when a route is drawn or an instant trip is sent; a route keeps its own copy,
// so changing one here moves nothing. Changing needs the right "trips", and only places of one's own branches (`mine`).
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Hint, Row, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useNav } from '../nav.jsx';
import { Confirm, List, Loading, Picker, Screen, SearchBox, TextField, useAct, useSearch, faultOf } from '../kit.jsx';
import { usePlace } from '../place.js';
import { PLACE_KINDS, isSpot } from './routes.sums.js';
import { BranchField, branchName, fresh, usePlaces } from './RouteBits.jsx';
import RouteMap from './RouteMap.jsx';
import '../words/routes.js';

export default function Places() {
  const t = useWords(), nav = useNav(), place = usePlace(), got = usePlaces(place), edit = place.can('trips');
  const [q, setQ, shown] = useSearch(got.places, (p) => [p.name, p.note, t[`rtKind_${p.kind}`]]);
  const marks = useMemo(() => got.places.slice(0, 200).map((p) => ({ key: `p${p.id}`, lat: p.lat, lng: p.lng, name: p.name, kind: 'place' })), [got.places]);
  return (
    <Screen title={t.pgPlaces} refresh={got.reload}>
      {edit && <View><Btn small icon="plus" label={t.rtAddPlace} onPress={() => nav.push(PlaceEdit, {})} /></View>}
      <Loading got={got}>
        {marks.length > 0 && <RouteMap points={marks} height={220} />}
        {got.places.length > 6 && <SearchBox value={q} onChange={setQ} label={t.rtSearchPlace} />}
        <List items={shown} max={60} empty={q ? t.notFound : t.rtNoPlaces} row={(p, first) => (
          <Row key={p.id} first={first} icon="map-marker" title={p.name} sub={[t[`rtKind_${p.kind}`], p.note, place.branches.length ? branchName(place, p.branchId, t) : null].filter(Boolean).join('\n')}
            chevron={edit && p.mine} onPress={edit && p.mine ? () => nav.push(PlaceEdit, { p }) : undefined} />
        )} />
        <Hint size={14}>{t.rtPlacesMore}</Hint>
      </Loading>
    </Screen>
  );
}

/** A new place, or one changed. Where it is: a press on the map. */
export function PlaceEdit({ p }) {
  const t = useWords(), nav = useNav(), place = usePlace(), act = useAct();
  const [f, setF] = useState({ name: p?.name ?? '', kind: p?.kind ?? 'depot', note: p?.note ?? '' });
  const [at, setAt] = useState(p && isSpot(p) ? { lat: p.lat, lng: p.lng } : null), [branch, setBranch] = useState(p ? p.branchId : place.home), [ask, setAsk] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    const fault = !at ? 'rtTapMapFirst' : faultOf([['text', f.name, true]]);
    if (fault) return act.setError(fault);
    const body = { name: f.name.trim(), kind: f.kind, note: f.note.trim(), lat: at.lat, lng: at.lng, branch_id: branch ?? null };
    if (await act.run(() => api(p ? `/admin/places/${p.id}` : '/admin/places', { method: p ? 'PATCH' : 'POST', body }))) { nav.back(); fresh(); }
    return undefined;
  };
  return (
    <Screen title={p ? `${t.edit}: ${p.name}` : t.rtAddPlace}>
      {!p && <Hint>{t.rtPlaceLead}</Hint>}
      <RouteMap points={[]} pick={at} onPress={(x) => { setAt(x); act.setError(''); }} height={280} />
      <Hint size={14}>{at ? `${t.rtPlaceSet} ${at.lat.toFixed(5)}, ${at.lng.toFixed(5)}` : t.rtTapMap}</Hint>
      <TextField label={t.name} value={f.name} onChangeText={set('name')} maxLength={80} placeholder={t.rtPlaceNameHint} />
      <Picker label={t.rtKindOf} value={f.kind} options={PLACE_KINDS.map((k) => ({ value: k, label: t[`rtKind_${k}`] }))} onChange={set('kind')} />
      <TextField label={`${t.rtNoteDrivers} (${t.optional})`} value={f.note} onChangeText={set('note')} maxLength={200} placeholder={t.rtNoteHint} />
      <BranchField place={place} value={branch} onChange={setBranch} />
      <Btn label={p ? t.rtSaveChanges : t.rtAddPlace} busy={act.busy} onPress={save} />
      {act.error ? <Hint c="badFg">{t.say(act.error)}</Hint> : null}
      {p && <Btn small kind="bad" icon="delete-outline" label={t.rtDeletePlace} onPress={() => setAsk(true)} />}
      {ask && <Confirm title={`${t.remove}: ${p.name}?`} text={t.rtDeletePlaceMore} label={t.rtDeletePlace} work={() => api(`/admin/places/${p.id}`, { method: 'DELETE' })} onClose={() => setAsk(false)} onDone={() => { nav.back(); fresh(); }} />}
    </Screen>
  );
}
