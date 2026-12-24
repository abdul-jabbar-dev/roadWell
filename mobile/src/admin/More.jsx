// Everything that is not the day itself: what this person may open here, in groups. Where they work is chosen on top.
import { View } from 'react-native';
import { Card, Head, Hint, Pill, Row, Rows, T, useWords } from '../common/ui.jsx';
import { useLive } from './live.js';
import { useNav } from './nav.jsx';
import { Screen } from './kit.jsx';
import { BranchPicker } from './Where.jsx';
import { pagesFor, usePlace } from './place.js';
import { groupBy } from './sums.js';
import Routes from './pages/Routes.jsx';
import Places from './pages/Places.jsx';
import Schedules from './pages/Schedules.jsx';
import Parcels from './pages/Parcels.jsx';
import Duty from './pages/Duty.jsx';
import Reports from './pages/Reports.jsx';
import Transport from './pages/Transport.jsx';
import People from './pages/People.jsx';
import Branch from './pages/Branch.jsx';
import Branches from './pages/Branches.jsx';
import Team from './pages/Team.jsx';
import Org from './pages/Org.jsx';
import Billing from './pages/Billing.jsx';

export const SCREENS = { routes: Routes, places: Places, schedules: Schedules, parcels: Parcels, duty: Duty, reports: Reports, transport: Transport, people: People, branch: Branch, branches: Branches, team: Team, org: Org, billing: Billing };

export default function More() {
  const t = useWords(), place = usePlace(), nav = useNav(), me = useLive((s) => s.me);
  const groups = groupBy(pagesFor(place), 'group');
  return (
    <Screen title={t.tabMore}>
      <BranchPicker place={place} />
      {me?.billing?.state === 'trial' && <Card style={{ flexDirection: 'row', alignItems: 'center' }}><Pill tone="warn">{t.trial}</Pill><T style={{ flex: 1 }}>{me.org?.name}</T></Card>}
      {groups.map(([group, pages]) => (
        <View key={group} style={{ gap: 8 }}>
          <Head>{t[group]}</Head>
          <Rows>{pages.map((p, i) => <Row key={p.id} first={!i} icon={p.icon} title={t[p.word]} onPress={() => nav.push(SCREENS[p.id], {})} />)}</Rows>
        </View>
      ))}
      {!groups.length && <Hint>{t.noPagesMore}</Hint>}
    </Screen>
  );
}
