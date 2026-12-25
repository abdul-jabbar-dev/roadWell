// The small parts that every screen is made of. Large enough for a thumb in a moving vehicle.
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ICONS from './icons.json';
import { styled, useColors } from './look.js';
import { getPrefs, usePref } from './prefs.js';
import { amountIn, awayIn, clockIn, dateIn, dayIn, delayIn, digitsIn, distanceIn, numberIn, say, spanIn, takaIn, timeIn, wordsOf } from './words.js';

const talk = {};
/** The words of the chosen language, and its numbers and times. */
export function useWords() {
  const lang = usePref('lang');
  return (talk[lang] ??= {
    ...wordsOf(lang), lang, n: (x) => numberIn(lang, x), digits: (x) => digitsIn(lang, x), taka: (x) => takaIn(lang, x), far: (m) => distanceIn(lang, m), amount: (x, unit) => amountIn(lang, x, unit),
    at: (ms) => timeIn(lang, ms), clock: (ms) => clockIn(lang, ms), dayOf: (ms) => dayIn(lang, ms), date: (ms) => dateIn(lang, ms), span: (ms) => spanIn(lang, ms), away: (ms) => awayIn(lang, ms), delay: (s) => delayIn(lang, s), say: (x) => say(lang, x),
    /** The word behind a number: '1 stop', '2 stops'. */
    few: (x, words) => (lang === 'en' && x === 1 ? words.replace(/^(\w+?)s( are)?\b/, (_, a, are) => a + (are ? ' is' : '')) : words),
  });
}

/** Latin letters are Overpass, like on the web. Bangla and Hindi are drawn by the phone's own font. */
const face = (w) => (getPrefs().lang === 'en'
  ? { fontFamily: w >= 800 ? 'Overpass-ExtraBold' : w >= 600 ? 'Overpass-SemiBold' : 'Overpass-Regular' }
  : { fontWeight: w >= 800 ? '800' : w >= 600 ? '600' : '400' });
/** `c`: the name of a colour. `w`: 400, 600 or 800. */
export function T({ size = 16, w = 400, c = 'text', center, style, ...rest }) {
  const colors = useColors();
  usePref('lang');
  return <Text maxFontSizeMultiplier={1.3} {...rest} style={[{ fontSize: size, lineHeight: Math.round(size * 1.4), color: colors[c] ?? c, includeFontPadding: false }, center && { textAlign: 'center' }, face(w), style]} />;
}
export function Icon({ name, size = 22, c = 'text', style }) {
  const colors = useColors();
  if (!ICONS[name]) return null; // never a broken page because of a picture
  return <Text accessible={false} importantForAccessibility="no" allowFontScaling={false} style={[{ fontFamily: 'rwicons', fontSize: size, lineHeight: Math.round(size * 1.15), color: colors[c] ?? c }, style]}>{String.fromCodePoint(ICONS[name])}</Text>;
}

const BUTTONS = { go: ['ok', 'onOk'], stop: ['bad', 'onBad'], warn: ['warn', 'onWarn'], brand: ['brand', 'onBrand'], plain: ['card', 'text'], quiet: [null, 'accent'], bad: [null, 'badFg'] };
/** `kind`: go, stop, warn, brand, plain, quiet, bad. `small` for beside other things. */
export function Btn({ kind = 'go', icon, label, sub, small, busy, disabled, style, onPress, ...rest }) {
  const c = useColors(), [bg, fg] = BUTTONS[kind], off = disabled || busy;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress} android_ripple={{ color: c.ripple }} {...rest}
      style={[{ minHeight: small ? 46 : 58, borderRadius: small ? 10 : 14, paddingHorizontal: small ? 14 : 18, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden', backgroundColor: bg ? c[bg] : 'transparent' }, kind === 'plain' && { borderWidth: 1.5, borderColor: c.line }, off && { opacity: busy ? 0.75 : 0.45 }, style]}>
      {busy ? <ActivityIndicator color={c[fg]} /> : icon && <Icon name={icon} size={small ? 20 : 26} c={fg} />}
      {label != null && <View style={{ flexShrink: 1 }}><T size={small ? 16 : 20} w={small ? 600 : 800} c={fg} center>{label}</T>{sub ? <T size={14} c={fg} center numberOfLines={1}>{sub}</T> : null}</View>}
    </Pressable>
  );
}
/** A square of a row: a picture and one word. `on`: it is said now. */
export function Tile({ icon, label, on, tone = 'text', busy, onPress, ...rest }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on, busy: !!busy }} disabled={busy} onPress={onPress} android_ripple={{ color: c.ripple }} {...rest}
      style={{ flex: 1, minHeight: 74, borderRadius: 14, borderWidth: 1.5, borderColor: on ? c.text : c.line, backgroundColor: on ? c.text : c.card, alignItems: 'center', justifyContent: 'center', gap: 3, padding: 6, overflow: 'hidden' }}>
      <Icon name={icon} size={28} c={on ? 'bg' : tone} /><T size={14} w={600} c={on ? 'bg' : 'text'} center numberOfLines={2}>{label}</T>
    </Pressable>
  );
}
export const Tiles = ({ children }) => <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>;

