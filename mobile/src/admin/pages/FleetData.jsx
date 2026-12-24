// What the vehicle and people pages share: the lists of the server, asked once and kept (useGet), and small parts of a page.
import { useMemo } from 'react';
import { Share, View } from 'react-native';
import { Btn, Card, Hint, Pill, T, useWords } from '../../common/ui.jsx';
import { useGet, useLive } from '../live.js';
import { usePlace } from '../place.js';
import { busesHere, capacityOf, endState, factsOf } from './fleet.sums.js';
import '../words/fleet.js';

/** Vehicles of this place with their office facts, and what a vehicle form chooses from. */
export function useFleet() {
  const place = usePlace(), live = useLive((s) => s.buses);
  const buses = useGet('/buses'), fleet = useGet('/admin/fleet'), types = useGet('/admin/types');
  const routes = useGet('/routes'), users = useGet(place.can('people') || place.can('buses') ? '/admin/users' : null);
  const vendors = useGet(place.can('buses') ? '/admin/vendors' : null);
  const list = useMemo(() => busesHere(buses.data, live, place.inPlace), [buses.data, live, place.id, place.branches.length]); // eslint-disable-line
  const facts = useMemo(() => factsOf(fleet.data), [fleet.data]);
  const drivers = useMemo(() => (Array.isArray(users.data) ? users.data : []).filter((u) => u.role === 'driver' && u.status !== 'pending'), [users.data]);
  const routeList = useMemo(() => (Array.isArray(routes.data) ? routes.data : []).filter((r) => place.inPlace(r.branch_id ?? null)), [routes.data, place.id, place.branches.length]); // eslint-disable-line
  const reload = () => { buses.reload(); fleet.reload(); types.reload(); routes.reload(); users.reload(); vendors.reload(); };
  return {
    place, got: buses, typesGot: types, list, facts, reload, drivers, routes: routeList,
    types: Array.isArray(types.data) ? types.data : [], vendors: Array.isArray(vendors.data) ? vendors.data : [],
  };
}
/** Branches can be chosen here: a company admin with branches, or someone with more than one. */
export const showsBranches = (place) => (place.company ? place.branches.length > 0 : place.branches.length > 1);
export const branchName = (place, id, t) => place.branches.find((b) => b.id === id)?.name ?? t.wholeOrg;
/** Choices of a branch for a Picker. A company admin may also choose none: the whole organization. */
export const branchOptions = (place) => place.branches.map((b) => ({ value: b.id, label: b.name }));

/** '52 seats + 1 ton' in the words of the reader. */
export function useCapacity() {
  const t = useWords();
  return (type) => { const { seats, kg } = capacityOf(type); return [seats && `${t.n(seats)} ${t.flSeats}`, kg && (kg >= 1000 && kg % 100 === 0 ? `${t.n(kg / 1000)} ${t.flTon}` : `${t.n(kg)} ${t.kg}`)].filter(Boolean).join(' + '); };
}
/** A pill for a day that ends: ended, last day, n days left. */
export function EndPill({ until }) {
  const t = useWords();
  if (until == null) return null;
  const [tone, kind, n] = endState(until);
  return <Pill tone={tone}>{kind === 'ended' ? t.flEnded : kind === 'last' ? t.flLastDay : `${t.n(n)} ${t.few(n, t.flDaysLeft)}`}</Pill>;
}
/** A list of words to share: the phone offers mail, chat and files. */
export function ShareText({ label, title, text }) {
  return <Btn small kind="plain" icon="share-variant" label={label} onPress={() => Share.share({ title, message: text }).catch(() => {})} />;
}
/** The code with which riders ask to join, to read out or share. */
export function JoinCode({ code, who }) {
  const t = useWords();
  if (!code) return null;
  return (
    <Card>
      <T w={600}>{t.flJoinCode}</T>
      <Hint>{who}</Hint>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><T size={26} w={800} selectable>{code}</T><ShareText label={t.flShare} title={t.flJoinCode} text={code} /></View>
    </Card>
  );
}
