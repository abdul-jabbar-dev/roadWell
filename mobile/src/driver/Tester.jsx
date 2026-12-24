// The debug driver's panel: made-up positions. Only for the developer, so it speaks English only.
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Btn, Card, Choice, Hint, Input, T } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { pathOf } from '../common/line.js';
import { useDrive } from './drive.js';
import { tester, useTester } from './tester.js';

export default function Tester({ line, stops }) {
  const s = useTester(), c = useColors(), sharing = useDrive((d) => d.sharing), [lat, setLat] = useState(''), [lng, setLng] = useState('');
  useEffect(() => { tester.route(pathOf(line), stops); }, [line, stops]);
  const point = lat && lng && Number.isFinite(+lat) && Number.isFinite(+lng) ? [+lat, +lng] : null, take = (work) => () => { work(...point); setLat(''); setLng(''); };
  const two = (...list) => <View style={{ flexDirection: 'row', gap: 8 }}>{list.map(([label, onPress, disabled]) => <Btn key={label} small kind="plain" label={label} disabled={disabled} onPress={onPress} style={{ flex: 1 }} />)}</View>;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><T w={800}>Tester mode</T><Hint size={13}>Made-up GPS. The real one is ignored.</Hint></View><Switch accessibilityLabel="Tester mode" disabled={sharing} value={s.on} onValueChange={tester.enable} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" /></View>
      {s.on && <>
        <Choice options={[['route', 'Route'], ['drawn', 'Drawn'], ['straight', 'Straight']]} value={s.mode} onChange={tester.mode} />
        <Hint>{s.end ? 'Arrived' : s.going ? `Driving ${Math.round(s.kmh)} km/h` : 'Parked'}{s.lat ? `, ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}` : ''}</Hint>
        {s.mode === 'drawn' && <>{two([s.drawing ? 'Stop drawing' : 'Draw on the map', () => tester.set({ drawing: !s.drawing })], ['Undo point', tester.undoPoint])}{two(['Clear path', tester.clearPoints], ['Add typed point', take(tester.addPoint), !point])}</>}
        {two(['Slower', () => tester.faster(-10)], ['Faster', () => tester.faster(10)])}
        {two([s.going ? 'Park' : 'Drive', () => tester.set({ going: !s.going })], [s.loop ? 'Loop: on' : 'Loop: off', () => tester.set({ loop: !s.loop })])}
        {s.mode !== 'straight' ? two(['Start of path', tester.rewind], s.mode === 'route' ? ['Next stop', tester.nextStop] : ['Reverse', tester.reverse]) : two(['Turn left', () => tester.set({ heading: (s.heading + 315) % 360 })], ['Turn right', () => tester.set({ heading: (s.heading + 45) % 360 })])}
        <View style={{ flexDirection: 'row', gap: 8 }}><Input placeholder="Latitude" keyboardType="numbers-and-punctuation" value={lat} onChangeText={setLat} style={{ flex: 1 }} /><Input placeholder="Longitude" keyboardType="numbers-and-punctuation" value={lng} onChangeText={setLng} style={{ flex: 1 }} /></View>
        <Btn small kind="plain" label="Jump to this place" disabled={!point} onPress={take(tester.goto)} />
      </>}
    </Card>
  );
}
