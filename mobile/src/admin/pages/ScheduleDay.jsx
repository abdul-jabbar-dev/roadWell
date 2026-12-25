// One day of the schedule: what leaves when, with which bus and driver, and what still needs somebody. A departure of a
// schedule can be changed for that one day: another bus or driver, or not at all (PATCH /admin/runs/:id).
import { memo, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Btn, Card, Empty, Foot, Head, Hint, Pill, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { weekdaysIn } from '../../common/words.js';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { List, Loading, Picker, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { dayKey } from '../sums.js';
import { busyUntil, changesToday, dayCounts, dayNeed, dayState, gone, weekFrom, wrongWith } from './routes.sums.js';
import { fresh, useBuses, usePeople, useRoutes } from './RouteBits.jsx';
import { PlanEdit } from './PlanEdit.jsx';
import '../words/routes.js';

const MIN = 60_000;
const list = (x) => (Array.isArray(x) ? x : []);

export default function ScheduleDay() {
  const t = useWords(), c = useColors(), place = usePlace(), edit = place.can('trips'), today = dayKey();
  const [day, setDay] = useState(today), [open, setOpen] = useState(null), [said, setSaid] = useState(''), [earlier, setEarlier] = useState(false);
  const got = useGet(`/admin/day?date=${day}${place.id === 'all' ? '' : `&branch=${place.id}`}`, { every: MIN, lasting: day === today });
  const { routes } = useRoutes(place), now = Date.now();
  const items = list(got.data?.items), days = list(got.data?.days).length ? got.data.days : weekFrom(today).map((date) => ({ date }));
  const routeName = (r) => routes.find((x) => x.id === r.routeId)?.name;
  const title = (r) => String(r.name ?? routeName(r) ?? t.rtTrip).replace(/, \d{1,2}:\d{2}$/, '');
  const needs = useMemo(() => items.map((r) => [r, dayNeed(r, now)]).filter(([, n]) => n), [items]); // eslint-disable-line
  const before = day === today ? items.filter((r) => gone(r) && r.from <= now) : [], rest = items.filter((r) => !before.includes(r));
  const next = day === today ? rest.find((r) => !gone(r) && r.state !== 'running' && r.leaves > now) : null;
  const counts = dayCounts(items);
  const who = (r) => (r.busName || r.driverName || r.state !== 'planned' ? `${r.busName ?? t.rtNoBusYet}, ${r.driverName ?? t.rtNoDriverYet}` : t.rtChosenLater);
  const pick = (d) => { setDay(d); setSaid(''); };
  const row = (r, first) => <Departure key={r.key} r={r} first={first} title={title(r)} who={who(r)} next={r === next} now={now} onPress={() => setOpen(r)} />;
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {days.map((d) => {
          const on = d.date === day, [y, m, n] = d.date.split('-').map(Number), dow = new Date(y, m - 1, n).getDay();
          return (
            <Pressable key={d.date} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${t.dayOf(new Date(y, m - 1, n, 12).getTime())}${d.trips != null ? `, ${t.n(d.trips)} ${t.rtTrips}` : ''}${d.problems ? `, ${t.n(d.problems)} ${t.rtNeedYou}` : ''}`}
              onPress={() => pick(d.date)} style={{ width: 58, minHeight: 74, borderRadius: 12, borderWidth: 1.5, borderColor: on ? c.text : c.line, backgroundColor: on ? c.text : c.card, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
              <T size={13} c={on ? 'bg' : 'muted'}>{d.date === today ? t.today : weekdaysIn(t.lang, String(dow))}</T>
              <T size={20} w={800} c={on ? 'bg' : 'text'}>{t.n(n)}</T>
              <T size={12} c={d.problems ? 'badFg' : on ? 'bg' : 'muted'}>{d.trips != null ? t.n(d.trips) : ' '}{d.problems ? ' !' : ''}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <Loading got={got}>
        <Hint>{[counts.left && `${t.n(counts.left)} ${t.rtToCome}`, counts.road && `${t.n(counts.road)} ${t.onRoad}`, counts.done && `${t.n(counts.done)} ${t.done}`].filter(Boolean).join(', ') || t.rtNoTrips}</Hint>
        {said ? <Card><T w={600}>{said}</T></Card> : null}
        {needs.length > 0 && (
          <View style={{ gap: 8 }}>
            <Head>{t.n(needs.length)} {t.rtNeedYou}</Head>
            <Rows>{needs.slice(0, 20).map(([r, [text, press]], i) => <Row key={r.key} first={!i} icon="alert" tone="badFg" title={`${t.clock(r.from)}  ${title(r)}`} sub={`${t[text] ?? text}${edit ? ` · ${t[press] ?? press}` : ''}`} onPress={() => setOpen(r)} />)}</Rows>
          </View>
        )}
        {!items.length && <Card><Empty title={days.some((d) => d.trips) ? t.rtNothingThisDay : t.rtNoPlanYet} /></Card>}
        {before.length > 0 && (earlier ? <List items={before} row={row} /> : <Btn small kind="plain" label={`${t.rtEarlier} (${t.n(before.length)})`} onPress={() => setEarlier(true)} />)}
        {rest.length > 0 && <List items={rest} max={80} row={row} />}
      </Loading>
      {open && <OneRun r={open} items={items} title={title(open)} route={routeName(open)} edit={edit} onClose={() => setOpen(null)} onDone={(text) => { setOpen(null); setSaid(text); got.reload(); fresh(); }} />}
    </>
  );
}

const Departure = memo(function Departure({ r, first, title, who, next, now, onPress }) {
  const t = useWords(), [tone, word, late] = dayState(r, now), slow = r.leaves - r.from >= 5 * MIN && !gone(r);
  const more = slow ? `${t.rtLeavesAbout} ${t.clock(r.leaves)}` : next ? t.away(r.leaves - now) : word === 'rtLate' ? `${t.span(late * MIN)} ${t.late}` : word ? t[word] : '';
  return <Row first={first} title={`${t.clock(r.from)}  ${title}`} sub={[who, r.state === 'running' && r.to ? `${t.rtThereAbout} ${t.clock(r.to)}` : null].filter(Boolean).join('\n')} right={more ? <Pill tone={tone}>{more}</Pill> : null} onPress={onPress} />;
});

/** One departure: what is known, and what can be changed for this day only. */
function OneRun({ r, items, title, route, edit, onClose, onDone }) {
  const t = useWords(), nav = useNav(), place = usePlace(), act = useAct(), now = Date.now();
  const buses = useBuses(place), people = usePeople(edit), drivers = people.filter((u) => u.role === 'driver' && u.status === 'active' && (u.branchId == null || place.inPlace(u.branchId)));
  const [bus, setBus] = useState(r.busId ?? null), [driver, setDriver] = useState(r.driverId ?? null);
  const change = edit && changesToday(r, now), [, word, late] = dayState(r, now);
  const patch = (body, text) => async () => { let x; if (await act.run(async () => { x = await api(`/admin/runs/${r.runId}`, { method: 'PATCH', body }); })) onDone(x?.warning ?? text); };
  const body = { ...((bus ?? 0) !== (r.busId ?? 0) && { bus_id: bus }), ...((driver ?? 0) !== (r.driverId ?? 0) && { driver_id: driver }) };
  const until = (key, id) => { const end = busyUntil(items, r, key, id); return end ? `${t.onRoad} → ${t.clock(end)}` : undefined; };
  const facts = [[route && !title.startsWith(route) ? route : null, r.direction === 'outgoing' ? t.fromBase : t.toBase].filter(Boolean).join(', '), r.to ? `${t.clock(r.leaves)} → ${t.clock(r.to)}, ${t.span(r.to - r.leaves)}` : t.clock(r.leaves)];
  return (
    <Sheet title={title} lead={`${t.clock(r.from)}, ${t.dayOf(r.from)}`} busy={act.busy} onClose={onClose}
      foot={change && r.state === 'waiting' ? <Foot error={act.error} onBack={onClose} busy={act.busy} disabled={!Object.keys(body).length} label={t.rtSaveDay} onPress={patch(body, `${title}: ${t.rtChangedDay}`)} /> : null}>
      {facts.map((x) => <T key={x}>{x}</T>)}
      {r.problem && <T w={600} c="badFg">{t[wrongWith(r.problem)] ?? r.problem.text}</T>}
      {!change && <View><T w={600}>{r.busName || r.driverName ? `${r.busName ?? t.rtNoBusYet}, ${r.driverName ?? t.rtNoDriverYet}` : t.rtChosenLater}</T>{word ? <Hint>{word === 'rtLate' ? `${t.span(late * MIN)} ${t.late}` : t[word]}</Hint> : null}</View>}
      {r.state === 'planned' && <Hint size={14}>{t.rtTwelveHours}</Hint>}
      {r.tripId ? <Hint size={14}>{t.rtTripNo} {t.n(r.tripId)}</Hint> : null}
      {change && r.state === 'waiting' && <>
        <Picker label={t.rtBus} value={bus} none={t.rtPickBus} options={buses.map((b) => ({ value: b.busId, label: b.name, sub: b.status === 'broken' ? t.broken : until('busId', b.busId) }))} onChange={setBus} />
        <Picker label={t.rtDriver} value={driver} none={t.rtPickDriver} options={drivers.map((u) => ({ value: u.id, label: u.name, sub: until('driverId', u.id) }))} onChange={setDriver} />
      </>}
      {change && <Btn small kind={r.state === 'skipped' ? 'go' : 'plain'} icon={r.state === 'skipped' ? 'play' : 'skip-next'} busy={act.busy} label={r.state === 'skipped' ? t.rtDriveAfterAll : t.rtSkipDay} onPress={patch({ state: r.state === 'skipped' ? 'waiting' : 'skipped' }, `${title}: ${r.state === 'skipped' ? t.rtDrivesAgain : t.rtSkippedDay}`)} />}
      {!(change && r.state === 'waiting') && act.error ? <T c="badFg">{t.say(act.error)}</T> : null}
      {r.planId && edit && <Btn small kind="quiet" icon="pencil-outline" label={t.rtChangePlan} onPress={() => { onClose(); nav.push(PlanEdit, { planId: r.planId }); }} />}
    </Sheet>
  );
}
