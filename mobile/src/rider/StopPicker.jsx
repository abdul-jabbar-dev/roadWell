import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Icon, Text, TextInput } from '../Text.jsx';
import { fmtMetres } from '../format.js';
import { metres } from '../gps.js';
import { c, themed } from '../theme.js';
import { BLUE, Empty } from '../parts.jsx';

/** Every place once, with the routes that stop there. Nearest first when we know where the person is. */
export function placesOf(routes, here) {
  const places = [];
  for (const r of routes) for (const s of r.stops) {
    const same = places.find((p) => metres(p.stop, s) <= 80);
    if (same) { if (!same.routes.includes(r)) same.routes.push(r); } else places.push({ stop: s, routes: [r], far: here ? metres(here, s) : null });
  }
  return places.sort((a, b) => (here ? a.far - b.far : a.stop.name.localeCompare(b.stop.name)));
}

/** "Where do you get on?" A search over all stops and routes. */
export default function StopPicker({ open, routes, here, mine, onPick, onClose }) {
  const [text, setText] = useState('');
  const places = useMemo(() => (open ? placesOf(routes, here) : []), [open, routes]); // eslint-disable-line
  const find = text.trim().toLowerCase();
  const list = find ? places.filter((p) => p.stop.name.toLowerCase().includes(find) || p.routes.some((r) => r.name.toLowerCase().includes(find))) : places;
  const done = (stop) => { setText(''); onClose(); if (stop !== undefined) onPick(stop); };
  return (
    <Modal visible={open} animationType="slide" onRequestClose={() => done()} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.card }}>
          <View style={s.bar}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => done()} style={s.back}><Icon name="arrow-left" size={26} color={c.text} /></Pressable>
            <TextInput autoFocus style={s.input} placeholder="Where do you get on?" placeholderTextColor={c.muted} value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" />
            {!!text && <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10} onPress={() => setText('')}><Icon name="close" size={22} color={c.muted} /></Pressable>}
          </View>
          <FlatList data={list} keyExtractor={(p) => String(p.stop.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}
            ListHeaderComponent={!find && (
              <Pressable accessibilityRole="button" style={s.row} onPress={() => done(null)}>
                <View style={[s.icon, { backgroundColor: '#dbe6ff' }]}><Icon name="crosshairs-gps" color={BLUE} /></View>
                <View style={{ flex: 1 }}><Text style={s.name}>Nearest stop to me</Text><Text style={s.muted}>Changes as you move</Text></View>
              </Pressable>
            )}
            ListEmptyComponent={<Empty icon="magnify" title={routes.length ? 'No stop with that name' : 'No stops yet'} text={routes.length ? 'Try a shorter word, or the name of the route.' : 'Check the connection and try again.'} />}
            renderItem={({ item: { stop, routes: on, far } }) => {
              const chosen = mine.has(stop.id);
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: chosen }} style={({ pressed }) => [s.row, pressed && { backgroundColor: c.soft }]} onPress={() => done(stop)}>
                  <View style={s.icon}><Icon name={chosen ? 'star' : 'bus-stop'} color={chosen ? BLUE : c.dark} /></View>
                  <View style={{ flex: 1, gap: 5 }}>
                    <Text style={s.name} numberOfLines={1}>{stop.name}</Text>
                    <View style={s.routes}>{on.map((r) => <View key={r.id} style={s.route}><View style={[s.dot, { backgroundColor: r.color }]} /><Text style={s.muted}>{r.name}</Text></View>)}</View>
                  </View>
                  {far != null && <Text style={s.muted}>{fmtMetres(far)}</Text>}
                </Pressable>
              );
            }} />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderColor: c.line },
  back: { width: 34, height: 44, justifyContent: 'center' },
  input: { flex: 1, minHeight: 58, fontSize: 18, fontWeight: '700', color: c.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 11 },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '700', color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  routes: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 5 },
}));
