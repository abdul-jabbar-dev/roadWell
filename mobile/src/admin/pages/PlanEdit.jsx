// Trips that repeat: a schedule starts its trips by itself on the days chosen, half an hour before they leave.
// The list (in Schedules) and the form of one schedule. Changing needs "trips".
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, Choice, Empty, Hint, Pill, Row, T, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { plainDigits, weekdaysIn } from '../../common/words.js';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, DateField, List, Loading, Picker, Screen, SearchBox, TextField, TimeField, Toggle, faultOf, useAct, useSearch } from '../kit.jsx';
import { usePlace } from '../place.js';
import { clockOf, minutesOf } from '../sums.js';
import { WEEK_SHOWN, flipDay, planBody, planForm, planReady, usualName } from './routes.sums.js';
import { fresh, useBuses, usePeople, useRoutes } from './RouteBits.jsx';
import '../words/routes.js';

const list = (x) => (Array.isArray(x) ? x : []);

/** What a schedule needs to show its state: buses, drivers, the facts of the fleet. */
function useParts(place) {
  const buses = useBuses(place), people = usePeople(), fleet = list(useGet('/admin/fleet').data);
  return useMemo(() => {
    const bus = (id) => buses.find((b) => b.busId === id), fact = (id) => fleet.find((f) => f.id === id), person = (id) => people.find((u) => u.id === id);
    const driverOf = (p) => person(p.driverId ?? (fact(p.busId)?.vendorId ? bus(p.busId)?.defaultDriverId : null));
    const drivers = people.filter((u) => u.role === 'driver' && u.status === 'active' && place.inPlace(u.branchId));
    return { buses, bus, fact, driverOf, drivers };
  }, [buses, people, fleet, place.id]); // eslint-disable-line
}

export function PlanList() {
  const t = useWords(), nav = useNav(), place = usePlace(), edit = place.can('trips');
  const got = useGet('/admin/planning', { every: 60_000 }), { routes } = useRoutes(place), parts = useParts(place), [said, setSaid] = useState('');
  const plans = useMemo(() => list(got.data?.plans).filter((p) => place.inPlace(p.branchId)), [got.data, place.id]); // eslint-disable-line
  const runs = list(got.data?.runs), route = (id) => routes.find((r) => r.id === id);
  const [q, setQ, shown] = useSearch(plans, (p) => [p.name, route(p.routeId)?.name, parts.bus(p.busId)?.name]);
  const open = (plan) => nav.push(PlanEdit, { plan, onSaved: (w) => setSaid(w ?? '') });
  return (
    <>
      <Hint size={14}>{t.rtPlansLead}</Hint>
      {edit && <View><Btn small icon="plus" label={t.rtNewPlan} disabled={!routes.length} onPress={() => open(null)} /></View>}
      {said ? <Card><T w={600}>{t.saved}. {said}</T></Card> : null}
      <Loading got={got}>
        {plans.length > 6 && <SearchBox value={q} onChange={setQ} label={t.search} />}
        {!plans.length ? <Card><Empty icon="calendar-clock" title={t.rtNoPlans} /></Card> : <List items={shown} max={60} empty={t.notFound} row={(p, first) => {
          const [tone, word, more] = planReady(p, runs, parts.bus, parts.fact, parts.driverOf(p)?.id), r = route(p.routeId), vendor = parts.fact(p.busId)?.vendor;
          return <Row key={p.id} first={first} title={`${p.departure}  ${p.name}`} sub={[`${weekdaysIn(t.lang, p.days)}${p.next ? ` · ${t.rtNext}: ${t.dayOf(p.next)} ${t.clock(p.next)}` : ''}`, r ? `${r.name}, ${p.direction === 'outgoing' ? t.fromBase : t.toBase}` : null, `${parts.bus(p.busId)?.name ?? t.rtPerTrip} · ${parts.driverOf(p)?.name ?? (vendor ? `${vendor}: ${t.rtVendorPicks}` : t.rtPerTrip)}`].filter(Boolean).join('\n')}
            right={<Pill tone={tone}>{word === 'rtClash' ? `${t.rtClash} ${more}` : t[word]}</Pill>} chevron={edit} onPress={edit ? () => open(p) : undefined} />;
        }} />}
        <Hint size={14}>{t.rtPlansNote}</Hint>
      </Loading>
    </>
  );
}

/** One schedule, new or changed. `plan` from /admin/planning, or `planId` to find it there. */
export function PlanEdit({ plan: given, planId, onSaved }) {
  const t = useWords(), place = usePlace(), got = useGet(given || planId == null ? null : '/admin/planning');
  const plan = given ?? list(got.data?.plans).find((p) => p.id === planId) ?? null;
  if (planId != null && !given && !plan) return <Screen title={t.rtPlan}><Loading got={got}><Card><Empty title={t.rtGone} /></Card></Loading></Screen>;
  return <Form key={plan?.id ?? 'new'} plan={plan} place={place} onSaved={onSaved} />;
}