export const Card = ({ strong, style, children, ...rest }) => { const c = useColors(); return <View {...rest} style={[{ backgroundColor: c.card, borderRadius: 14, borderWidth: strong ? 2 : 1, borderColor: strong ? c.text : c.line, padding: 14, gap: 10 }, style]}>{children}</View>; };
export const Head = ({ children, right }) => <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginTop: 4 }}><T size={18} w={800} accessibilityRole="header" style={{ flexShrink: 1 }}>{children}</T>{right}</View>;
export const Hint = (p) => <T size={15} c="muted" {...p} />;
export const Trouble = ({ text }) => { const c = useColors(), t = useWords(); return text ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.badBg, borderRadius: 10, padding: 12 }}><T size={16} w={600} c="badFg">{t.say(text)}</T></View> : null; };
export const Empty = ({ title, more, icon = 'calendar-clock-outline', good }) => <View style={{ alignItems: 'center', paddingVertical: 26, paddingHorizontal: 18, gap: 6 }}><Icon name={icon} size={38} c={good ? 'okFg' : 'muted'} /><T size={17} w={600} center>{title}</T>{more ? <Hint center>{more}</Hint> : null}</View>;
export const Pill = ({ tone = 'plan', children }) => { const c = useColors(), [bg, fg] = { plan: [c.plan, c.onPlan], ok: [c.ok, c.onOk], bad: [c.badBg, c.badFg], warn: [c.warn, c.onWarn], done: [c.soft, c.muted] }[tone]; return <View style={{ backgroundColor: bg, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}><T size={13} w={600} c={fg}>{children}</T></View>; };
/** One line that opens or changes something. */
export function Row({ icon, title, sub, right, tone = 'text', chevron = true, first, onPress }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: first ? 0 : 1, borderColor: c.line }}>
      {icon && <Icon name={icon} size={24} c={tone === 'text' ? 'muted' : tone} />}
      <View style={{ flex: 1 }}><T size={16} w={600} c={tone}>{title}</T>{sub ? <T size={14} c="muted">{sub}</T> : null}</View>
      {typeof right === 'string' ? <T size={15} c="muted" style={{ flexShrink: 1, textAlign: 'right', maxWidth: '55%' }}>{right}</T> : right}
      {onPress && chevron && <Icon name="chevron-right" size={22} c="muted" />}
    </Pressable>
  );
}
export const Rows = ({ children }) => { const c = useColors(); return <View style={{ backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>{children}</View>; };
/** One of a few. `options`: [key, label]. */
export function Choice({ options, value, onChange }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">{options.map(([k, label, count]) => { const on = k === value; return (
      <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(k)} android_ripple={{ color: c.ripple }} style={{ flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1.5, borderColor: on ? c.text : c.line, backgroundColor: on ? c.text : c.card, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 6, overflow: 'hidden' }}>
        <T size={16} w={600} c={on ? 'bg' : 'text'} center numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>{count ? <T size={14} w={800} c={on ? 'bg' : 'muted'}>{count}</T> : null}
      </Pressable>); })}</View>
  );
}

const useField = styled((c) => ({ box: { minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.card, color: c.text, paddingHorizontal: 14, paddingVertical: 10, fontSize: 18 } }));
export function Input({ style, ...rest }) {
  const s = useField(), c = useColors();
  return <TextInput maxFontSizeMultiplier={1.3} placeholderTextColor={c.muted} selectionColor={c.accent} cursorColor={c.accent} keyboardAppearance={c.dark ? 'dark' : 'light'} {...rest} style={[s.box, face(400), style]} />;
}
export const Field = ({ label, children }) => <View style={{ gap: 5 }}><T size={16} w={600}>{label}</T>{children}</View>;

/** A window from below. Its big button stays in sight; `foot` is that row. Back on the phone closes it, `busy` holds it open. */
export function Sheet({ title, lead, busy, onClose, foot, children }) {
  const c = useColors(), t = useWords(), inset = useSafeAreaInsets(), close = () => !busy && onClose();
  return (
    <Modal transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: c.veil }}>
        <Pressable accessibilityLabel={t.close} style={{ flex: 1, minHeight: inset.top + 24 }} onPress={close} />
        <View accessibilityViewIsModal style={{ flexShrink: 1, backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: foot ? 0 : inset.bottom }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, paddingTop: 10, paddingBottom: 6 }}>
            <View style={{ flex: 1 }}><T size={20} w={800} accessibilityRole="header">{title}</T>{lead ? <Hint numberOfLines={2}>{lead}</Hint> : null}</View>
            <Pressable accessibilityRole="button" accessibilityLabel={t.close} hitSlop={6} onPress={close} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={26} c="muted" /></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, paddingTop: 6, gap: 14 }}>{children}</ScrollView>
          {foot && <View style={{ borderTopWidth: 1, borderColor: c.line, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 + inset.bottom, gap: 10 }}>{foot}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
/** The end of a form: what went wrong, back, and the button that does it. */
export function Foot({ error, back, onBack, busy, disabled, label, kind = 'go', onPress }) {
  const t = useWords();
  return (
    <>
      <Trouble text={error} />
      <View style={{ flexDirection: 'row', gap: 10 }}>{onBack && <Btn kind="plain" label={back ?? t.back} disabled={busy} onPress={onBack} style={{ flex: 1 }} />}<Btn kind={kind} label={label} busy={busy} disabled={disabled} onPress={onPress} style={{ flex: 1.6 }} /></View>
    </>
  );
}

/** The list of a page. `top`: under the status bar there is something else already. */
export function Page({ title, onBack, right, refresh, scroll, children }) {
  const c = useColors(), t = useWords(), inset = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: inset.top + 8, paddingHorizontal: onBack ? 6 : 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {onBack && <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={onBack} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-left" size={26} /></Pressable>}
        <T size={24} w={800} accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>{title}</T>{right}
      </View>
      <ScrollView ref={scroll} refreshControl={refresh} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, paddingTop: 6, paddingBottom: 28, gap: 14 }}>{children}</ScrollView>
    </View>
  );
}
/** A clock for what is counted down on the screen. */
export function useEvery(ms, fn) { useEffect(() => { const clock = setInterval(fn, ms); return () => clearInterval(clock); }, [ms]); } // eslint-disable-line
export const useOnce = (make) => useMemo(make, []); // eslint-disable-line
