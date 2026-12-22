import { useEffect, useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { Button, Card, Pill } from './ui.jsx';
import { fmtMetres } from './format.js';
import { c, themed } from './theme.js';
import { tester, useTester } from './tester.js';

const Field = ({ label, value, onChange, hint }) => (
  <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={hint} keyboardType="numbers-and-punctuation" style={s.input} placeholderTextColor={c.muted} />
  </View>
);
const Half = ({ children }) => <View style={{ flex: 1 }}>{children}</View>;
const MODES = [['route', 'Route'], ['drawn', 'Drawn'], ['straight', 'Straight']];

/** The debug driver's panel: made-up GPS with every part in your hands. */
export default function Tester({ line }) {
  const t = useTester();
  useEffect(() => { tester.route(line.line, line.stops); }, [line]);
  const [lat, setLat] = useState(''), [lng, setLng] = useState('');
  const point = () => { const [a, b] = [Number(lat), Number(lng)]; return lat && lng && Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null; };
  const length = t.drawn.cum.at(-1);

  return (
    <Card style={{ gap: 12 }}>
      <View style={s.head}>
        <Icon name="satellite-variant" size={22} color={c.dark} />
        <View style={{ flex: 1 }}><Text style={s.title}>Tester mode</Text><Text style={s.muted}>Made-up GPS. The real GPS is ignored while it is on.</Text></View>
        <Switch accessibilityLabel="Tester mode" value={t.on} onValueChange={tester.enable} trackColor={{ true: c.okBg, false: c.line }} thumbColor={t.on ? c.accent : c.passed} />
      </View>
      {t.on && (
        <>
          <View style={s.row}>
            <Pill tone={t.end || !t.going ? 'wait' : 'ok'}>{t.end ? 'Arrived' : t.going ? `Driving ${Math.round(t.kmh)} km/h` : 'Parked'}</Pill>
            <Text style={s.muted}>{t.lat ? `${t.lat.toFixed(5)}, ${t.lng.toFixed(5)}` : 'Position set when the trip starts'}</Text>
          </View>
          <View style={s.seg}>
            {MODES.map(([key, label]) => <Text key={key} accessibilityRole="button" onPress={() => tester.mode(key)} style={[s.part, t.mode === key && s.partOn]}>{label}</Text>)}
          </View>

          {t.mode === 'drawn' && (
            <View style={{ gap: 8 }}>
              <Text style={s.muted}>{t.drawn.points.length} points{length ? ` · ${fmtMetres(length)}` : ''}. Turn on drawing, then tap the map to add points.</Text>
              <View style={s.row}>
                <Half><Button kind={t.drawing ? 'primary' : 'ghost'} icon="map-marker-path" title={t.drawing ? 'Drawing: tap the map' : 'Draw on the map'} onPress={() => tester.set({ drawing: !t.drawing })} /></Half>
              </View>
              <View style={s.row}>
                <Half><Button kind="ghost" icon="arrow-left" title="Undo point" onPress={tester.undoPoint} /></Half>
                <Half><Button kind="ghost" icon="close" title="Clear path" onPress={tester.clearPoints} /></Half>
              </View>
              <View style={s.row}>
                <Half><Button kind="ghost" icon="map-marker" title="Add typed point" disabled={!point()} onPress={() => { tester.addPoint(...point()); setLat(''); setLng(''); }} /></Half>
              </View>
            </View>
          )}

          <View style={s.row}>
            <Field label="Latitude" value={lat} hint={t.lat ? t.lat.toFixed(6) : '23.709200'} onChange={setLat} />
            <Field label="Longitude" value={lng} hint={t.lng ? t.lng.toFixed(6) : '90.432500'} onChange={setLng} />
          </View>
          <Button kind="ghost" icon="map-marker" title="Jump to this place" onPress={() => { const p = point(); if (p) { tester.goto(...p); setLat(''); setLng(''); } }} disabled={!point()} />

          <View style={s.row}>
            <Half><Button kind="ghost" icon="minus" title="Slower" onPress={() => tester.faster(-10)} /></Half>
            <Half><Button kind="ghost" icon="plus" title="Faster" onPress={() => tester.faster(10)} /></Half>
          </View>
          <View style={s.row}>
            <Half><Button kind={t.going ? 'pause' : 'primary'} icon={t.going ? 'pause' : 'bus'} title={t.going ? 'Park' : 'Drive'} onPress={() => tester.set({ going: !t.going })} /></Half>
            {t.mode !== 'straight' && <Half><Button kind="ghost" icon="routes" title={t.loop ? 'Loop: on' : 'Loop: off'} onPress={() => tester.set({ loop: !t.loop })} /></Half>}
          </View>
          {t.mode === 'straight' ? (
            <Field label="Heading (0 = north, 90 = east)" value={String(Math.round(t.heading))} onChange={(v) => tester.set({ heading: Number(v) || 0 })} />
          ) : (
            <View style={s.row}>
              <Half><Button kind="ghost" icon="arrow-left" title="Start of path" onPress={tester.rewind} /></Half>
              {t.mode === 'route' ? <Half><Button kind="ghost" icon="chevron-right" title="Next stop" onPress={tester.nextStop} /></Half>
                : <Half><Button kind="ghost" icon="routes" title="Reverse" onPress={tester.reverse} /></Half>}
            </View>
          )}
        </>
      )}
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 12 },
  field: { flex: 1, gap: 4 },
  label: { color: c.muted, fontSize: 12, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, color: c.text, fontWeight: '700' },
  seg: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: c.line },
  part: { flex: 1, textAlign: 'center', paddingVertical: 10, borderRadius: 10, color: c.muted, fontWeight: '700', overflow: 'hidden' },
  partOn: { backgroundColor: c.deep, color: '#fff' },
}));
