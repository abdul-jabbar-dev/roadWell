import { useCallback, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { c, shadow, themed } from './theme.js';

export const BLUE = '#1d4ed8';

/** Always the same function, that does what the newest one does. Lets the map skip drawing when nothing changed. */
export function useStable(fn) {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((...args) => latest.current(...args), []);
}

/** An icon and a few words on one line. */
export const Line = ({ icon, color = c.muted, children, strong, style }) => (
  <View style={[p.line, style]}><Icon name={icon} size={16} color={color} /><Text numberOfLines={1} style={[p.lineText, strong && { fontWeight: '700' }, { color }]}>{children}</Text></View>
);

export const Round = ({ icon, label, on, onPress, color = c.text }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} hitSlop={4} onPress={onPress} style={({ pressed }) => [p.round, on && p.roundOn, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={23} color={on ? '#fff' : color} />
  </Pressable>
);

export const Chip = ({ icon, title, on, onPress }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress} style={({ pressed }) => [p.chip, on && p.chipOn, pressed && { opacity: 0.6 }]}>
    {icon && <Icon name={icon} size={17} color={on ? '#fff' : c.dark} />}<Text style={[p.chipText, on && { color: '#fff' }]}>{title}</Text>
  </Pressable>
);

/** A round picture from an https address; the first letter of the name while there is none, or it cannot be loaded. */
export function Avatar({ url, name, size = 60 }) {
  const [broken, setBroken] = useState(false);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[p.avatar, round]}>
      {url && !broken
        ? <Image source={{ uri: url }} style={round} resizeMode="cover" onError={() => setBroken(true)} accessibilityLabel={name ? `Picture of ${name}` : undefined} />
        : <Text style={{ color: '#fff', fontSize: size * 0.43, fontWeight: '800' }}>{(name ?? '?').trim()[0]?.toUpperCase()}</Text>}
    </View>
  );
}

/** Nothing to show: say why, and what to do. */
export const Empty = ({ icon, title, text }) => (
  <View style={p.empty}><View style={p.emptyIcon}><Icon name={icon} size={30} color={c.accent} /></View><Text style={p.emptyTitle}>{title}</Text>{!!text && <Text style={p.emptyText}>{text}</Text>}</View>
);

/** Grey shapes in the place of what is still loading. */
export const Ghosts = ({ n = 3 }) => Array.from({ length: n }, (_, i) => (
  <View key={i} style={p.ghost} accessible accessibilityLabel="Loading"><View style={[p.bar, { width: '45%' }]} /><View style={[p.bar, { width: '75%', height: 10 }]} /></View>
));

const p = themed(() => StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lineText: { fontSize: 13, flexShrink: 1 },
  round: { width: 58, height: 58, borderRadius: 16, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  roundOn: { backgroundColor: c.deep, borderColor: c.deep },
  chip: { flexDirection: 'row', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.card, alignItems: 'center', borderWidth: 1, borderColor: c.line },
  chipOn: { backgroundColor: c.deep, borderColor: c.deep },
  chipText: { color: c.text, fontSize: 13, fontWeight: '700' },
  avatar: { backgroundColor: c.deep, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 28, paddingHorizontal: 24 },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: c.text, textAlign: 'center' },
  emptyText: { color: c.muted, textAlign: 'center', lineHeight: 20 },
  ghost: { backgroundColor: c.card, borderRadius: 18, padding: 18, gap: 12, ...shadow },
  bar: { height: 16, borderRadius: 8, backgroundColor: c.line },
}));
