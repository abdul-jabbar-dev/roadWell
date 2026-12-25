// How far an update is: a sheet while it comes in, and one line when it has worked. Never while the person is on a trip (update.js).
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Hint, Icon, Sheet, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { SHOWN, againSmall, doneSeen, hideUpdate, install, useUpdate } from './update.js';

const DONE_MS = 6000; // from when it is on the screen: a slow phone needs some seconds to begin
export default function Updating() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), { small, open, next, part, ready, error } = useUpdate();
  const worked = small?.state === 'done';
  useEffect(() => { if (!worked) return undefined; const x = setTimeout(doneSeen, DONE_MS); return () => clearTimeout(x); }, [worked]);
  if (worked) {
    return (
      <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, bottom: inset.bottom + 76, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: c.ok }}>
        <Icon name="check-circle" c="onOk" /><T w={600} c="onOk" style={{ flex: 1 }}>{t.upDone}: {t.digits(SHOWN)}</T>
      </View>
    );
  }
  const big = !small && open && next, bad = small ? small.state === 'bad' : big && error, done = small ? small.state === 'start' : big && ready, far = small?.part ?? part ?? (done ? 1 : 0);
  if (!small && !big) return null;
  return (
    <Sheet title={bad ? t.upBadTitle : t.upTitle} onClose={hideUpdate}
      foot={bad ? <Btn label={t.again} onPress={small ? againSmall : install} /> : big && ready ? <Btn label={t.install} onPress={install} /> : <Btn kind="plain" label={t.hide} disabled={done} onPress={hideUpdate} />}>
      {bad ? <T>{t.noRoom}</T> : (
        <View accessibilityLiveRegion="polite" style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}><T size={34} w={800}>{t.n(Math.round(far * 100))}%</T><T w={600} style={{ flex: 1 }}>{!done ? t.updating : big ? t.upReady : t.upStart}</T></View>
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(far * 100) }} style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.line }}><View style={{ height: 8, width: `${far * 100}%`, backgroundColor: c.brand }} /></View>
          <Hint>{big && ready ? t.installMore : t.upWait}</Hint>
        </View>
      )}
    </Sheet>
  );
}
