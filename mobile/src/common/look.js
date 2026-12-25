// The colours, light and dark, from web/src/styles.css, and the styles made of them. Dark is quiet on purpose: a phone on the
// dashboard at night must not glare, not even with a warning.
import { Appearance, StyleSheet, useColorScheme } from 'react-native';
import { getPrefs, usePref } from './prefs.js';

const LIGHT = {
  dark: false, bg: '#f5f5f5', card: '#ffffff', bar: '#ffffff', line: '#dcdcdc', text: '#1a1a1a', muted: '#5c5c5c', soft: '#eceef8',
  brand: '#5666b0', onBrand: '#ffffff', accent: '#46549a', go: '#f5b31b', onGo: '#1a1a1a',
  ok: '#136b3e', onOk: '#ffffff', okFg: '#136b3e', bad: '#b02a20', onBad: '#ffffff', badBg: '#fdecec', badFg: '#8e1c1c',
  warn: '#ffe3a3', onWarn: '#4a3200', plan: '#e3e7fa', onPlan: '#34407a', note: '#fff8e1', noteLine: '#f1dfa6', sos: '#b02a20', veil: '#00000080', ripple: '#0000001a',
};
const DARK = {
  dark: true, bg: '#1c1c1c', card: '#262626', bar: '#171717', line: '#383838', text: '#dcdcdc', muted: '#9a9a9a', soft: '#2e2e2e',
  brand: '#5666b0', onBrand: '#f0f1f8', accent: '#a3aedd', go: '#d3ad68', onGo: '#1f1a10',
  ok: '#21422f', onOk: '#a6d3bb', okFg: '#a6d3bb', bad: '#6f3a36', onBad: '#f3dcd8', badBg: '#2d2221', badFg: '#d9a49d',
  warn: '#38301f', onWarn: '#dcc48f', plan: '#2a2e45', onPlan: '#b9c1e2', note: '#25231d', noteLine: '#3d3727', sos: '#e0574b', veil: '#000000a6', ripple: '#ffffff1a',
};
const isDark = (look, phone) => (look === 'auto' ? phone : look) === 'dark';
/** Outside of what is drawn. */
export const colorsNow = () => (isDark(getPrefs().look, Appearance.getColorScheme()) ? DARK : LIGHT);
export function useColors() {
  const phone = useColorScheme(), look = usePref('look');
  return isDark(look, phone) ? DARK : LIGHT;
}
/** Styles that need colours are made once for light and once for dark, not at every drawing. */
export function styled(make) {
  const made = new Map();
  return function useStyles() {
    const c = useColors();
    if (!made.has(c)) made.set(c, StyleSheet.create(make(c)));
    return made.get(c);
  };
}
