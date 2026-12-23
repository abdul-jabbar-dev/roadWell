import BusMap from './BusMap.jsx';
import WaitingList from './WaitingList.jsx';
import { useLiveBuses } from './useLiveBuses.jsx';

/** The map alone, as big as it gets. Also shows the buses of other branches to someone who may follow them. */
export default function LiveMap({ focus }) {
  const { lines, lineOf, everyone } = useLiveBuses();
  return <div className="live-map"><BusMap lines={lines} lineOf={lineOf} buses={everyone} focus={focus} labels /><WaitingList /></div>;
}
