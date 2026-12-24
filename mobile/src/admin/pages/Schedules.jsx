// Schedules: one day as it will be, and the trips that repeat. From here also the instant trip links, holidays and shifts.
// Seeing needs "view"; changing trips and schedules needs "trips", holidays and shifts "branch", as on the server.
import { useState } from 'react';
import { Choice, Head, Row, Rows, useWords } from '../../common/ui.jsx';
import { useNav } from '../nav.jsx';
import { Screen } from '../kit.jsx';
import { usePlace } from '../place.js';
import { refreshAll } from '../live.js';
import ScheduleDay from './ScheduleDay.jsx';
import { PlanList } from './PlanEdit.jsx';
import ScheduleCalendar from './ScheduleCalendar.jsx';
import InstantTrips from './InstantTrips.jsx';
import '../words/routes.js';

export default function Schedules() {
  const t = useWords(), nav = useNav(), place = usePlace(), [at, setAt] = useState('day');
  const more = [place.can('trips') && ['instant', 'fast-forward', t.rtInstant, InstantTrips, {}], place.can('branch') && ['holidays', 'calendar-clock', t.rtHolidays, ScheduleCalendar, { kind: 'holidays' }], place.can('branch') && ['shifts', 'clock-outline', t.rtShifts, ScheduleCalendar, { kind: 'shifts' }]].filter(Boolean);
  return (
    <Screen title={t.pgSchedules} refresh={() => refreshAll().catch(() => {})}>
      <Choice options={[['day', t.rtDayTab], ['plans', t.rtPlansTab]]} value={at} onChange={setAt} />
      {at === 'day' ? <ScheduleDay /> : <PlanList />}
      {more.length > 0 && <><Head>{t.more}</Head><Rows>{more.map(([k, icon, title, Page, props], i) => <Row key={k} first={!i} icon={icon} title={title} onPress={() => nav.push(Page, props)} />)}</Rows></>}
    </Screen>
  );
}
