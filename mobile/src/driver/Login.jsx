import { useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Choice, Field, Hint, Input, T, Trouble, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { forgotPassword, login } from './api.js';
import { LANGS, troubleOf } from './words.js';
import { setPref, usePref } from './prefs.js';

const SLOW_MS = 5000; // then we say why it takes so long
export default function Login() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), lang = usePref('lang');
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [seen, setSeen] = useState(false), [busy, setBusy] = useState(false), [slow, setSlow] = useState(false), [error, setError] = useState(''), [said, setSaid] = useState('');
  const run = async (work) => { setBusy(true); setError(''); setSaid(''); const clock = setTimeout(() => setSlow(true), SLOW_MS); try { await work(); } catch (e) { setError(troubleOf(e)); } clearTimeout(clock); setSlow(false); setBusy(false); };
  const go = () => (email.trim() && password ? run(() => login(email.trim().toLowerCase(), password)) : setError('both'));
  const forgot = () => (email.trim() ? run(async () => { await forgotPassword(email.trim().toLowerCase()); setSaid(t.forgotSent); }) : setError('forgotFirst'));
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: inset.top + 20, paddingBottom: inset.bottom + 20, paddingHorizontal: 20, gap: 16 }}>
        <Choice options={LANGS} value={lang} onChange={(k) => setPref({ lang: k })} />
        <View style={{ gap: 6, marginTop: 24, marginBottom: 6 }}><Image source={require('../../assets/driver/icon.png')} style={{ width: 68, height: 68, borderRadius: 16, marginBottom: 8 }} /><T size={28} w={800} accessibilityRole="header">{t.hello}</T><Hint size={16}>{t.helloMore}</Hint></View>
        <Field label={t.email}><Input accessibilityLabel={t.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" value={email} onChangeText={setEmail} returnKeyType="next" /></Field>
        <Field label={t.password}><View><Input accessibilityLabel={t.password} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete="current-password" value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={go} style={{ paddingRight: 64 }} /><Btn small kind="quiet" icon={seen ? 'eye-off-outline' : 'eye-outline'} accessibilityLabel={seen ? t.hide : t.show} onPress={() => setSeen(!seen)} style={{ position: 'absolute', right: 2, top: 3 }} /></View></Field>
        <Trouble text={error} />
        {said ? <T w={600} c="okFg">{said}</T> : null}
        <Btn label={t.login} busy={busy} onPress={go} />
        {slow && <Hint center>{t.waking}</Hint>}
        <Btn small kind="quiet" label={t.forgot} disabled={busy} onPress={forgot} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
