import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../Text.jsx';
import { Button, Card, Pill } from '../ui.jsx';
import { c, themed } from '../theme.js';

const Person = ({ p }) => (
  <View style={s.person}>
    <Icon name={p.priority ? 'account-tie' : 'school'} size={18} color={c.dark} />
    <Text style={s.name} numberOfLines={1}>{p.name}</Text>
    {!!p.memberId && <Text style={s.id}>{p.memberId}</Text>}
    {p.priority && <Pill tone="wait">Priority</Pill>}
  </View>
);

/** The "I'm waiting here" card: start and stop, and who else is waiting or on board (public name and ID only). */
export default function WaitingHere({ here, locationError, wait, riders, buses, noBus }) {
  const [open, setOpen] = useState(false);
  const on = wait.state?.state === 'onboard';
  const waiting = riders.waiting;
  const rides = Object.entries(riders.onboard);
  const onboardTotal = rides.reduce((n, [, r]) => n + r.count, 0);
  const nameOf = (id) => buses.find((b) => String(b.busId) === String(id))?.name ?? 'Bus';

  const crowd = on ? riders.onboard[wait.state.busId]?.count : null;
  const title = on ? `You are on ${wait.state.busName ?? 'the bus'}` : wait.active ? 'You are waiting here' : 'Waiting for a bus?';
  const text = on ? `Counted on the bus automatically${crowd ? ` · ${crowd} on board` : ''}` : noBus && !wait.active ? 'No upcoming or ongoing trip today' : wait.active ? 'Boarding is noticed by itself' : !here ? locationError || 'Finding your location…' : '';

  // On the bus: only the way out, for when it counted you by mistake (standing next to a bus you did not take).
  if (on) return (
    <Card style={s.card}>
      <Button kind="stop" icon="close" title="I missed this bus" onPress={wait.missed} />
      <Text style={s.muted}>Tap it if you are not on {wait.state.busName ?? 'this bus'}. It will not count you on it again for 5 minutes.</Text>
      {!!wait.error && <Text style={[s.muted, { color: c.bad }]}>{wait.error}</Text>}
    </Card>
  );

  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={[s.icon, on && { backgroundColor: c.go }]}><Icon name={on ? 'bus-side' : 'human-greeting-variant'} size={24} color={on ? '#fff' : c.dark} /></View>
        <View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{!!text && <Text style={s.muted}>{text}</Text>}</View>
      </View>
      {!on && (wait.active
        ? <Button kind="ghost" icon="close" title="Stop sharing" onPress={wait.stop} />
        : <Button icon="map-marker" title="I'm waiting here" disabled={!here || noBus} onPress={wait.start} />)}
      {!!wait.error && <Text style={[s.muted, { color: c.bad }]}>{wait.error}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Show who is waiting" onPress={() => setOpen(!open)} style={s.counts}>
        <Icon name="account-group" size={20} color={c.dark} />
        <Text style={s.countText}>{waiting.count} waiting{waiting.priority ? ` (${waiting.priority} priority)` : ''} · {onboardTotal} on buses</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={c.muted} />
      </Pressable>
      {open && (
        <View style={{ gap: 6 }}>
          {waiting.people.length === 0 && rides.length === 0 && <Text style={s.muted}>Nobody is sharing right now.</Text>}
          {waiting.people.length > 0 && <Text style={s.group}>Waiting</Text>}
          {waiting.people.map((p, i) => <Person key={`w${i}`} p={p} />)}
          {rides.map(([id, r]) => (
            <View key={id} style={{ gap: 6 }}>
              <Text style={s.group}>{nameOf(id)} · {r.count} on board</Text>
              {r.people.map((p, i) => <Person key={`${id}-${i}`} p={p} />)}
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  icon: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 13, lineHeight: 19 },
  counts: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  countText: { flex: 1, color: c.dark, fontWeight: '700' },
  group: { color: c.muted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', marginTop: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, color: c.text, fontWeight: '600' },
  id: { color: c.muted, fontSize: 13 },
}));
