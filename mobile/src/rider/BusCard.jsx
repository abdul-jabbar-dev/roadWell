import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../Text.jsx';
import { Button, Card, Notice, Pill } from '../ui.jsx';
import { DIRECTION, STATUS } from '../ride.js';
import { ago, fmtDelay, fmtEta, fmtTime, kmh } from '../format.js';
import { c, themed } from '../theme.js';
import { BLUE, Line } from '../parts.jsx';
import { REPORTS } from './StopCard.jsx';

export const call = (phone) => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});
/** [text, pill tone] */
export const stateOf = (b) => (b.paused ? ['Paused', 'wait'] : b.waiting ? ['Not started', 'off'] : !b.online ? ['No signal', 'bad'] : b.offRoute ? ['Off route', 'wait'] : [fmtDelay(b.delaySec) ?? 'On the way', b.delaySec > 300 ? 'wait' : 'ok']);

/** One line in "Buses on the way". */
export function BusRow({ bus, route, onPress }) {
  const [text, tone] = stateOf(bus);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.busRow, pressed && { opacity: 0.7 }]}>
      <View style={[s.badge, { backgroundColor: bus.online ? route?.color ?? c.accent : c.passed }]}><Icon name="bus" size={22} color="#fff" /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.name} numberOfLines={1}>{bus.name}</Text>
        <Text style={s.muted} numberOfLines={1}>{route?.name}{STATUS[bus.status] ? ` · ${STATUS[bus.status].label}` : ''}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>{bus.eta && <Text style={s.eta}>{fmtEta(bus.eta.seconds)}</Text>}<Pill tone={tone}>{text}</Pill></View>
    </Pressable>
  );
}

/** Everything about the bus that was tapped. Its name is in the panel's top row. */
export default function BusCard({ bus, route, now, mine, following, onFollow, onClose, onStop }) {
  const { trip } = bus;
  const [text, tone] = stateOf(bus);
  const eta = new Map(bus.etas.map((e) => [e.stopId, e.seconds]));
  const next = bus.etas[0]?.stopId, ahead = route?.stops.findIndex((x) => x.id === next) ?? -1; // what lies before the next stop is over
  return (
    <Card>
      <View style={s.row}>
        <View><Pill tone={tone}>{text}</Pill></View>
        <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{bus.plate}{bus.online ? ` · ${ago(now - bus.seenAt)}` : ''}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} style={s.close} onPress={onClose}><Icon name="close" size={20} color={c.text} /></Pressable>
      </View>
      {bus.report && <Notice tone="wait">{REPORTS[bus.report.kind]}: reported by the driver</Notice>}
      {route?.custom && <Notice tone="wait">The route is changed for this trip{route.note ? `: ${route.note}` : ''}</Notice>}
      <View style={s.facts}>
        <Fact icon="speedometer" value={bus.online && !bus.waiting ? `${kmh(bus.speed)} km/h` : '—'} label="Speed" />
        <Fact icon="seat-passenger" value={STATUS[bus.status]?.label ?? 'Unknown'} label="Seats" />
        <Fact icon="flag-checkered" value={trip ? fmtTime(bus.online && trip.arrival ? trip.arrival : trip.expectedEnd) : '—'} label="Last stop" />
      </View>
      <View style={s.row}>
        {bus.lat != null && <View style={{ flex: 1 }}><Button kind="ghost" icon="crosshairs-gps" title={following ? 'Following' : 'Follow'} onPress={onFollow} /></View>}
        {!!trip?.driverPhone && <View style={{ flex: 1 }}><Button kind="ghost" icon="phone" title="Call driver" onPress={() => call(trip.driverPhone)} /></View>}
      </View>
      {trip && <Line icon={trip.direction === 'outgoing' ? 'arrow-left' : 'school'}>{DIRECTION[trip.direction]} · started {fmtTime(trip.startAt)}</Line>}
      <View>
        {route?.stops.map((stop, i) => {
          const passed = !bus.waiting && (i < ahead || !!bus.passed?.includes(stop.id)), isNext = stop.id === next, own = mine.has(stop.id), seconds = eta.get(stop.id);
          return (
            <Pressable key={stop.id} accessibilityRole="button" onPress={() => onStop(stop)} style={[s.stop, isNext && s.next]}>
              <View style={s.rail}>
                <View style={[s.line, { backgroundColor: i === 0 ? 'transparent' : passed || isNext ? c.line : route.color }]} />
                <View style={[s.dot, { borderColor: passed ? c.passed : route.color ?? c.accent }, isNext && { backgroundColor: route.color }, own && { borderColor: BLUE, backgroundColor: BLUE }]} />
                <View style={[s.line, { backgroundColor: i === route.stops.length - 1 ? 'transparent' : passed ? c.line : route.color }]} />
              </View>
              <View style={{ flex: 1 }}><Text style={[s.stopName, passed && { color: c.muted, fontWeight: '400' }, own && { color: BLUE, fontWeight: '800' }]} numberOfLines={1}>{stop.name}</Text>{own && <Text style={[s.muted, { color: BLUE }]}>Your stop</Text>}</View>
              {passed ? <Icon name="check" size={18} color={c.passed} /> : seconds != null
                ? <View style={{ alignItems: 'flex-end' }}><Text style={s.time}>{fmtEta(seconds)}</Text><Text style={s.muted}>{fmtTime(now + seconds * 1000)}</Text></View>
                : <Text style={s.muted}>{stop.at ? fmtTime(stop.at) : ''}</Text>}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
const Fact = ({ icon, value, label }) => <View style={s.fact}><Icon name={icon} size={18} color={c.dark} /><Text style={s.factValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text><Text style={s.muted}>{label}</Text></View>;

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 16, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  eta: { fontSize: 18, fontWeight: '800', color: c.dark },
  busRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.card, borderRadius: 18, padding: 12 },
  badge: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  close: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, backgroundColor: c.bg, borderRadius: 14, padding: 10, alignItems: 'center', gap: 2 },
  factValue: { color: c.text, fontSize: 15, fontWeight: '800' },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, borderRadius: 12, paddingRight: 8 },
  next: { backgroundColor: c.bg },
  rail: { width: 22, alignSelf: 'stretch', alignItems: 'center' },
  line: { flex: 1, width: 4 },
  dot: { width: 15, height: 15, borderRadius: 8, borderWidth: 4, backgroundColor: c.card },
  stopName: { color: c.text, fontSize: 15, fontWeight: '600' },
  time: { color: c.dark, fontWeight: '800', fontSize: 15 },
}));
