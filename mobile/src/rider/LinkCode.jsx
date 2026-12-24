// The link of a route that the office does not show to everybody. The link or its code is typed or pasted here.
import { useState } from 'react';
import { Btn, Foot, Hint, Input, Sheet, useWords } from '../common/ui.jsx';
import { api } from '../common/api.js';
import { refreshAll } from '../common/live.js';
import { chooseRoute } from './live.js';
import { codeIn } from './pick.js';
import { plainDigits, troubleOf } from './words.js';

export default function LinkCode({ onDone }) {
  const t = useWords(), [open, setOpen] = useState(false), [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), code = codeIn(plainDigits(text));
  const send = async () => {
    setBusy(true); setError('');
    try {
      const { route } = await api('/join', { method: 'POST', body: { code } });
      await refreshAll().catch(() => {}); // it is open already, only the lists are not new yet
      if (route) chooseRoute(route.id);
      setOpen(false); onDone?.();
    } catch (e) { setError({ 403: 'linkShut', 404: 'linkBad', 409: 'linkBad', 429: 'tooOften' }[e.status] ?? troubleOf(e)); }
    setBusy(false);
  };
  return (
    <>
      <Btn small kind="quiet" icon="key-variant" label={t.haveLink} onPress={() => { setText(''); setError(''); setOpen(true); }} />
      {open && <Sheet title={t.haveLink} lead={t.haveLinkMore} busy={busy} onClose={() => setOpen(false)} foot={<Foot error={error} onBack={() => setOpen(false)} busy={busy} disabled={!code} label={t.openRoute} onPress={send} />}>
        <Input accessibilityLabel={t.haveLink} autoCapitalize="none" autoCorrect={false} value={text} onChangeText={(v) => { setError(''); setText(v); }} returnKeyType="go" onSubmitEditing={() => code && send()} />
        {!!text.trim() && !code && <Hint>{t.linkShort}</Hint>}
      </Sheet>}
    </>
  );
}
