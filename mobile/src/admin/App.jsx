// The five tabs of the office: today, the map, trips, everything else, and me. Each tab opens pages over itself (nav.jsx).
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Page, useWords } from '../common/ui.jsx';
import { Frame, Tabs } from '../common/Shell.jsx';
import Login from '../common/Login.jsx';
import { logout } from '../common/api.js';
import { usePull } from '../common/person.jsx';
import { useLive } from './live.js';
import { Stack } from './nav.jsx';
import { BranchesFeed } from './place.js';
import Today from './pages/Today.jsx';
import LiveMap from './pages/LiveMap.jsx';
import Trips from './pages/Trips.jsx';
import More from './More.jsx';
import Me from './Me.jsx';

const tab = (Root) => () => <Stack root={Root} />;
const TABS = [
  ['today', 'calendar-clock-outline', 'calendar-clock', 'tabToday', tab(Today)],
  ['map', 'map-outline', 'map', 'tabMap', LiveMap],
  ['trips', 'steering', 'steering', 'tabTrips', tab(Trips)],
  ['more', 'dots-horizontal', 'dots-horizontal', 'tabMore', tab(More)],
  ['me', 'account-circle-outline', 'account-circle', 'tabMe', tab(Me)],
];

function Pages() {
  const [at, setAt] = useState('today'), me = useLive((s) => s.me);
  if (me?.blocked) return <Closed blocked={me.blocked} />;
  if (me && !me.can?.length) return <Closed />;
  return <><BranchesFeed /><Tabs tabs={TABS} tab={at} onTab={setAt} /></>;
}
export default () => <Frame login={<Login logo={require('../../assets/admin/icon.png')} />} Inside={Pages} />;

/** An account that has nothing to do here: closed by the service, or without any office page. */
function Closed({ blocked }) {
  const t = useWords(), me = useLive((s) => s.me), pull = usePull();
  return (
    <Page title="Routewell Admin" refresh={pull}>
      <Card><Empty icon="lock-outline" title={blocked ? t.blocked : t.noPages} more={[me?.name, me?.org?.name, blocked ? blocked.error : t.noPagesMore].filter(Boolean).join('. ')} /></Card>
      <View><Btn small kind="bad" icon="logout" label={t.logout} onPress={() => logout()} /></View>
    </Page>
  );
}
