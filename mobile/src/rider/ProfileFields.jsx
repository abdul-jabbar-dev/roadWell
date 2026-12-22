import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../api.js';
import { Text, TextInput } from '../Text.jsx';
import { Button, Card, Notice } from '../ui.jsx';
import { c, themed } from '../theme.js';

const ID = /^[A-Z0-9-]{4,20}$/;
const PHONE = /^\+?[\d -]{6,20}$/;
const PICTURE = /^https:\/\/\S{3,300}$/;

/** Outside ProfileFields on purpose: a component made inside another is a new one on every keystroke, and the keyboard would close. */
const Field = ({ label, need, value, set, onEdit, ...input }) => (
  <View style={s.field}>
    <Text style={s.label}>{label}{need ? <Text style={s.need}> *</Text> : <Text style={s.optional}> (optional)</Text>}</Text>
    <TextInput value={value} onChangeText={(v) => { set(v); onEdit(); }} placeholderTextColor={c.muted} autoCorrect={false} style={s.input} {...input} />
  </View>
);

/**
 * Who you are, for the driver and the people at your stop. A student must give the ID; faculty must give a phone number;
 * the picture address (https) is optional. `me` comes from the server and is saved back to it.
 */
export default function ProfileFields({ me, onSaved, title = 'Save' }) {
  const faculty = !!me?.faculty;
  const [id, setId] = useState(me?.studentId ?? '');
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [picture, setPicture] = useState(me?.avatarUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save() {
    const cleanId = id.trim().toUpperCase(), cleanPhone = phone.trim(), cleanPicture = picture.trim();
    if (!faculty && !ID.test(cleanId)) return setError('Enter your student ID, for example 2630CSE50466.');
    if (faculty && !PHONE.test(cleanPhone)) return setError('Enter your phone number.');
    if (cleanId && !ID.test(cleanId)) return setError('The ID can have letters, numbers and dashes (4 to 20).');
    if (cleanPhone && !PHONE.test(cleanPhone)) return setError('Enter a valid phone number.');
    if (cleanPicture && !PICTURE.test(cleanPicture)) return setError('The picture address must start with https://');
    setError(''); setBusy(true); setSaved(false);
    try {
      await api('/me', { method: 'PATCH', body: { ...(cleanId && { studentId: cleanId }), ...(cleanPhone && { phone: cleanPhone }), avatarUrl: cleanPicture } });
      setSaved(true);
      await onSaved?.();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <Card style={{ gap: 12 }}>
      <Field onEdit={() => setSaved(false)} label={faculty ? 'Staff ID' : 'Student ID'} need={!faculty} value={id} set={(v) => setId(v.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20))} placeholder="2630CSE50466" autoCapitalize="characters" />
      <Field onEdit={() => setSaved(false)} label="Phone number" need={faculty} value={phone} set={(v) => setPhone(v.replace(/[^\d+ -]/g, '').slice(0, 20))} placeholder="01XXXXXXXXX" keyboardType="phone-pad" />
      <Field onEdit={() => setSaved(false)} label="Picture address" value={picture} set={setPicture} placeholder="https://…" autoCapitalize="none" keyboardType="url" />
      <Text style={s.hint}>Your name and ID are shown to the people at your stop and on your bus. The driver also sees your phone number and picture. Other students do not.</Text>
      {!!error && <Notice>{error}</Notice>}
      {saved && !error && <Notice tone="ok">Saved.</Notice>}
      <Button title={title} busy={busy} onPress={save} />
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  field: { gap: 4 },
  label: { color: c.text, fontWeight: '700', fontSize: 14 },
  need: { color: c.bad },
  optional: { color: c.muted, fontWeight: '400', fontSize: 12 },
  input: { borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.bg, color: c.text, paddingHorizontal: 14, minHeight: 48, fontSize: 16 },
  hint: { color: c.muted, fontSize: 12, lineHeight: 17 },
}));
