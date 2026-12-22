import { StyleSheet, Text as Plain, TextInput as Input } from 'react-native';
import ICONS from './icons.json';
import { getLang } from './i18n.js';

/** Our own letters: on many phones the system font ignores bold, and then nothing on the screen stands out. */
export const FONTS = {
  'Inter-Regular': require('../assets/fonts/Inter-Regular.ttf'),
  'Inter-SemiBold': require('../assets/fonts/Inter-SemiBold.ttf'),
  'Inter-ExtraBold': require('../assets/fonts/Inter-ExtraBold.ttf'),
  icons: require('../assets/fonts/icons.ttf'), // from Material Design Icons (Apache 2.0)
};
const family = (style) => {
  const w = Number(StyleSheet.flatten(style)?.fontWeight ?? 400) || 400;
  // Inter has no Bangla letters. In Bangla the phone's own font draws everything, and it can be bold too.
  if (getLang() === 'bn') return { fontFamily: undefined, fontWeight: w >= 800 ? '800' : w >= 500 ? '600' : '400' };
  return { fontFamily: w >= 800 ? 'Inter-ExtraBold' : w >= 500 ? 'Inter-SemiBold' : 'Inter-Regular', fontWeight: 'normal' };
};
export const Text = ({ style, ...rest }) => <Plain {...rest} style={[style, family(style)]} />;
export const TextInput = ({ style, ...rest }) => <Input {...rest} style={[style, family(style)]} />;

export const Icon = ({ name, size = 22, color, style }) => (
  <Plain accessible={false} importantForAccessibility="no" allowFontScaling={false} style={[{ fontFamily: 'icons', fontSize: size, lineHeight: size * 1.15, color }, style]}>{String.fromCodePoint(ICONS[name])}</Plain>
);
