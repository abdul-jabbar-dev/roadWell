import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Vibration, View } from 'react-native';
import * as Location from 'expo-location';
import { Icon, Text } from './Text.jsx';
import { api } from './api.js';
import { reportStatus } from './tracking.js';
import { Button, Card, Choice, Notice, Pill } from './ui.jsx';
import { DIRECTION, STATUS, iconOf, isFaculty, notFree, usualDirection } from './ride.js';
import { fmtTime, fmtEta, fmtMetres, ago } from './format.js';
import { c, themed } from './theme.js';
import { Line } from './parts.jsx';
import { atCampus } from './campus.js';
import { t, digits } from './i18n.js';

/** The trip this driver has to drive, before it starts. */
export function MyRide({ trip, route, bus, now, paused }) {
  const late = now - trip.startAt;
  return (
    <Card>
      <View style={s.row}>
        <Text style={s.label}>{trip.self ? t('You chose this ride') : t('Your ride')}</Text>
        {paused ? <Pill tone="wait">{t('Paused')}</Pill> : <Pill tone={late > 10 * 60_000 ? 'wait' : 'ok'}>{late < -60_000 ? t('Starts {time}', { time: fmtTime(trip.startAt) }) : t('Ready to start')}</Pill>}
      </View>
      <Line icon={trip.direction === 'outgoing' ? 'arrow-left' : 'school'}>{t(DIRECTION[trip.direction])}</Line>
      <Line icon="bus">{bus.name} · {bus.plate}</Line>
      {route?.stops.length > 0 && (
        <View style={s.ends}>
          <End color="#16a34a" name={route.stops[0].name} time={trip.startAt} />
          {route.stops.length > 2 && <Text style={s.between}>{t(route.stops.length === 3 ? '{n} stop between' : '{n} stops between', { n: route.stops.length - 2 })}</Text>}
          <End color="#dc2626" name={route.stops.at(-1).name} time={trip.expectedEnd} />
        </View>
      )}
    </Card>
  );
}

const End = ({ color, name, time }) => (
  <View style={s.end}>
    <View style={[s.dot, { backgroundColor: color }]} />
    <Text style={s.endName} numberOfLines={1}>{name}</Text>
    <Text style={s.endTime}>{fmtTime(time)}</Text>
  </View>
);

