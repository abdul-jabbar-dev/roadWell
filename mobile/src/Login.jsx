import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Image, View } from 'react-native';
import { Text, TextInput } from './Text.jsx';
import { login, register } from './api.js';
import { isRider } from './which.js';
import { serverUrl } from './server.js';
import { Button, Notice } from './ui.jsx';
import { c, themed } from './theme.js';
import { t } from './i18n.js';
import { chooseLang, useLang } from './useLang.js';

export default function Login({ onDone }) {
  const lang = useLang();
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false); // making a new account
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false); // show the letters of the password
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!serverUrl()) return setError(t('Server is not configured.'));
    if (joining && !name.trim()) return setError(t('Enter your name.'));
    if (!email.trim() || !password) return setError(t('Enter your email and password.'));
    if (joining && password.length < 8) return setError(t('The password needs at least 8 characters.'));
    setError(''); setBusy(true);
    try { onDone(await (joining ? register(name, email, password) : login(email, password))); } catch (e) { setError(e.message); setBusy(false); }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <Image source={LOGO} style={s.logo} resizeMode="contain" accessibilityLabel={`Manarat International University Transport, ${isRider ? 'student and faculty' : 'driver'}`} />
        {joining && <TextInput style={s.input} placeholder={t('Your name')} placeholderTextColor={c.muted} value={name} onChangeText={setName} autoComplete="name" />}
        <TextInput style={s.input} placeholder={t('Email')} placeholderTextColor={c.muted} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
        <View style={s.password}>
          <TextInput style={s.passwordInput} placeholder={joining ? t('Password (at least 8 characters)') : t('Password')} placeholderTextColor={c.muted} value={password} onChangeText={setPassword} secureTextEntry={!shown} autoComplete={joining ? 'new-password' : 'current-password'} onSubmitEditing={submit} />
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? t('Hide') : t('Show')} hitSlop={8} onPress={() => setShown(!shown)} style={s.toggle}><Text style={s.toggleText}>{shown ? t('Hide') : t('Show')}</Text></Pressable>
        </View>
        {!!error && <Notice>{t(error)}</Notice>}
        <Button title={joining ? t('Create account') : t('Log in')} onPress={submit} busy={busy} />
        {!isRider && <Button kind="ghost" title={lang === 'bn' ? 'English' : 'বাংলা'} onPress={() => chooseLang(lang === 'bn' ? 'en' : 'bn')} />}
        {isRider && <Button kind="ghost" title={joining ? 'I have an account · Log in' : 'New here? Create an account'} onPress={() => { setJoining(!joining); setError(''); }} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const LOGO = isRider ? require('../assets/logo-student.webp') : require('../assets/logo-driver.webp');

const s = themed(() => StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 12 },
  logo: { alignSelf: 'center', width: '72%', maxHeight: 300, aspectRatio: 560 / 683, marginBottom: 8 },
  password: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.card },
  passwordInput: { flex: 1, color: c.text, paddingLeft: 14, minHeight: 52, fontSize: 16 },
  toggle: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 },
  toggleText: { color: c.accent, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.card, color: c.text, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
}));
