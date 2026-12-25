import { useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Choice, Field, Hint, Input, T, Trouble, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { forgotPassword, login, register, wake } from './api.js';
import { usePull } from './person.jsx';
import { LANGS, troubleOf } from './words.js';
import { setPref, usePref } from './prefs.js';
import RideByCode from './RideByCode.jsx';

const SLOW_MS = 5000; // then we say why it takes so long
const EMAIL = /^\S+@\S+\.\S+$/;
/** `mayJoin`: people make their own account here. */
export default function Login({ logo, mayJoin }) {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), lang = usePref('lang'), [fresh, setFresh] = useState(false);
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [seen, setSeen] = useState(false), [busy, setBusy] = useState(false), [slow, setSlow] = useState(false), [error, setError] = useState(''), [said, setSaid] = useState(''), [riding, setRiding] = useState(false);
  const run = async (work) => { setBusy(true); setError(''); setSaid(''); const clock = setTimeout(() => setSlow(true), SLOW_MS); try { await work(); } catch (e) { setError(troubleOf(e)); } clearTimeout(clock); setSlow(false); setBusy(false); };
  const pull = usePull(() => { setError(''); setSaid(''); return wake(); }); // the free server sleeps: this wakes it
  const mail = email.trim().toLowerCase();
  const join = () => {
    const wrong = name.trim().length < 2 ? 'noName' : !EMAIL.test(mail) ? 'badEmail' : password.length < 8 ? 'weakPassword' : '';
    return wrong ? setError(wrong) : run(async () => { if (!(await register(name.trim(), mail, password))) { setFresh(false); setSaid(t.confirmMail); } });
  };
  const go = () => (fresh ? join() : mail && password ? run(() => login(mail, password)) : setError('both'));
  const forgot = () => (mail ? run(async () => { await forgotPassword(mail); setSaid(t.forgotSent); }) : setError('forgotFirst'));
  if (riding) return <RideByCode onBack={() => setRiding(false)} />;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView refreshControl={pull} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: inset.top + 20, paddingBottom: inset.bottom + 20, paddingHorizontal: 20, gap: 16 }}>
        <Choice options={LANGS} value={lang} onChange={(k) => setPref({ lang: k })} />
        <View style={{ gap: 6, marginTop: 24, marginBottom: 6 }}><Image source={logo} style={{ width: 68, height: 68, borderRadius: 16, marginBottom: 8 }} /><T size={28} w={800} accessibilityRole="header">{fresh ? t.helloNew : t.hello}</T><Hint size={16}>{fresh ? t.helloNewMore : t.helloMore}</Hint></View>
        {fresh && <Field label={t.name}><Input accessibilityLabel={t.name} autoCapitalize="words" autoComplete="name" maxLength={80} value={name} onChangeText={setName} returnKeyType="next" /></Field>}
        <Field label={t.email}><Input accessibilityLabel={t.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" value={email} onChangeText={setEmail} returnKeyType="next" /></Field>
        <Field label={t.password}><View><Input accessibilityLabel={t.password} secureTextEntry={!seen} autoCapitalize="none" autoCorrect={false} autoComplete={fresh ? 'new-password' : 'current-password'} maxLength={72} value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={go} style={{ paddingRight: 64 }} /><Btn small kind="quiet" icon={seen ? 'eye-off-outline' : 'eye-outline'} accessibilityLabel={seen ? t.hide : t.show} onPress={() => setSeen(!seen)} style={{ position: 'absolute', right: 2, top: 3 }} /></View></Field>
        <Trouble text={error} />
        {said ? <T w={600} c="okFg">{said}</T> : null}
        <Btn label={fresh ? t.join : t.login} busy={busy} onPress={go} />
        {slow && <Hint center>{t.waking}</Hint>}
        {mayJoin && <Btn small kind="plain" label={fresh ? t.haveAccount : t.noAccount} disabled={busy} onPress={() => { setFresh(!fresh); setError(''); setSaid(''); }} />}
        {mayJoin && !fresh && <Btn small kind="plain" icon="key-variant" label={t.rcHave} disabled={busy} onPress={() => setRiding(true)} />}
        {!fresh && <Btn small kind="quiet" label={t.forgot} disabled={busy} onPress={forgot} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
