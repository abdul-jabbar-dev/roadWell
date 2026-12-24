// An account that may not see any bus yet: no organization, waiting for the office, or the service has stopped.
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Btn, Card, Empty, Hint, Input, Page, T, Trouble, useWords } from '../common/ui.jsx';
import { api, logout, SERVER } from '../common/api.js';
import { reloadMe, useLive } from '../common/live.js';
import { usePull } from '../common/person.jsx';
import { plainDigits, troubleOf } from './words.js';

export default function Gate({ blocked }) {
  const t = useWords(), me = useLive((s) => s.me), pull = usePull(() => reloadMe().catch(() => {})), [other, setOther] = useState(false), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const join = async () => {
    setBusy(true); setError('');
    try { await api('/join', { method: 'POST', body: { code } }); await reloadMe(); setOther(false); } catch (e) { setError(e.status === 404 ? 'codeBad' : e.status === 429 ? 'tooOften' : troubleOf(e)); }
    setBusy(false);
  };
  const form = blocked.code === 'join_required' || other;
  return (
    <Page title="Routewell" refresh={pull}>
      <Hint size={16}>{me?.name}</Hint>
      {form ? (
        <Card>
          <T size={20} w={800}>{t.codeTitle}</T><Hint>{t.codeMore}</Hint>
          <Input accessibilityLabel={t.code} placeholder="ABCD2345" autoCapitalize="characters" autoCorrect={false} maxLength={20} value={code} onChangeText={(v) => { setError(''); setCode(plainDigits(v).toUpperCase().replace(/\s/g, '')); }} returnKeyType="go" onSubmitEditing={() => code.length > 3 && join()} style={{ fontSize: 26, textAlign: 'center' }} />
          <Trouble text={error} />
          <View style={{ flexDirection: 'row', gap: 10 }}>{other && <Btn kind="plain" label={t.back} disabled={busy} onPress={() => setOther(false)} style={{ flex: 1 }} />}<Btn label={t.codeSend} busy={busy} disabled={code.length < 4} onPress={join} style={{ flex: 1.6 }} /></View>
        </Card>
      ) : (
        <Card>
          <Empty icon="office-building" title={blocked.code === 'pending' ? t.pending : t.closed} more={[me?.org?.name, blocked.code === 'pending' ? t.pendingMore : t.closedMore].filter(Boolean).join('. ')} />
          {blocked.code === 'pending' && <Btn small kind="quiet" label={t.wrongOne} onPress={() => setOther(true)} />}
        </Card>
      )}
      {blocked.code === 'join_required' && <Btn small kind="quiet" label={t.ownOrg} onPress={() => Linking.openURL(SERVER).catch(() => {})} />}
      <Btn small kind="bad" icon="logout" label={t.logout} onPress={() => logout()} />
    </Page>
  );
}
