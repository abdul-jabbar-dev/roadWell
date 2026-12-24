// What the pages of routes, places and schedules share: the lists they choose from, the branch, and what goes with a delete.
import { useMemo } from 'react';
import { View } from 'react-native';
import { Hint, T, useWords } from '../../common/ui.jsx';
import { refreshAll, useGet, useLive } from '../live.js';
import { Picker } from '../kit.jsx';
import '../words/routes.js';

const list = (x) => (Array.isArray(x) ? x : []);
/** After a change: every list on the screens is asked for again (the server also tells the others). */
export const fresh = () => { refreshAll().catch(() => {}); };

/** The routes of the chosen place, as /routes gives them (with stops, path, schedules, rules and bill). */
export function useRoutes(place) {
  const got = useGet('/routes');
  const routes = useMemo(() => list(got.data).filter((r) => place.inPlace(r.branch_id)), [got.data, place.id, place.company]); // eslint-disable-line
  return { ...got, routes };
}
/** The saved places of the chosen place. */
export function usePlaces(place, on = true) {
  const got = useGet(on ? '/places' : null);
  const places = useMemo(() => list(got.data).filter((p) => p.branchId == null || place.inPlace(p.branchId)), [got.data, place.id, place.company]); // eslint-disable-line
  return { ...got, places };
}
/** Vehicles of this place, from the live list: [{ busId, name, status }]. */
export function useBuses(place) {
  const buses = useLive((s) => s.buses);
  return useMemo(() => [...(buses?.values?.() ?? [])].filter((b) => !b.guest && place.inPlace(b.branchId)).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true })), [buses, place.id, place.company]); // eslint-disable-line
}
/** People of /admin/users (riders and drivers of this place). */
export function usePeople(on = true) {
  const got = useGet(on ? '/admin/users' : null);
  return useMemo(() => list(got.data), [got.data]);
}

/** Where something new or changed belongs. Only when there is something to choose. `value` null: the whole organization. */
export function BranchField({ place, value, onChange }) {
  const t = useWords();
  if (!place.branches.length || !(place.company || place.branches.length > 1)) return null;
  const options = place.branches.map((b) => ({ value: b.id, label: b.name, sub: b.code || undefined }));
  return <Picker label={t.branch} value={value} options={options} none={place.company ? t.wholeOrg : undefined} onChange={onChange} />;
}
export const branchName = (place, id, t) => place.branches.find((b) => b.id === id)?.name ?? t.wholeOrg;

/** What is deleted with it, and what stays: the server's own lists. */
export function Consequences({ kind, id }) {
  const t = useWords(), { data: x } = useGet(`/admin/links/${kind}/${id}`, { lasting: false });
  if (!x) return <Hint size={14}>{t.rtLooking}</Hint>;
  const del = list(x.onDelete), keep = list(x.onKeep);
  if (!del.length && !keep.length) return <Hint size={14}>{t.rtNothingLinked}</Hint>;
  return (
    <View style={{ gap: 6 }}>
      {del.length > 0 && <View><T w={600}>{t.rtGoesWith}</T>{del.map((s) => <Hint key={s} size={14}>{`• ${s}`}</Hint>)}</View>}
      {keep.length > 0 && <View><T w={600}>{t.rtStays}</T>{keep.map((s) => <Hint key={s} size={14}>{`• ${s}`}</Hint>)}</View>}
    </View>
  );
}
