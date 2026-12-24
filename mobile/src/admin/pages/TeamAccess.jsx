// Add a person to the team, or change what someone of the team may do and where. Like AccessForm of web/src/Team.jsx.
// A new person logs in with the email and the first password chosen here; the server makes the account.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Foot, Head, Hint, Icon, Row, Rows, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { refreshAll } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { Picker, Screen, TextField, Toggle, useAct } from '../kit.jsx';
import { LEVELS, accessOf, fill, personFault } from './company.sums.js';
import { keyed } from './OrgParts.jsx';
import '../words/company.js';

/** `person`: who is changed, or null for a new one. `onDone(text)`: what the team page says afterwards. */
export default function TeamAccess({ person = null, onDone }) {
  const t = useWords(), place = usePlace(), nav = useNav(), act = useAct(), branches = place.branches;
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '' }), [see, setSee] = useState(false);
  const [level, setLevel] = useState(person?.level && person.level !== 'vendor' ? person.level : branches.length ? 'branch' : 'company');
  const [ids, setIds] = useState(person?.branchIds ?? (branches.length === 1 ? [branches[0].id] : []));
  const [trackAll, setTrackAll] = useState(!!person?.trackAll);
  const scoped = level !== 'company', set = (k) => (v) => setF({ ...f, [k]: v });
  const save = () => act.run(async () => {
    if (!person) { const fault = personFault(f); if (fault) throw keyed(fault); }
    if (scoped && !ids.length) throw keyed('coPickBranch');
    const access = accessOf(level, ids, trackAll);
    if (person) await api(`/admin/users/${person.id}/access`, { method: 'PUT', body: access });
    else await api('/admin/users', { method: 'POST', body: { name: f.name.trim(), email: f.email.trim().toLowerCase(), password: f.password, ...(f.phone.trim() && { phone: f.phone.trim() }), role: 'admin', access } });
    await refreshAll().catch(() => {});
    onDone?.(person ? fill(t.coAccessChanged, { name: person.name }) : fill(t.coAdded, { name: f.name.trim(), email: f.email.trim().toLowerCase() }));
    nav.back();
  });
  return (
    <Screen title={person ? fill(t.coAccessOf, { name: person.name }) : t.coAddPerson}>
      {!person && <>
        <Head>{t.coWho}</Head>
        <TextField label={t.coFullName} value={f.name} maxLength={80} onChangeText={set('name')} />
        <TextField label={t.email} hint={t.coEmailHint} value={f.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={120} onChangeText={set('email')} />
        <View>
          <TextField label={t.coFirstPassword} hint={t.coFirstPasswordHint} value={f.password} secureTextEntry={!see} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword" maxLength={100} onChangeText={set('password')} />
          <Btn small kind="quiet" icon={see ? 'eye-off-outline' : 'eye-outline'} label={see ? t.hide : t.show} onPress={() => setSee(!see)} style={{ alignSelf: 'flex-end' }} />
        </View>
        <TextField label={`${t.phone} (${t.optional})`} value={f.phone} keyboardType="phone-pad" maxLength={20} onChangeText={set('phone')} />
      </>}
      {person?.level === 'vendor' && <Hint>{t.coVendorNow}</Hint>}
      <Head>{t.coWhatMay}</Head>
      <Rows>{LEVELS.map(([k, word, about], i) => {
        const off = k !== 'company' && !branches.length, on = level === k;
        return <Row key={k} first={!i} title={t[word]} sub={off ? t.coBranchFirst : (on ? about : about.slice(0, 1)).map((x) => t[x]).join('\n')}
          right={<Icon name={on ? 'check-circle' : 'circle-outline'} c={on ? 'accent' : 'muted'} />} chevron={false} onPress={off ? undefined : () => setLevel(k)} />;
      })}</Rows>
      {scoped && <>
        <Picker many label={t.coInBranches} value={ids} onChange={setIds} options={branches.map((b) => ({ value: b.id, label: b.name, sub: b.code || undefined }))} />
        {!ids.length && <Hint>{t.coPickBranch}</Hint>}
        <Toggle label={t.coTrackAll} sub={t.coTrackAllMore} value={trackAll} onChange={setTrackAll} />
      </>}
      <Foot error={act.error} onBack={nav.back} busy={act.busy} label={person ? t.coSaveAccess : t.coAddToTeam} onPress={save} />
    </Screen>
  );
}
