// One route: its map and stops, its regular riders, rules, who sees it, the bill per trip, its departure times; change or delete it.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Foot, Head, Hint, Row, Rows, Sheet, T, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { FormSheet, Loading, NumberField, Screen, Stats, TimeField, faultOf, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { minutesOf, numberOf } from '../sums.js';
import { metres, isSpot } from './routes.sums.js';
import { Consequences, fresh, useRoutes } from './RouteBits.jsx';
import RouteMap from './RouteMap.jsx';
import RouteEdit from './RouteEdit.jsx';
import { RouteRiders, RouteRules, RouteSight } from './RouteMore.jsx';
import '../words/routes.js';

export default function RouteOne({ id }) {
  const t = useWords(), nav = useNav(), place = usePlace(), got = useRoutes(place), base = useGet('/base').data;
  const route = got.routes.find((r) => r.id === id), [open, setOpen] = useState(null);
  const stops = useMemo(() => (Array.isArray(route?.stops) ? route.stops : []), [route]);
  const points = useMemo(() => stops.map((s, i) => ({ key: `${s.id ?? 'x'}-${i}`, lat: s.lat, lng: s.lng, name: s.name, n: i + 1, kind: i === 0 ? 'depot' : i === stops.length - 1 && isSpot(base) && isSpot(s) && metres(s, base) < 200 ? 'end' : 'stop' })), [stops, base]);
  if (!route) return <Screen title={t.route} refresh={got.reload}><Loading got={got}><Card><Empty icon="routes" title={t.rtGone} /></Card></Loading></Screen>;
  const times = Array.isArray(route.schedules) ? route.schedules : [];
  const edit = place.can('routes');
  return (
    <Screen title={route.name} refresh={got.reload}>
      <RouteMap points={points} line={route.path} color={route.color} height={240} />
      <Stats items={[[t.stopsWord, t.n(stops.length)], route.estimate?.meters ? [t.rtDistance, t.far(route.estimate.meters)] : null, route.estimate?.seconds ? [t.rtUsualTime, t.span(route.estimate.seconds * 1000)] : null]} />
      {edit && <View style={{ flexDirection: 'row', gap: 10 }}><Btn small kind="plain" icon="pencil-outline" label={t.rtEdit} style={{ flex: 1 }} onPress={() => nav.push(RouteEdit, { route })} /><Btn small kind="bad" icon="delete-outline" label={t.remove} style={{ flex: 1 }} onPress={() => setOpen('delete')} /></View>}

      <Head>{t.rtStops}</Head>
      {stops.length ? <Rows>{stops.map((s, i) => <Row key={`${s.id}-${i}`} first={!i} title={`${t.n(i + 1)}. ${s.name}`} sub={points[i]?.kind === 'depot' ? t.rtDepot : points[i]?.kind === 'end' ? t.rtEnd : undefined} chevron={false} />)}</Rows> : <Card><Empty icon="map-marker" title={t.rtNoStops} /></Card>}

      <Head>{t.rtAbout}</Head>
      <Rows>
        <Row first icon="account-group" title={t.rtRiders} sub={t.rtRidersMore} onPress={() => nav.push(RouteRiders, { route })} />
        <Row icon="gavel" title={t.rtRules} sub={t.rtRulesMore} onPress={() => nav.push(RouteRules, { id })} />
        <Row icon="eye-outline" title={t.rtWhoSees} sub={t.rtWhoSeesMore} onPress={() => nav.push(RouteSight, { id, name: route.name })} />
        {route.bill !== undefined && <Row icon="cash" title={t.rtBill} right={route.bill == null ? t.rtNotSet : t.taka(route.bill)} chevron={place.can('buses')} onPress={place.can('buses') ? () => setOpen('bill') : undefined} />}
      </Rows>

      <Head right={edit ? <Btn small kind="quiet" icon="plus" label={t.add} onPress={() => setOpen('time')} /> : null}>{t.rtTimes}</Head>
      {times.length ? <Rows>{times.map((s, i) => <Row key={s.id} first={!i} icon="clock-outline" title={s.departure} right={edit ? t.remove : undefined} tone="text" chevron={false} onPress={edit ? () => setOpen({ time: s }) : undefined} />)}</Rows> : <Hint size={14}>{t.rtNoTimes}</Hint>}

      {open === 'delete' && <DeleteRoute route={route} onClose={() => setOpen(null)} onDone={() => { nav.back(); fresh(); }} />}
      {open === 'bill' && <BillForm route={route} onClose={() => setOpen(null)} onDone={fresh} />}
      {open === 'time' && <TimeForm route={route} onClose={() => setOpen(null)} onDone={fresh} />}
      {open?.time && <DropTime s={open.time} onClose={() => setOpen(null)} onDone={fresh} />}
    </Screen>
  );
}

/** "Sure?" with what goes with it. */
function DeleteRoute({ route, onClose, onDone }) {
  const t = useWords(), act = useAct();
  const yes = async () => { if (await act.run(() => api(`/admin/routes/${route.id}`, { method: 'DELETE' }))) { onClose(); onDone(); } };
  return (
    <Sheet title={`${t.rtDeleteRoute}: ${route.name}`} busy={act.busy} onClose={onClose} foot={<Foot error={act.error} onBack={onClose} busy={act.busy} kind="stop" label={t.remove} onPress={yes} />}>
      <T size={17}>{t.removeSure}</T>
      <Consequences kind="route" id={route.id} />
    </Sheet>
  );
}

function BillForm({ route, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState(route.bill == null ? '' : String(route.bill));
  const fault = () => { const f = faultOf([['number', v, false]]); if (f) return f; const n = numberOf(v); return n != null && (n < 0 || !Number.isInteger(n)) ? 'badNumber' : ''; };
  return (
    <FormSheet title={t.rtBill} lead={route.name} fault={fault} onClose={onClose} onDone={onDone} save={() => api(`/admin/routes/${route.id}/bill`, { method: 'PUT', body: { bill: numberOf(v) } })}>
      <NumberField label={t.rtBillLabel} hint={t.rtBillHint} value={v} onChangeText={setV} keyboardType="number-pad" />
    </FormSheet>
  );
}

function TimeForm({ route, onClose, onDone }) {
  const t = useWords(), [v, setV] = useState('');
  const clean = () => { const m = minutesOf(v); return m == null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  return (
    <FormSheet title={t.rtAddTime} lead={route.name} label={t.add} fault={() => faultOf([['time', v, true]])} onClose={onClose} onDone={onDone} save={() => api(`/admin/routes/${route.id}/schedules`, { method: 'POST', body: { departure: clean() } })}>
      <TimeField label={t.rtLeavesAt} value={v} onChangeText={setV} />
      <Hint size={14}>{t.rtTimesMore}</Hint>
    </FormSheet>
  );
}

function DropTime({ s, onClose, onDone }) {
  const t = useWords(), act = useAct();
  const yes = async () => { if (await act.run(() => api(`/admin/schedules/${s.id}`, { method: 'DELETE' }))) { onClose(); onDone(); } };
  return <Sheet title={`${t.rtDropTime} ${s.departure}?`} busy={act.busy} onClose={onClose} foot={<Foot error={act.error} onBack={onClose} busy={act.busy} kind="stop" label={t.remove} onPress={yes} />}><T size={17}>{t.removeSure}</T></Sheet>;
}