/** No trip from the admin: the driver picks the direction, route and a free bus. */
export function ChooseRide({ me, routes, buses, onStart, onPreview, busy }) {
  const [direction, setDirection] = useState(() => usualDirection());
  const [chosen, setChosen] = useState(false); // the driver picked a direction: the phone's place no longer decides
  const picked = useRef(false); // the same, for the place lookup below, which started before the driver tapped
  const [place, setPlace] = useState(null); // 'campus' | 'away' | null (not known yet)
  // At the university the ride leaves it; anywhere else it goes to it. Asked only when the permission is already given.
  useEffect(() => {
    let gone = false;
    (async () => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) return;
      const p = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      if (gone || !p) return;
      const at = atCampus({ lat: p.coords.latitude, lng: p.coords.longitude });
      setPlace(at ? 'campus' : 'away');
      if (!picked.current) setDirection(at ? 'outgoing' : 'incoming');
    })().catch(() => {});
    return () => { gone = true; };
  }, []); // eslint-disable-line
  const [pickedRoute, setRoute] = useState(null);
  const [pickedBus, setBus] = useState(null);
  const [all, setAll] = useState(false); // also show the buses that cannot be taken
  const usable = routes.filter((r) => r.stops.length > 1);
  const taken_ = (b) => !me.developer && notFree(b, me.id); // the debug driver may take any bus
  const free = (id) => buses.some((b) => b.busId === id && !taken_(b));
  const routeId = pickedRoute ?? [me.usual?.routeId, me.bus?.route_id].find((id) => usable.some((r) => r.id === id)) ?? (usable.length === 1 ? usable[0].id : null);
  const busId = [pickedBus, me.usual?.busId, me.bus?.id].find((id) => id != null && free(id)) ?? null;
  const route = usable.find((r) => r.id === routeId);
  const spare = buses.filter((b) => !taken_(b)), taken = buses.filter(taken_);
  useEffect(() => onPreview(route ? { route, direction } : null), [route, direction]); // eslint-disable-line

  return (
    <Card>
      <View style={s.pair}>
        {Object.entries(DIRECTION).map(([k, text]) => <Choice key={k} style={{ flex: 1 }} on={direction === k} title={t(text)} onPress={() => { picked.current = true; setChosen(true); setDirection(k); }} />)}
      </View>
      {!!place && !chosen && <Text style={s.muted}>{place === 'campus' ? t('You are at the university: the ride leaves from here.') : t('You are away from the university: the ride goes to it.')}</Text>}
      <Text style={s.step}>{t('Route')}</Text>
      {!usable.length && <Notice tone="wait">{t('There are no routes yet. Ask the admin to add one.')}</Notice>}
      {usable.map((r) => (
        <Choice key={r.id} on={routeId === r.id} color={r.color} title={r.name} onPress={() => setRoute(r.id)}
          text={t('{first} · {n} stops', { first: r.stops[0].name, n: r.stops.length }) + (r.estimate?.seconds ? ` · ${t('{m} min', { m: Math.round(r.estimate.seconds / 60) })}` : '')} />
      ))}
      <Text style={s.step}>{t('Bus')}</Text>
      {!buses.length && <Notice tone="wait">{t('There are no buses yet. Ask the admin to add one.')}</Notice>}
      {!!buses.length && !spare.length && <Notice tone="wait">{t('Every bus is in use or broken now.')}</Notice>}
      {[...spare, ...(all ? taken : [])].map((b) => {
        const why = taken_(b);
        return <Choice key={b.busId} on={busId === b.busId} disabled={!!why} title={`${isFaculty(b) ? `${t('FC')} · ` : ''}${iconOf(b).emoji} ${b.name}`} text={b.plate} aside={why ?? t('Free')} onPress={() => setBus(b.busId)} />;
      })}
      {taken.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} hitSlop={6} onPress={() => setAll(!all)}><Line icon={all ? 'chevron-up' : 'chevron-down'} color={c.accent} strong>{t(`${all ? 'Hide' : 'Show'} {n} ${taken.length === 1 ? 'bus' : 'buses'} not free`, { n: taken.length })}</Line></Pressable>}
      <Button icon="play" title={t('Start this ride')} busy={busy} disabled={!route || busId == null} onPress={() => onStart({ route_id: routeId, bus_id: busId, direction })} />
    </Card>
  );
}

const REPORTS = { jam: ['traffic-light', 'Traffic jam'], late: ['clock-alert-outline', 'Running late'], accident: ['car-emergency', 'Accident'] }; // translated where shown

/** One tap tells the students why the bus is late. */
export function Reports({ view, onError }) {
  const [sending, setSending] = useState(false);
  async function report(kind) {
    setSending(true);
    onError('');
    try { await api('/driver/report', { method: 'POST', body: { kind: view.report?.kind === kind ? null : kind } }); Vibration.vibrate(20); } catch (e) { onError(e.message); }
    setSending(false);
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{t('Tell the students')}</Text>
      <View style={s.grid}>
        {Object.entries(REPORTS).map(([key, [icon, text]]) => <Tile key={key} icon={icon} text={t(text)} on={view.report?.kind === key} bg={c.warnBg} fg={c.warnText} disabled={sending} onPress={() => report(key)} />)}
      </View>
    </View>
  );
}

/** Big enough to hit in a moving bus. */
const Tile = ({ icon, text, hint, on, bg, fg, disabled, faded, onPress }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={hint ? `${text}. ${hint}` : text} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.tile, on && { backgroundColor: bg, borderColor: fg }, (faded || pressed) && { opacity: 0.5 }]}>
    <Icon name={icon} size={26} color={on ? fg : c.dark} /><Text style={[s.tileText, on && { color: fg }]} numberOfLines={1}>{text}</Text>
  </Pressable>
);

