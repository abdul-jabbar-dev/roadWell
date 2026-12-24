// The routes of the chosen place: search, open one, make a new one. Changing them needs the right "routes", as on the server.
import { useCallback } from 'react';
import { View } from 'react-native';
import { Btn, Hint, Row, useWords } from '../../common/ui.jsx';
import { Dot } from '../../common/trips.jsx';
import { useNav } from '../nav.jsx';
import { List, Loading, Screen, SearchBox, useSearch } from '../kit.jsx';
import { usePlace } from '../place.js';
import { branchName, useRoutes } from './RouteBits.jsx';
import RouteOne from './RouteOne.jsx';
import RouteEdit from './RouteEdit.jsx';
import '../words/routes.js';

const stopsOf = (r) => (Array.isArray(r?.stops) ? r.stops : []);

export default function Routes() {
  const t = useWords(), nav = useNav(), place = usePlace(), got = useRoutes(place);
  const [q, setQ, shown] = useSearch(got.routes, (r) => [r.name, ...stopsOf(r).map((s) => s.name)]);
  const many = place.id === 'all' && place.branches.length > 0;
  const line = useCallback((r) => {
    const s = stopsOf(r), ends = s.length > 1 ? `${s[0].name} → ${s.at(-1).name}` : s[0]?.name;
    const size = [`${t.n(s.length)} ${t.few(s.length, t.stopsWord)}`, r.estimate?.meters ? t.far(r.estimate.meters) : null, r.estimate?.seconds ? t.span(r.estimate.seconds * 1000) : null].filter(Boolean).join(', ');
    return [ends, size, many ? branchName(place, r.branch_id, t) : null].filter(Boolean).join('\n');
  }, [t, many, place]);
  return (
    <Screen title={t.pgRoutes} refresh={got.reload}>
      {place.can('routes') && <View><Btn small icon="plus" label={t.rtNew} onPress={() => nav.push(RouteEdit, {})} /></View>}
      <Loading got={got}>
        {got.routes.length > 6 && <SearchBox value={q} onChange={setQ} label={t.rtSearch} />}
        <List items={shown} max={60} empty={q ? t.notFound : t.noRoutes}
          row={(r, first) => <Row key={r.id} first={first} title={r.name} sub={line(r)} right={<Dot color={r.color} size={14} />} onPress={() => nav.push(RouteOne, { id: r.id })} />} />
        {!place.can('routes') && got.routes.length > 0 && <Hint size={14}>{t.rtOnlySee}</Hint>}
      </Loading>
    </Screen>
  );
}
