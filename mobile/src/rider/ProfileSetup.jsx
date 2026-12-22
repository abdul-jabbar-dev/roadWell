import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../Text.jsx';
import { Button } from '../ui.jsx';
import { c, themed } from '../theme.js';
import ProfileFields from './ProfileFields.jsx';

/** Shown until a rider has given the ID (priority: the phone number). Nothing else works without it, because the driver and the stop show who you are. */
export default function ProfileSetup({ me, onSaved, onLogout }) {
  const priority = !!me?.priority;
  return (
    // The keyboard pushes the page up, and the page scrolls, so the field being typed in is always above it.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <Text style={s.title}>About you</Text>
        <Text style={s.muted}>{priority ? 'Please give your phone number, so that the driver can reach you.' : 'Please give your rider ID, so that the driver and the others at the stop know who is waiting.'}</Text>
        <ProfileFields me={me} onSaved={onSaved} title="Continue" />
        <Button kind="ghost" icon="logout" title="Log out" onPress={onLogout} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 20, paddingBottom: 40, gap: 14 },
  title: { fontSize: 28, fontWeight: '800', color: c.dark, marginTop: 10 },
  muted: { color: c.muted, fontSize: 14, lineHeight: 20 },
}));
