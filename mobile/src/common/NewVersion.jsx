// "A new version is here": one line above the bar, on every page.
import { useEffect } from 'react';
import { View } from 'react-native';
import { Btn, Hint, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { beginUpdate, install, later, useUpdate } from './update.js';

export default function NewVersion() {
  const t = useWords(), c = useColors(), { next, part, ready, error } = useUpdate(), loading = part != null;
  useEffect(beginUpdate, []);
  if (!next) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 10, paddingVertical: 8 }}>
        <View style={{ flex: 1 }}><T w={800}>{t.newVersion}</T><Hint size={14}>{error ? t.noRoom : ready ? t.installMore : `${t.digits(next.version)}, ${t.digits((next.size / 1e6).toFixed(0))} MB`}</Hint></View>
        {!loading && <Btn small kind="quiet" label={t.notNow} onPress={later} />}
        <Btn small kind="brand" disabled={loading} label={loading ? `${t.updating} ${t.n(Math.round(part * 100))}%` : ready ? t.install : t.update} onPress={install} />
      </View>
      {loading && <View style={{ height: 3, backgroundColor: c.line }}><View style={{ height: 3, width: `${part * 100}%`, backgroundColor: c.brand }} /></View>}
    </View>
  );
}
