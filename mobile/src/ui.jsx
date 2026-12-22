import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { c, shadow, themed } from './theme.js';

export function Button({ title, icon, onPress, kind = 'primary', busy, disabled }) {
  const off = busy || disabled, ink = kind === 'primary' ? c.onBrand : kind === 'stop' ? c.bad : '#fff';
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} onPress={onPress} disabled={off}
      style={({ pressed }) => [s.button, s[kind], disabled && !busy && kind === 'primary' && { backgroundColor: c.off }, pressed && { opacity: 0.7 }]}>
      {busy ? <ActivityIndicator color={kind === 'ghost' ? c.dark : kind === 'end' ? c.bad : ink} /> : (
        <View style={s.inside}>
          {icon && <Icon name={icon} size={20} color={kind === 'ghost' ? c.dark : ink} />}
          <Text numberOfLines={1} style={[s.label, { color: ink }, kind === 'ghost' && { color: c.text, fontSize: 15 }, kind === 'end' && { color: c.bad, fontSize: 14 }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const Card = ({ children, style }) => <View style={[s.card, style]}>{children}</View>;

/** One option out of several. */
export function Choice({ on, title, text, aside, color, disabled, onPress, style }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: !!on, disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={[s.choice, on && s.chosen, disabled && { opacity: 0.5 }, style]}>
      {!!color && <View style={[s.swatch, { backgroundColor: color }]} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.choiceTitle, on && { color: c.dark }]} numberOfLines={1}>{title}</Text>
        {!!text && <Text style={s.choiceText} numberOfLines={1}>{text}</Text>}
      </View>
      {!!aside && <Text style={[s.choiceText, { maxWidth: '45%' }]} numberOfLines={1}>{aside}</Text>}
      {on && <Text style={{ color: c.accent, fontSize: 18, fontWeight: '800' }}>✓</Text>}
    </Pressable>
  );
}

const tones = () => ({ ok: [c.okBg, c.okText], bad: [c.badBg, c.badText], wait: [c.warnBg, c.warnText], off: [c.offBg, c.offText] });
export function Pill({ tone = 'ok', children }) {
  const [bg, fg] = tones()[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{children}</Text></View>;
}

export function Notice({ tone = 'bad', children }) {
  const [bg, fg] = tones()[tone];
  return <View style={[s.notice, { backgroundColor: bg }]}><Text style={{ color: fg, lineHeight: 20 }}>{children}</Text></View>;
}

const s = themed(() => StyleSheet.create({
  button: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  inside: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primary: { backgroundColor: c.brand, minHeight: 58 },
  danger: { backgroundColor: c.bad, minHeight: 58 },
  ghost: { borderWidth: 1, borderColor: c.line, backgroundColor: c.card },
  pause: { backgroundColor: '#b45309', minHeight: 62 },
  stop: { minHeight: 62, borderWidth: 2, borderColor: c.bad + '55', backgroundColor: c.card },
  end: { alignSelf: 'center', minHeight: 44, borderWidth: 1, borderColor: c.bad + '55', backgroundColor: c.card, paddingHorizontal: 22 },
  label: { color: '#fff', fontSize: 18, fontWeight: '700' },
  card: { backgroundColor: c.card, borderRadius: 18, padding: 16, gap: 10, ...shadow },
  choice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.card },
  chosen: { borderColor: c.brand, backgroundColor: c.soft },
  swatch: { width: 8, alignSelf: 'stretch', borderRadius: 4 },
  choiceTitle: { color: c.text, fontSize: 15, fontWeight: '700' },
  choiceText: { color: c.muted, fontSize: 12 },
  pill: { alignSelf: 'flex-start', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 },
  notice: { borderRadius: 12, padding: 12 },
}));
