// The four pages of the rider. Whoever the office has not let in yet sees what to do instead.
import { useEffect } from 'react';
import { Frame, Tabs } from '../common/Shell.jsx';
import Login from '../common/Login.jsx';
import { StartCheck } from '../common/Ready.jsx';
import { useLive } from '../common/live.js';
import { goTo, Looking, nav } from './live.js';
import { counted } from './waiting.js';
import Gate from './Gate.jsx';
import Home from './Home.jsx';
import MapPage from './Map.jsx';
import Plan from './Plan.jsx';
import Me from './Me.jsx';

const TABS = [['home', 'bus-side', 'bus-side', 'tabHome', Home], ['map', 'map-outline', 'map', 'tabMap', MapPage], ['plan', 'calendar-clock-outline', 'calendar-clock', 'tabPlan', Plan], ['me', 'account-circle-outline', 'account-circle', 'tabMe', Me]];
// Where the rider stands, and the alarm to leave: asked once when the app starts.
const CHECKS = ['located', 'precise', 'gpsOn', 'saver', 'tell'];
const open = (tab) => goTo(tab, { picking: false, ...(tab !== 'map' && { focus: null }) });

function Pages() {
  const blocked = useLive((s) => s.me?.blocked), tab = nav.use((s) => s.tab), waiting = useLive((s) => s.waiting);
  useEffect(() => { counted(waiting); }, [waiting]);
  return <>{blocked ? <Gate blocked={blocked} /> : <><Looking /><Tabs tabs={TABS} tab={tab} onTab={open} /></>}<StartCheck checks={CHECKS} /></>;
}
export default () => <Frame login={<Login mayJoin logo={require('../../assets/rider/icon.png')} />} Inside={Pages} />;
