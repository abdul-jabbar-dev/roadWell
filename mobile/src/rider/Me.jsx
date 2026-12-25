// The rider about themselves: one page in two parts, what is personal (phone, ID) and how the app is set; then the password and logging out.
import { useEffect, useState } from 'react';
import { AppState, Switch, View } from 'react-native';
import { Foot, Head, Hint, Input, Page, Row, Rows, Sheet, T, Trouble, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { api, changesPassword, logout } from '../common/api.js';
import { reloadMe, useGet, useLive } from '../common/live.js';
import { Face, Looks, openSettings, Password, Phone, usePull } from '../common/person.jsx';
import { usePref } from '../common/prefs.js';
import { alertOff, alertOn, channels, mayTell } from './alerts.js';
import { find, useHere } from './here.js';
import Requests from './Requests.jsx';
import { useWaiting, wait } from './waiting.js';
import { plainDigits, troubleOf } from './words.js';

const ID = /^[A-Z0-9-]{4,20}$/;
export default function Me() {
  const t = useWords(), c = useColors(), me = useLive((s) => s.me), { data: p, error, reload } = useGet('/me/profile'), pull = usePull(), [open, setOpen] = useState(null);
  const alert = usePref('alert') ?? false, here = useHere((s) => s.state), [denied, setDenied] = useState(false), change = (has) => <T size={15} w={600} c="accent">{has ? t.change : t.add}</T>;
  useEffect(() => { const look = () => mayTell().then((ok) => setDenied(!ok)); look(); const s = AppState.addEventListener('change', (n) => n === 'active' && look()); return () => s.remove(); }, []);
  const done = () => { reload(); reloadMe().catch(() => {}); setOpen(null); }, phone = p?.phone ?? me?.phone, id = p?.memberId ?? me?.memberId;
  if (open === 'requests') return <Requests onBack={() => setOpen(null)} />;
  return (
    <Page title={t.tabMe} refresh={pull}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><Face me={me} /><View style={{ flex: 1 }}><T size={22} w={800}>{me?.name}</T>{p?.email ?? me?.email ? <Hint size={14} numberOfLines={1}>{p?.email ?? me?.email}</Hint> : null}<Hint>{[me?.org?.name, p?.branch].filter(Boolean).join(', ')}</Hint>{me?.priority ? <Hint>{t.star}</Hint> : null}</View></View>
      {error && !p && <Trouble text={troubleOf(error)} />}
      <Rows><Row first icon="ticket-confirmation-outline" title={t.rqTitle} onPress={() => setOpen('requests')} /></Rows>
      <Head>{t.personal}</Head>
      <Rows>
        <Row first icon="phone" title={t.phone} sub={phone ?? t.noPhone} right={change(phone)} chevron={false} onPress={() => setOpen('phone')} />
        <Row icon="ticket-confirmation-outline" title={t.id} sub={id ?? t.noPhone} right={change(id)} chevron={false} onPress={() => setOpen('id')} />
      </Rows>
      <Head>{t.appSettings}</Head>
      <Rows>
        <Row first icon={alert ? 'bell-ring' : 'bell-outline'} title={t.alert} sub={alert && denied ? t.alertDenied : t.alertMore} chevron={false} onPress={alert && denied ? openSettings : undefined} right={<Switch accessibilityLabel={t.alert} value={alert} onValueChange={(on) => { if (on) alertOn(null).then((ok) => setDenied(!ok)); else alertOff(); }} trackColor={{ true: c.brand, false: c.line }} thumbColor="#fff" />} />
        <Row icon="crosshairs-gps" title={`${t.location}: ${['on', 'finding'].includes(here) ? t.on : t.off}`} sub={t.locationMore} onPress={() => (['on', 'finding'].includes(here) ? openSettings() : find(true).then(() => here === 'denied' && openSettings()))} />
      </Rows>
      <Looks onLang={channels} />
      <Rows>{changesPassword() && <Row first icon="lock-outline" title={t.newPassword} onPress={() => setOpen('password')} />}<Row first={!changesPassword()} icon="logout" title={t.logout} tone="badFg" chevron={false} onPress={() => setOpen('logout')} /></Rows>
      {open === 'phone' && <Phone now={phone ?? ''} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'id' && <Id now={id ?? ''} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'password' && <Password onClose={() => setOpen(null)} />}
      {open === 'logout' && <Logout onClose={() => setOpen(null)} />}
    </Page>
  );
}
function Id({ now, onClose, onDone }) {
  const t = useWords(), [text, setText] = useState(now), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    const memberId = plainDigits(text).trim().toUpperCase();
    if (!ID.test(memberId)) { setError('badId'); return; }
    setBusy(true); setError('');
    try { await api('/me', { method: 'PATCH', body: { memberId } }); onDone(); } catch (e) { setError(e.status === 409 ? 'idTaken' : e.status === 400 ? 'badId' : troubleOf(e)); setBusy(false); }
  };
  return <Sheet title={t.id} lead={t.idWhy} busy={busy} onClose={onClose} foot={<Foot error={error} onBack={onClose} busy={busy} disabled={!text.trim()} label={t.save} onPress={save} />}><Input accessibilityLabel={t.id} autoCapitalize="characters" autoCorrect={false} autoFocus maxLength={20} value={text} onChangeText={(x) => { setError(''); setText(x); }} style={{ fontSize: 24 }} /></Sheet>;
}
function Logout({ onClose }) {
  const t = useWords(), [busy, setBusy] = useState(false), waits = useWaiting((s) => s.stopId != null || !!s.spot || !!s.ride);
  const go = async () => { setBusy(true); if (waits) await wait(null); await logout(); };
  return <Sheet title={t.logoutSure} busy={busy} onClose={onClose} foot={<Foot kind="stop" onBack={onClose} busy={busy} label={t.logout} onPress={go} />} />;
}
