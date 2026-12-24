// What both apps have on the page about oneself: the picture, the phone number, the password, language and colours.
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, View } from 'react-native';
import { Btn, Choice, Empty, Foot, Head, Hint, Icon, Input, Sheet, T, Trouble, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { api, sendPicture, setPassword } from './api.js';
import { LANGS, plainDigits, troubleOf } from './words.js';
import { setPref, usePref } from './prefs.js';
import { refreshAll, reloadMe } from './live.js';
import { pick, ServerPicture } from './photo.jsx';
import { DEV, SHOWN } from './update.js';

/** Everything on the screen anew, and `more`. Says when it is done: not before it can be seen, and not longer than a slow network takes. */
export const useRefresh = (...more) => {
  const [on, setOn] = useState(false), rest = (ms) => new Promise((done) => setTimeout(done, ms));
  return [on, async () => { setOn(true); more.forEach((f) => { Promise.resolve(f()).catch(() => {}); }); await Promise.race([Promise.all([refreshAll().catch(() => {}), rest(700)]), rest(6000)]); setOn(false); }];
};
/** Pulling a page down asks again, on every page. */
export function usePull(...more) { const c = useColors(), [on, pull] = useRefresh(...more); return <RefreshControl refreshing={on} colors={[c.accent]} progressBackgroundColor={c.card} onRefresh={pull} />; }
export const openSettings = () => Linking.openSettings().catch(() => {});

export function Face({ me }) {
  const t = useWords(), c = useColors(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const choose = async (from) => {
    setError('');
    try { const uri = await pick(from, { longest: 256, square: true }); if (!uri) return; setBusy(true); await sendPicture(`/files/avatar/${me.id}`, uri); await reloadMe(); setOpen(false); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  const face = { width: 76, height: 76, borderRadius: 38 };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t.picture} disabled={!me} onPress={() => setOpen(true)} style={[face, { backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }]}>
        <ServerPicture path={me?.avatar ? `/files/${me.avatar}` : null} style={face} fallback={<T size={30} w={800} c="accent">{me?.name?.slice(0, 1)}</T>} />
        <View style={{ position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={16} c="onBrand" /></View>
      </Pressable>
      {open && <Sheet title={t.picture} busy={busy} onClose={() => setOpen(false)}>{busy ? <ActivityIndicator size="large" color={c.accent} /> : <><Btn kind="plain" icon="camera" label={t.camera} onPress={() => choose('camera')} /><Btn kind="plain" icon="image-outline" label={t.gallery} onPress={() => choose('gallery')} /></>}<Trouble text={error} /></Sheet>}
    </>
  );
}

export function Phone({ now, onClose, onDone }) {
  const t = useWords(), [text, setText] = useState(now), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await api('/me/profile', { method: 'PATCH', body: { phone: plainDigits(text).trim() } }); onDone(); } catch (e) { setError(e.status === 400 ? 'badPhone' : troubleOf(e)); setBusy(false); } };
  return <Sheet title={t.phone} lead={t.phoneWhy} busy={busy} onClose={onClose} foot={<Foot error={error} onBack={onClose} busy={busy} disabled={!text.trim()} label={t.save} onPress={save} />}><Input accessibilityLabel={t.phone} keyboardType="phone-pad" autoComplete="tel" autoFocus maxLength={20} value={text} onChangeText={(v) => { setError(''); setText(v); }} style={{ fontSize: 24 }} /></Sheet>;
}
export function Password({ onClose }) {
  const t = useWords(), [text, setText] = useState(''), [seen, setSeen] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await setPassword(text); setDone(true); } catch (e) { setError(troubleOf(e)); } setBusy(false); };
  if (done) return <Sheet title={t.newPassword} onClose={onClose}><Empty good icon="check-circle" title={t.passwordSaved} /><Btn label={t.gotIt} onPress={onClose} /></Sheet>;
  return <Sheet title={t.newPassword} lead={t.passwordRule} busy={busy} onClose={onClose} foot={<Foot error={error} onBack={onClose} busy={busy} disabled={text.length < 8} label={t.save} onPress={save} />}><Input accessibilityLabel={t.newPassword} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" autoFocus maxLength={72} value={text} onChangeText={setText} /><Btn small kind="quiet" icon={seen ? 'eye-off-outline' : 'eye-outline'} label={seen ? t.hide : t.show} onPress={() => setSeen(!seen)} /></Sheet>;
}

/** `onLang`: what the phone shows outside the app speaks the new language too. */
export function Looks({ onLang }) {
  const t = useWords(), lang = usePref('lang'), look = usePref('look');
  return (
    <>
      <Head>{t.language}</Head><Choice options={LANGS} value={lang} onChange={(k) => { setPref({ lang: k }); onLang?.(); }} />
      <Head>{t.look}</Head><Choice options={[['light', t.light], ['dark', t.dark], ['auto', t.likePhone]]} value={look} onChange={(k) => setPref({ look: k })} />
      <Hint size={14} center>{t.version} {t.digits(SHOWN)}{DEV && ' (Development)'}</Hint>
    </>
  );
}
