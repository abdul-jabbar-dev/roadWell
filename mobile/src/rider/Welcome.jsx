import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '../api.js';
import { Icon, Text } from '../Text.jsx';
import { Button, Notice } from '../ui.jsx';
import { c, themed } from '../theme.js';
import { Ghosts, Line } from '../parts.jsx';
import { setPrefs } from './prefs.js';

/** One question the first time, so that the first screen already shows the right bus. */
export default function Welcome({ user }) {
  const [route, setRoute] = useState(undefined); // null = all of them
  const [routes, setRoutes] = useState(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); api('/routes').then(setRoutes).catch((e) => setError(e.message)); };
  useEffect(load, []);

  const Pick = ({ on, icon, color = c.dark, title, text, onPress }) => (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={onPress} style={[s.pick, on && s.on]}>
      <Icon name={icon} size={26} color={color} />
      <View style={{ flex: 1 }}><Text style={s.name} numberOfLines={1}>{title}</Text>{!!text && <Text style={s.muted} numberOfLines={1}>{text}</Text>}</View>
      {on ? <Icon name="check-circle" size={24} color={c.accent} /> : <View style={s.ring} />}
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={s.page}>
        <Text style={s.title}>Welcome, {user?.name?.split(' ')[0]}</Text>
        <Text style={s.muted}>You can change this later in Account.</Text>
        <Text style={s.ask}>My route</Text>
        {!routes && !error && <Ghosts n={2} />}
        {!!error && <><Notice tone="wait">{error}</Notice><Button kind="ghost" icon="refresh" title="Try again" onPress={load} /></>}
        {(routes || !!error) && <Pick on={route === null} icon="routes" title="I am not sure" text="Show every route" onPress={() => setRoute(null)} />}
        {routes?.map((r) => <Pick key={r.id} on={route === r.id} icon="bus" color={r.color} title={r.name} text={`${r.stops[0]?.name ?? ''} → ${r.stops.at(-1)?.name ?? ''}`} onPress={() => setRoute(r.id)} />)}
      </ScrollView>
      <View style={s.foot}>
        <Line icon="crosshairs-gps">Location shows your nearest stop.</Line>
        <Button title="Start" disabled={route === undefined} onPress={() => setPrefs({ route, ready: true })} />
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 20, gap: 10 },
  title: { fontSize: 28, fontWeight: '800', color: c.dark, marginTop: 10 },
  muted: { color: c.muted, fontSize: 14, lineHeight: 20 },
  ask: { fontSize: 17, fontWeight: '800', color: c.text, marginTop: 16 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, borderWidth: 2, borderColor: c.card, backgroundColor: c.card },
  on: { borderColor: c.brand, backgroundColor: c.soft },
  name: { fontSize: 16, fontWeight: '700', color: c.text },
  ring: { width: 20, height: 20, margin: 2, borderRadius: 10, borderWidth: 2, borderColor: c.passed },
  foot: { padding: 16, gap: 12, backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line },
}));
