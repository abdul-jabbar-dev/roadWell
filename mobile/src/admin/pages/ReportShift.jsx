// Shift ETA: do the buses that come in arrive before the shift starts? The latest first; the worst one can be told to everyone.
// Live positions come from the connection (live.js); the trips of the day from /board and the shifts from /admin/planning.
import { useMemo, useState } from 'react';
import { Btn, Card, Empty, Hint, Pill, Row, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet, useLive } from '../live.js';
import { usePlace } from '../place.js';
import { List, Loading, Picker, Screen, useAct } from '../kit.jsx';
import { nextShift, rowsFor, shiftState, startOfShift } from './ops.sums.js';
import '../words/ops.js';

const aboard = (bus) => { const s = bus?.trip?.seats; return s ? s.offered - s.free : null; };

export default function ShiftEta() {
  const t = useWords(), place = usePlace(), buses = useLive((s) => s.buses), act = useAct();
  const plan = useGet('/admin/planning', { every: 60_000 }), board = useGet('/board', { every: 30_000 });
  const [chosen, setChosen] = useState(null), [told, setTold] = useState(false), now = Date.now();
  const shifts = (plan.data?.shifts ?? []).filter((s) => s.branchId == null || place.id === 'all' || s.branchId === place.id);
  const shift = shifts.find((s) => s.id === chosen) ?? nextShift(shifts, now);
  const trips = (board.data?.trips ?? []).filter((x) => place.inPlace(x.branchId));
  const rows = useMemo(() => (shift ? rowsFor(shift, shifts, trips, (id) => buses?.get?.(id), now) : []), [shift, shifts, trips, buses]); // eslint-disable-line
  const start = shift && startOfShift(shift, now), late = rows.filter((r) => r.late || (r.late == null && !r.trip.endedAt)), [worst] = late;
  const say = (r) => { const [, word, min] = shiftState(r); return min ? `${t.n(min)} ${t.opMinLate}` : t[word]; };
  const tell = (r) => act.run(async () => {
    const text = `${r.trip.busName} (${r.trip.routeName ?? ''}): ${r.late == null ? t.opWontArrive : `${t.n(r.late)} ${t.opMinLate}`}, ${shift.name} ${t.at(start)}.${r.eta ? ` ${t.opExpected} ${t.at(r.eta.at)}.` : ''}`;
    await api('/admin/notices', { method: 'POST', body: { text, route_id: r.trip.routeId ?? null, branch_id: r.trip.branchId ?? place.home } });
    setTold(true);
  });
  return (
    <Screen title={t.opShiftTitle} refresh={() => { plan.reload(); board.reload(); }}>
      <Hint>{[place.branch?.name, t.dayOf(now)].filter(Boolean).join(' · ')}. {t.opShiftLead}</Hint>
      <Loading got={plan}>
        {!shifts.length ? <Card><Empty icon="timer-sand" title={t.opNoShift} more={t.opNoShiftMore} /></Card> : (
          <>
            <Picker label={t.opShift} value={shift?.id} onChange={(v) => { setTold(false); setChosen(v); }} options={shifts.map((s) => ({ value: s.id, label: `${s.name} · ${t.at(startOfShift(s, now))}` }))} />
            {worst && (
              <Card>
                <T w={800} c="badFg">{worst.trip.busName}: {worst.late == null ? t.opWontArrive : `${t.n(worst.late)} ${t.opMinLate}`}</T>
                <Hint>{[worst.trip.routeName, aboard(worst.bus) != null && `${t.n(aboard(worst.bus))} ${t.opOnBoard}`, `${shift.name} ${t.at(start)}`, worst.eta && `${t.opEta} ${t.at(worst.eta.at)}`, late.length > 1 && `${t.n(late.length - 1)} ${t.opMoreLate}`].filter(Boolean).join(' · ')}</Hint>
                <Trouble text={act.error} />
                {told ? <Pill tone="ok">{t.opNoticePosted}</Pill> : place.can('trips') && <Btn small kind="warn" icon="bullhorn" label={t.opPostNotice} busy={act.busy} onPress={() => tell(worst)} />}
              </Card>
            )}
            <Loading got={board}>
              <List max={40} items={rows} empty={`${t.opNoBusFor} ${shift?.name ?? ''}. ${t.opShiftRule}`} row={(r, first) => {
                const [tone] = shiftState(r);
                return <Row key={r.trip.id} first={first} chevron={false} icon="bus-side" title={`${r.trip.busName} · ${r.trip.routeName ?? ''}`}
                  sub={[r.trip.driverName, aboard(r.bus) != null && `${t.n(aboard(r.bus))} ${t.opOnBoard}`, r.eta ? `${t.opEta} ${t.at(r.eta.at)}${!r.eta.live && !r.eta.sure ? ` (${t.opTimetableWord})` : ''}` : null].filter(Boolean).join(' · ')}
                  right={<Pill tone={tone}>{say(r)}</Pill>} />;
              }} />
            </Loading>
          </>
        )}
      </Loading>
    </Screen>
  );
}
