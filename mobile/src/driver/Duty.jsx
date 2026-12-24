// The office duty: check in, check out. Only where the office has turned it on. A trip never waits for it: one that starts checks in by itself.
// A check-in without the internet waits on the phone with its own time, and goes by itself when the internet is back.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Foot, Hint, Icon, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { api, ApiError } from '../common/api.js';
import { safe } from '../common/disk.js';
import { usePref } from '../common/prefs.js';
import { planDutyEnd } from './alerts.js';
import { createDutyQueue } from './dutyQueue.js';
import { reloadMe, useLive } from './live.js';
import { troubleOf } from './words.js';

const KEY = 'dutyWaiting', AGAIN_MS = 30_000;
const queue = createDutyQueue({ load: () => safe.get(KEY), save: (v) => safe.set(KEY, v), send: (at) => api('/driver/duty', { method: 'POST', body: { on: true, at } }) });

export default function Duty() {
  const t = useWords(), me = useLive((s) => s.me), online = useLive((s) => s.online), duty = me?.duty, remind = usePref('remind'), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [waiting, setWaiting] = useState(queue.get());
  useEffect(() => { if (me) planDutyEnd(duty); }, [!me, duty?.since, duty?.to, remind, t]); // eslint-disable-line
  // What waits goes when the internet is back, and is tried again now and then: a network can be there without reaching the server.
  const flush = async () => {
    try { if ((await queue.flush()) === 'sent' && waiting != null) await reloadMe(); } catch (e) { setError(troubleOf(e)); }
    setWaiting(queue.get());
  };
  useEffect(() => { if (waiting == null) return undefined; if (online) flush(); const id = setInterval(flush, AGAIN_MS); return () => clearInterval(id); }, [waiting, online]); // eslint-disable-line
  useEffect(() => { if (duty === undefined && me && waiting != null) { queue.drop(); setWaiting(null); } }, [duty === undefined, !!me]); // eslint-disable-line -- the office turned it off
  if (!duty) return null;
  const say = async (on) => {
    setBusy(true); setError('');
    try {
      if (on) { await queue.checkIn(); setWaiting(queue.get()); if (queue.get() == null) await reloadMe(); } else {
        if ((await queue.flush()) == null) throw new ApiError('No internet', 0);
        setWaiting(null);
        await api('/driver/duty', { method: 'POST', body: { on } }); await reloadMe(); setAsking(false);
      }
    } catch (e) { setError(troubleOf(e)); setWaiting(queue.get()); }
    setBusy(false);
  };
  const shift = duty.shift && duty.to ? `${duty.shift}, ${t.at(duty.from)} – ${t.at(duty.to)}` : null, since = duty.since ?? waiting;
  return (
    <>
      {since == null
        ? <Card strong><T size={20} w={800}>{t.dutyAsk}</T><Hint>{t.dutyAskMore}</Hint><Btn icon="login" label={t.dutyIn} busy={busy} onPress={() => say(true)} /></Card>
        : <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={duty.since == null ? 'wifi-off' : 'check-circle'} size={26} c={duty.since == null ? 'muted' : 'okFg'} /><View style={{ flex: 1 }}><T w={800}>{t.dutyOn} {t.at(since)}</T>{duty.since == null ? <Hint size={14}>{t.dutyWaiting}</Hint> : shift && <Hint size={14}>{shift}</Hint>}</View><Btn small kind="plain" label={t.dutyOut} onPress={() => { setError(''); setAsking(true); }} /></Card>}
      {!asking && <Trouble text={error} />}
      {asking && <Sheet title={t.dutySure} lead={t.dutySureMore} busy={busy} onClose={() => setAsking(false)} foot={<Foot error={error} busy={busy} label={t.dutyOut} onBack={() => setAsking(false)} onPress={() => say(false)} />} />}
    </>
  );
}