/** Every stop of the trip: passed, next, and when the bus gets there. */
export function Stops({ route, view, distances, waiting = {}, ahead, now }) {
  const eta = new Map(view.etas.map((e) => [e.stopId, e.seconds]));
  const next = view.etas[0]?.stopId;
  return (
    <Card>
      <View style={s.row}><Text style={s.label}>{t('Stops')}</Text>{ahead > 0 && <Line icon="human-greeting-variant" color={c.warnText} strong>{t('{n} waiting ahead', { n: ahead })}</Line>}</View>
      {route.stops.map((stop, i) => {
        const passed = view.passed.includes(stop.id), isNext = stop.id === next;
        return (
          <View key={stop.id} style={s.stopRow}>
            <View style={s.rail}>
              <View style={[s.railLine, i === 0 && { backgroundColor: 'transparent' }, passed && i > 0 && { backgroundColor: c.passed }]} />
              <View style={[s.railDot, { backgroundColor: passed ? c.passed : isNext ? '#fabf28' : c.brand }]} />
              <View style={[s.railLine, i === route.stops.length - 1 && { backgroundColor: 'transparent' }]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.endName, { flex: 0 }, passed && { color: c.muted }, isNext && { fontWeight: '800', color: c.dark }]} numberOfLines={1}>{stop.name}</Text>
              <Text style={s.muted}>{stop.at ? t('Planned {time}', { time: fmtTime(stop.at) }) : ''}{!passed && distances[i] > 0 ? `${stop.at ? ' · ' : ''}${fmtMetres(distances[i])}` : ''}</Text>
            </View>
            {!passed && !!waiting[stop.id] && <View style={s.badge}><Icon name="human-greeting-variant" size={15} color={c.warnText} /><Text style={s.badgeText}>{digits(waiting[stop.id])}</Text></View>}
            {passed ? <Icon name="check" size={18} color={c.passed} /> : eta.get(stop.id) != null && <View style={{ alignItems: 'flex-end' }}><Text style={s.endTime}>{fmtEta(eta.get(stop.id))}</Text><Text style={s.muted}>{fmtTime(now + eta.get(stop.id) * 1000)}</Text></View>}
          </View>
        );
      })}
    </Card>
  );
}

/** Four buttons: how full is the bus, or is it broken? Students see the answer at once. */
export function BusStatus({ bus, now, onError }) {
  const [saving, setSaving] = useState(null);
  async function save(status) {
    setSaving(status ?? 'none');
    onError('');
    // During a trip it is saved on the phone first, so it also works without internet.
    try { await (bus.trip ? reportStatus(bus.trip.id, status) : api('/driver/status', { method: 'POST', body: { status } })); } catch (e) { onError(e.message); }
    setSaving(null);
  }
  function press(key) {
    if (key === bus.status) return save(null); // tap again to clear
    if (key !== 'broken') return save(key);
    Alert.alert(t('Is the bus broken?'), t('Everyone will see that this bus cannot go on.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Yes, broken'), style: 'destructive', onPress: () => save(key) },
    ]);
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={s.row}>
        <Text style={s.label}>{t('Bus status')}</Text>
        <Text style={s.muted}>{bus.status && bus.statusAt ? t('Updated {when}', { when: ago(now - bus.statusAt) }) : t('Not set')}</Text>
      </View>
      <View style={s.grid}>
        {Object.entries(STATUS).map(([key, x]) => <Tile key={key} icon={x.glyph} text={t(x.label)} hint={t(x.hint)} on={bus.status === key} bg={x.bg} fg={x.fg} disabled={!!saving} faded={saving && saving !== key} onPress={() => press(key)} />)}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  pair: { flexDirection: 'row', gap: 8 },
  label: { color: c.muted, fontSize: 14, fontWeight: '800' },
  muted: { color: c.muted, fontSize: 13 },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rail: { width: 14, alignSelf: 'stretch', alignItems: 'center', marginVertical: -5 },
  railLine: { flex: 1, width: 3, backgroundColor: c.line },
  railDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#fff', elevation: 1 },
  step: { color: c.text, fontWeight: '700', marginTop: 4 },
  ends: { backgroundColor: c.bg, borderRadius: 12, padding: 12, gap: 6 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  endName: { flex: 1, color: c.text, fontWeight: '600' },
  endTime: { color: c.text, fontWeight: '800' },
  between: { color: c.muted, fontSize: 12, marginLeft: 22 },
  grid: { flexDirection: 'row', gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 99, paddingVertical: 4, paddingHorizontal: 9, backgroundColor: c.warnBg },
  badgeText: { color: c.warnText, fontWeight: '800' },
  tile: { flex: 1, minHeight: 72, borderRadius: 16, borderWidth: 2, borderColor: c.card, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2 },
  tileText: { color: c.text, fontSize: 12, fontWeight: '700' },
}));
