// The seats as they are in the vehicle: two, the aisle, two; and a last row of five.
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Hint, Icon, T, useWords } from './ui.jsx';
import { useColors } from './look.js';

const Seat = memo(function Seat({ s, state, word, off, onPress }) {
  const c = useColors(), t = useWords(), look = { free: [c.card, c.text, c.line], boarded: [c.ok, c.onOk, c.ok], mine: [c.ok, c.onOk, c.ok], reserved: [c.go, c.onGo, c.go], chosen: [c.text, c.bg, c.text], taken: [c.soft, c.muted, c.line], out: [c.soft, c.muted, c.soft] }[state];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: state === 'chosen', disabled: off }} accessibilityLabel={`${t.seat} ${s.seat}, ${word}${s.booking?.name ? `, ${s.booking.name}` : ''}`} disabled={off} onPress={() => onPress(s)} android_ripple={{ color: c.ripple }}
      style={{ flex: 1, height: 52, borderRadius: 10, borderWidth: 1.5, backgroundColor: look[0], borderColor: look[2], alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <T size={15} w={800} c={look[1]} style={state === 'out' && { textDecorationLine: 'line-through' }}>{s.seat}</T>
    </Pressable>
  );
});
/** `words`: a word for each state. `stateOf(seat)`: how it is shown, when that is not its own state. */
export function SeatPlan({ seats, words, onPress, off, stateOf = (s) => s.state }) {
  const t = useWords(), rows = new Map();
  for (const s of seats) { const r = s.seat.slice(0, -1); rows.set(r, [...(rows.get(r) ?? []), s]); }
  const five = [...rows.values()].some((r) => r.length > 3); // as wide as the widest row
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Hint>{t.front}</Hint><Icon name="steering" size={26} c="muted" /></View>
      {[...rows].map(([r, list]) => {
        const cells = [0, 1, 2, 3, 4].map(() => null);
        for (const s of list) { const n = 'ABCDE'.indexOf(s.seat.at(-1)); cells[list.length > 4 || n < 2 ? n : n + 1] = s; }
        return <View key={r} style={{ flexDirection: 'row', gap: 8 }}>{cells.slice(0, five ? 5 : 4).map((s, i) => (s ? <Seat key={s.seat} s={s} state={stateOf(s)} word={words[stateOf(s)]} onPress={onPress} off={off(s)} /> : <View key={i} style={{ flex: 1 }} />))}</View>;
      })}
    </View>
  );
}
