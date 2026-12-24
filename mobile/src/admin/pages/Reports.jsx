// Everything that looks back, or ahead: the figures of the last days on top, then one row for each report this person may open.
// The same reports as the tabs of the web's Reports page.
import { useState } from 'react';
import { Choice, Head, Hint, Row, Rows, useWords } from '../../common/ui.jsx';
import { useGet, useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Loading, Screen, Stats } from '../kit.jsx';
import Duty from './Duty.jsx';
import History from './ReportHistory.jsx';
import ShiftEta from './ReportShift.jsx';
import Changes from './ReportChanges.jsx';
import Vendors from './VendorList.jsx';
import { CostPage as Cost, FuelPage as Fuel } from './FleetMoney.jsx';
import Compliance from './FleetPapers.jsx';
import '../words/ops.js';

export default function Reports() {
  const t = useWords(), place = usePlace(), nav = useNav(), org = useLive((s) => s.me?.org), [days, setDays] = useState(7);
  const got = useGet(place.can('view') ? `/admin/figures?days=${days}${place.query ? `&${place.query}` : ''}` : null);
  const f = got.data;
  const list = [
    place.can('view') && ['history', 'history', t.opHistoryTitle, t.opHistoryLead, History],
    place.can('view') && ['shift', 'timer-sand', t.opShiftTitle, t.opShiftLead, ShiftEta],
    org?.duty && place.can('people') && ['duty', 'clock-outline', t.opDutyTitle, t.opDutyLead, Duty],
    place.can('buses') && ['vendors', 'van-passenger', t.opVendors, t.opVendorsLead, Vendors],
    place.can('buses') && org?.costs && ['fuel', 'gas-station', t.opFuel, t.opFuelLead, Fuel],
    place.can('buses') && org?.costs && ['cost', 'cash', t.opCost, t.opCostLead, Cost],
    place.can('buses') && ['compliance', 'alert', t.opCompliance, t.opComplianceLead, Compliance],
    place.can('view') && ['changes', 'pencil-outline', t.opChanges, t.opChangesLead, Changes],
  ].filter(Boolean);
  return (
    <Screen title={t.pgReports} refresh={got.reload}>
      {place.can('view') && (
        <>
          <Choice value={days} onChange={setDays} options={[[7, `${t.n(7)} ${t.opDays}`], [30, `${t.n(30)} ${t.opDays}`], [90, `${t.n(90)} ${t.opDays}`]]} />
          <Loading got={got}>
            <Stats items={[[t.trips, f ? t.n(f.trips ?? 0) : '—'], [t.onTime, f?.measured ? `${t.n(Math.round((1000 * f.onTime) / f.measured) / 10)}%` : '—'], [t.opAvgDelay, f?.delaySec == null ? '—' : t.span(f.delaySec * 1000)]]} />
          </Loading>
          <Hint size={14}>{t.opFiguresHint}</Hint>
        </>
      )}
      <Head>{t.pgReports}</Head>
      {list.length ? <Rows>{list.map(([id, icon, title, sub, Page], i) => <Row key={id} first={!i} icon={icon} title={title} sub={sub} onPress={() => nav.push(Page, {})} />)}</Rows> : <Hint>{t.notAllowed}</Hint>}
    </Screen>
  );
}
