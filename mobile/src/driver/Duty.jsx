// The office duty: check in, check out. Only where the office has turned it on. A trip never waits for it: one that starts checks in by itself.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Foot, Hint, Icon, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { api } from '../common/api.js';
import { usePref } from '../common/prefs.js';
import { planDutyEnd } from './alerts.js';
import { reloadMe, useLive } from './live.js';
import { troubleOf } from './words.js';

export default function Duty() {
  const t = useWords(), me = useLive((s) => s.me), duty = me?.duty, remind = usePref('remind'), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (me) planDutyEnd(duty); }, [!me, duty?.since, duty?.to, remind, t]); // eslint-disable-line
  if (!duty) return null;
  const say = async (on) => {
    setBusy(true); setError('');
    try { await api('/driver/duty', { method: 'POST', body: { on } }); await reloadMe(); setAsking(false); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  const shift = duty.shift && duty.to ? `${duty.shift}, ${t.at(duty.from)} – ${t.at(duty.to)}` : null;
  return (
    <>
      {duty.since == null
        ? <Card strong><T size={20} w={800}>{t.dutyAsk}</T><Hint>{t.dutyAskMore}</Hint><Btn icon="login" label={t.dutyIn} busy={busy} onPress={() => say(true)} /></Card>
        : <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name="check-circle" size={26} c="okFg" /><View style={{ flex: 1 }}><T w={800}>{t.dutyOn} {t.at(duty.since)}</T>{shift && <Hint size={14}>{shift}</Hint>}</View><Btn small kind="plain" label={t.dutyOut} onPress={() => { setError(''); setAsking(true); }} /></Card>}
      {!asking && <Trouble text={error} />}
      {asking && <Sheet title={t.dutySure} lead={t.dutySureMore} busy={busy} onClose={() => setAsking(false)} foot={<Foot error={error} busy={busy} label={t.dutyOut} onBack={() => setAsking(false)} onPress={() => say(false)} />} />}
    </>
  );
}
