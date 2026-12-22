// The colours of both apps, in a light and a dark version. No phone code in here, so the contrast can be tested.
// `deep` and `go` are fills that stay the same in both: white words are written on them.
// `dark` is the dark green of words and icons; in the dark version it is a light green.
const LIGHT = { card: '#fff', text: '#10302b', muted: '#566b66', dark: '#0d443e', accent: '#137c41', bad: '#c62828', badBg: '#fdecec', badText: '#8e1c1c', warnBg: '#fff3cd', warnText: '#7a5200', passed: '#9ca3af', okBg: '#d7f0df', okText: '#0f5c33', offBg: '#eceff1', offText: '#4b5563', grip: '#b9cfc0', shadow: '#0d443e' };
const DARK = { card: '#fff', text: '#e8f1ed', muted: '#a3b6ae', dark: '#a8e0c0', accent: '#4fc884', bad: '#ff7b7b', badBg: '#3b1c1c', badText: '#ffb3b3', warnBg: '#3a2f0c', warnText: '#f3d58a', passed: '#6b7a75', okBg: '#173a28', okText: '#9be3b8', offBg: '#2a3431', offText: '#b9c6c1', grip: '#46574f', shadow: '#000' };
const APP = {
  student: {
    light: { bg: '#fbf8ef', line: '#ebe3cd', brand: '#fabf28', onBrand: '#0d3b35', soft: '#fff5d9', tint: '#ffe6a0', off: '#f1e8cf' },
    dark: { bg: '#14120b', card: '#1f1c11', line: '#3a3420', brand: '#fabf28', onBrand: '#0d3b35', soft: '#2c2713', tint: '#4d4015', off: '#4a4226' },
  },
  driver: {
    light: { bg: '#f1f7f3', line: '#d3e5d9', brand: '#137c41', onBrand: '#fff', soft: '#e6f4ea', tint: '#cdebd6', off: '#a9c9b4' },
    dark: { bg: '#0d1512', card: '#16211d', line: '#27382f', brand: '#137c41', onBrand: '#fff', soft: '#1c2e25', tint: '#25503a', off: '#385344' },
  },
};
const FIXED = { deep: '#0d443e', go: '#137c41' };

/** app: 'student' | 'driver'; mode: 'light' | 'dark'. */
export const palette = (app, mode) => ({ ...(mode === 'dark' ? DARK : LIGHT), ...APP[app][mode], ...FIXED });

/** WCAG contrast of two #rrggbb colours: 1 (none) to 21. */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.length === 4 ? hex[(i + 1) / 2].repeat(2) : hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
