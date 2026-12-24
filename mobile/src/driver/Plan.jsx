// The schedule: my coming week, what everybody drives today, the notices of the office, and the routes.
import { useState } from 'react';
import { View } from 'react-native';
import { Card, Choice, Empty, Head, Hint, Page, Pill, Row, Rows, T, Trouble, useWords } from '../common/ui.jsx';
import { usePull } from '../common/person.jsx';
import { Notice, OneTrip, Routes } from '../common/trips.jsx';
import { useGet, useLive } from './live.js';
import { repeatsIn, troubleOf } from './words.js';

export default function Plan() {
  const t = useWords(), [view, setView] = useState('mine'), mine = useGet('/driver/next?days=7'), board = useGet('/board'), pull = usePull();
  const notices = board.data?.notices ?? [];
  return (
    <Page title={t.tabPlan} refresh={pull}>
      <Choice options={[['mine', t.mineTrips], ['all', t.allTrips], ['routes', t.routes]]} value={view} onChange={setView} />
      {view !== 'routes' && notices.slice(0, 3).map((n) => <Notice key={n.id} n={n} />)}
      {view === 'mine' && <Mine {...mine} />}
      {view === 'all' && <All {...board} />}
      {view === 'routes' && <AllRoutes />}
    </Page>
  );
}
function Mine({ data, error }) {
  const t = useWords();
  if (!data) return error ? <Trouble text={troubleOf(error)} /> : <Hint center>{t.wait}</Hint>;
  if (!data.length) return <Card><Empty title={t.noNext} /></Card>;
  const days = Object.entries(data.reduce((o, r) => { (o[new Date(r.from).toDateString()] ??= []).push(r); return o; }, {}));
  return days.map(([day, list]) => <View key={day} style={{ gap: 8 }}><Head right={<Pill>{t.n(list.length)}</Pill>}>{t.dayOf(list[0].from)}</Head><Rows>{list.map((r, i) => <Row key={r.from} first={!i} title={r.name ?? t.noFixed} sub={[[r.busName, r.direction === 'incoming' ? t.toBase : r.direction === 'outgoing' ? t.fromBase : null].filter(Boolean).join(', '), repeatsIn(t.lang, r)].filter(Boolean).join('\n')} right={<View style={{ alignItems: 'flex-end' }}><T size={17} w={800}>{t.at(r.from)}</T>{r.to ? <Hint size={14}>{t.at(r.to)}</Hint> : null}</View>} />)}</Rows></View>);
}

function All({ data, error }) {
  const t = useWords(), buses = useLive((s) => s.buses);
  if (!data) return error ? <Trouble text={troubleOf(error)} /> : <Hint center>{t.wait}</Hint>;
  if (!data.trips.length) return <Card><Empty title={t.noBoard} /></Card>;
  return [...data.trips].sort((a, b) => !!a.endedAt - !!b.endedAt || a.startAt - b.startAt).map((x) => <OneTrip key={x.id} x={x} bus={x.active ? buses.get(x.busId) : null} />);
}
const AllRoutes = () => <Routes routes={useGet('/routes').data} />;
