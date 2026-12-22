import { View } from 'react-native';
import { Text } from './Text.jsx';
import { Choice } from './ui.jsx';
import { c, chooseTheme, useTheme } from './theme.js';
import { t } from './i18n.js';

const LOOKS = [['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];

/** Light, dark, or the way the phone is set. Used in both apps. */
export default function LookPicker() {
  const { choice } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: 14, fontWeight: '800', color: c.muted }}>{t('Appearance')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {LOOKS.map(([key, label]) => <Choice key={key} style={{ flex: 1 }} on={choice === key} title={t(label)} onPress={() => chooseTheme(key)} />)}
      </View>
    </View>
  );
}
