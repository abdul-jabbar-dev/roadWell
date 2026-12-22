import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, Text, TextInput } from '../Text.jsx';
import { Button, Card, Pill } from '../ui.jsx';
import { fmtMetres } from '../format.js';
import { c, themed } from '../theme.js';
import { BLUE, Empty, Ghosts, Line } from '../parts.jsx';
import { setPrefs } from './prefs.js';

/** Every route and its stops. Tap a stop to make it yours. */
export default function Routes({ routes, prefs, mine, buses, loading, onRefresh, onStop, onShow }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(prefs.route);
  const [pulling, setPulling] = useState(false);
  const pull = async () => { setPulling(true); await onRefresh(); setPulling(false); };
  const find = text.trim().toLowerCase();
  const list = routes.filter((r) => !find || r.name.toLowerCase().includes(find) || r.stops.some((x) => x.name.toLowerCase().includes(find)))
    .sort((a, b) => (b.id === prefs.route) - (a.id === prefs.route));
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[c.accent]} />}>
      <View style={s.search}><Icon name="magnify" color={c.muted} /><TextInput style={s.input} placeholder="Search a route or stop" placeholderTextColor={c.muted} value={text} onChangeText={setText} autoCorrect={false} />
        {!!text && <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10} onPress={() => setText('')}><Icon name="close" size={20} color={c.muted} /></Pressable>}</View>
      {loading && <Ghosts />}
      {!loading && !list.length && <Empty icon="routes" title={routes.length ? 'Nothing found' : 'No routes yet'} text={routes.length ? 'Try a shorter word.' : 'Pull down to look again.'} />}
      {list.map((r) => {
        const live = buses.filter((b) => b.routeId === r.id && b.online && !b.waiting).length, own = r.id === prefs.route, shown = open === r.id || (!!find && list.length < 4);
        return (
          <Card key={r.id}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} style={s.row} onPress={() => setOpen(open === r.id ? null : r.id)}>
              <View style={[s.badge, { backgroundColor: r.color }]}><Icon name="bus-side" size={24} color="#fff" /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={s.row}><Text style={s.title} numberOfLines={1}>{r.name}</Text>{live > 0 && <Pill>{live} live</Pill>}</View>
                <Text style={s.muted} numberOfLines={1}>{r.stops[0]?.name} → {r.stops.at(-1)?.name}</Text>
                <Text style={s.muted}>{r.stops.length} stops{r.estimate?.meters ? ` · ${fmtMetres(r.estimate.meters)}` : ''}{r.estimate?.seconds ? ` · ${Math.round(r.estimate.seconds / 60)} min` : ''}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={own ? 'My route' : 'Make this my route'} accessibilityState={{ selected: own }} hitSlop={10} onPress={() => setPrefs({ route: own ? null : r.id })}><Icon name={own ? 'star' : 'star-outline'} size={28} color={own ? '#f5a300' : c.passed} /></Pressable>
            </Pressable>
            {shown && (
              <View>
                {r.stops.map((x, i) => {
                  const chosen = mine.has(x.id);
                  return (
                    <Pressable key={x.id} accessibilityRole="button" accessibilityState={{ selected: chosen }} style={({ pressed }) => [s.stop, pressed && { backgroundColor: c.soft }]} onPress={() => onStop(x)}>
                      <View style={s.rail}><View style={[s.line, { backgroundColor: i ? r.color : 'transparent' }]} /><View style={[s.dot, { borderColor: r.color }, chosen && { borderColor: BLUE, backgroundColor: BLUE }]} /><View style={[s.line, { backgroundColor: i < r.stops.length - 1 ? r.color : 'transparent' }]} /></View>
                      <Text style={[s.stopName, chosen && { color: BLUE, fontWeight: '800' }]} numberOfLines={1}>{x.name}</Text>
                      {chosen ? <Line icon="star" color={BLUE} strong>My stop</Line> : <Icon name="chevron-right" size={20} color={c.passed} />}
                    </Pressable>
                  );
                })}
                <View style={{ marginTop: 8 }}><Button kind="ghost" icon="map" title="Show on map" onPress={() => onShow(r.id)} /></View>
              </View>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 14, gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 26, backgroundColor: c.card, paddingHorizontal: 16 },
  input: { flex: 1, minHeight: 52, fontSize: 16, color: c.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, borderRadius: 10, paddingRight: 4 },
  rail: { width: 22, alignSelf: 'stretch', alignItems: 'center' },
  line: { flex: 1, width: 4 },
  dot: { width: 15, height: 15, borderRadius: 8, borderWidth: 4, backgroundColor: c.card },
  stopName: { flex: 1, color: c.text, fontSize: 15, fontWeight: '600' },
}));
