// The admin about themselves: who they are and where they work, then how the app is set, then out.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Head, Hint, Row, Rows, Sheet, T, useWords } from '../common/ui.jsx';
import { changesPassword, logout } from '../common/api.js';
import { Face, Looks, Password } from '../common/person.jsx';
import { useLive } from './live.js';
import { Screen } from './kit.jsx';
import { BranchPicker } from './Where.jsx';
import { usePlace } from './place.js';

const LEVEL = { company: 'lvCompany', branch: 'lvBranch', dispatcher: 'lvDispatcher', vendor: 'lvVendor' };
export default function Me() {
  const t = useWords(), me = useLive((s) => s.me), place = usePlace(), [open, setOpen] = useState(null);
  const mine = me?.level === 'company' ? [] : place.branches.map((b) => b.name);
  return (
    <Screen title={t.tabMe}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><Face me={me} /><View style={{ flex: 1 }}><T size={22} w={800}>{me?.name}</T><Hint>{[t[LEVEL[me?.level]], me?.org?.name].filter(Boolean).join(', ')}</Hint>{me?.email ? <Hint size={14}>{me.email}</Hint> : null}</View></View>
      {mine.length > 0 && <Hint>{t.pgBranches}: {mine.join(', ')}</Hint>}
      <BranchPicker place={place} />
      <Looks />
      <Rows>
        {changesPassword() && <Row first icon="lock-outline" title={t.newPassword} onPress={() => setOpen('password')} />}
        <Row first={!changesPassword()} icon="logout" title={t.logout} tone="badFg" chevron={false} onPress={() => setOpen('logout')} />
      </Rows>
      {open === 'password' && <Password onClose={() => setOpen(null)} />}
      {open === 'logout' && <Sheet title={t.logoutSure} onClose={() => setOpen(null)}><Btn kind="stop" icon="logout" label={t.logout} onPress={() => { setOpen(null); logout(); }} /></Sheet>}
    </Screen>
  );
}