function Form({ plan, place, onSaved }) {
  const t = useWords(), c = useColors(), nav = useNav(), act = useAct(), { routes } = useRoutes(place), parts = useParts(place);
  const [f, setF] = useState(() => planForm(plan, routes)), [ask, setAsk] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => { if (!plan && f.route == null && routes.length) set('route')(routes[0].id); }, [routes.length]); // eslint-disable-line
  const routeName = routes.find((r) => r.id === f.route)?.name, vendor = parts.fact(f.bus)?.vendor;
  const save = async () => {
    const fault = !f.days ? 'rtChooseDay' : f.route == null ? 'rtChooseRoute' : faultOf([['time', f.departure, true], ['date', f.from, false], ['date', f.until, false]]) || (f.from && f.until && plainDigits(f.until) < plainDigits(f.from) ? 'rtLastBeforeFirst' : '');
    if (fault) return act.setError(fault);
    let x;
    const body = planBody({ ...f, departure: clockOf(minutesOf(f.departure)), from: plainDigits(f.from), until: plainDigits(f.until) }, routeName);
    if (await act.run(async () => { x = await api(plan ? `/admin/plans/${plan.id}` : '/admin/plans', { method: plan ? 'PATCH' : 'POST', body }); })) { onSaved?.(x?.warning ?? null); nav.back(); fresh(); }
    return undefined;
  };
  return (
    <Screen title={plan ? t.rtEditPlan : t.rtNewPlan}>
      <Hint>{plan ? t.rtEditPlanLead : t.rtNewPlanLead}</Hint>
      {plan && <Toggle label={f.active ? t.active : t.rtPausedNoTrip} value={f.active} onChange={set('active')} />}
      <T size={17} w={800}>{t.rtWhen}</T>
      <View style={{ gap: 6 }}>
        <T w={600}>{t.rtDays}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {WEEK_SHOWN.map((d) => { const on = f.days.includes(String(d)); return <Pressable key={d} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => set('days')(flipDay(f.days, d))} style={{ minWidth: 46, minHeight: 46, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1.5, borderColor: on ? c.text : c.line, backgroundColor: on ? c.text : c.card, alignItems: 'center', justifyContent: 'center' }}><T w={600} c={on ? 'bg' : 'text'}>{weekdaysIn(t.lang, String(d))}</T></Pressable>; })}
        </View>
        <Hint size={14}>{f.days ? weekdaysIn(t.lang, f.days) : t.rtChooseDay}</Hint>
      </View>
      <TimeField label={t.rtLeavesAt} value={f.departure} onChangeText={set('departure')} />
      <Toggle label={t.rtNotHolidays} value={f.skip} onChange={set('skip')} />
      <T size={17} w={800}>{t.rtWhere}</T>
      <Picker label={t.route} value={f.route} options={routes.map((r) => ({ value: r.id, label: r.name }))} onChange={set('route')} />
      <Choice options={[['incoming', t.toBase], ['outgoing', t.fromBase]]} value={f.direction} onChange={set('direction')} />
      <TextField label={`${t.rtListName} (${t.optional})`} value={f.name} onChangeText={set('name')} maxLength={80} hint={f.name.trim() ? undefined : `${t.rtLeftEmpty}: ${usualName(routeName ?? t.rtTrip, f.departure)}`} />
      <T size={17} w={800}>{t.rtBusDriver}</T>
      <Picker label={t.rtBus} value={f.bus} none={t.rtBeforeEach} options={parts.buses.map((b) => ({ value: b.busId, label: b.name, sub: parts.fact(b.busId)?.vendor ?? undefined }))} onChange={set('bus')} />
      <Picker label={t.rtDriver} value={f.driver} none={vendor ? `${vendor}: ${t.rtVendorPicks}` : t.rtBeforeEach} options={parts.drivers.map((u) => ({ value: u.id, label: u.name, sub: u.driverType && u.driverType !== 'permanent' ? t[`rtDriver_${u.driverType}`] : undefined }))} onChange={set('driver')} />
      <T size={17} w={800}>{t.rtFirstLast}</T>
      <DateField label={`${t.rtFirstDay} (${t.optional})`} value={f.from} onChangeText={set('from')} />
      <DateField label={`${t.rtLastDay} (${t.optional})`} value={f.until} onChangeText={set('until')} />
      {act.error ? <T w={600} c="badFg">{t.say(act.error)}</T> : null}
      <Btn label={plan ? t.rtSaveChanges : t.rtCreatePlan} busy={act.busy} onPress={save} />
      {plan && <Btn small kind="bad" icon="delete-outline" label={t.rtDeletePlan} onPress={() => setAsk(true)} />}
      {ask && <Confirm title={`${t.rtDeletePlan}: ${plan.name}?`} text={t.rtDeletePlanMore} label={t.rtDeletePlan} work={() => api(`/admin/plans/${plan.id}`, { method: 'DELETE' })} onClose={() => setAsk(false)} onDone={() => { nav.back(); fresh(); }} />}
    </Screen>
  );
}
