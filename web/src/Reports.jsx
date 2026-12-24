// Everything that looks back, or ahead: each tab is one question.
import { usePlace } from './place.jsx';
import { useOrg } from './brand.js';
import Tabs from './Tabs.jsx';
import History from './History.jsx';
import ShiftEta from './ShiftEta.jsx';
import Duty from './Duty.jsx';
import Activity from './Activity.jsx';
import { Vendors, Fuel, Cost, Compliance } from './Fleet.jsx';

export default function Reports({ sub, go }) {
  const place = usePlace(), { costs, duty } = useOrg();
  const tabs = [['history', 'Trip history'], ['shift', 'Shift ETA'], ...(duty && place.can('people') ? [['duty', 'Driver duty']] : []), ...(place.can('buses') ? [['vendors', 'Vendors'], ...(costs ? [['fuel', 'Fuel check'], ['cost', 'Trip cost']] : []), ['compliance', 'Compliance']] : []), ['changes', 'Changes']];
  const at = tabs.some(([id]) => id === sub) ? sub : 'history';
  return (
    <div className="overlay">
      <Tabs label="Reports" tabs={tabs} at={at} onChange={(t) => go(`reports/${t}`)} />
      {at === 'history' && <History isAdmin />}
      {at === 'shift' && <ShiftEta key={place.id} go={go} />}
      {at === 'duty' && <Duty key={place.id} />}
      {at === 'vendors' && <Vendors key={place.id} go={go} />}
      {at === 'fuel' && <Fuel key={place.id} />}
      {at === 'cost' && <Cost key={place.id} />}
      {at === 'changes' && <div className="page wide-page"><header className="head"><div><h1>Changes</h1><p className="hint">Who changed what. Press a name to see everything about it.</p></div></header><section className="box"><Activity key={place.id} /></section></div>}
      {at === 'compliance' && <Compliance key={place.id} go={go} />}
    </div>
  );
}
