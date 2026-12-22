import { useEffect, useState } from 'react';
import { AppState, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import * as Location from 'expo-location';
import { Icon, Text } from '../Text.jsx';
import { Button, Card, Pill } from '../ui.jsx';
import { Avatar } from '../parts.jsx';
import ProfileFields from './ProfileFields.jsx';
import { Chip } from '../parts.jsx';
import LookPicker from '../LookPicker.jsx';
import { c, themed } from '../theme.js';
import { setPrefs } from './prefs.js';
import { allowAlerts } from './reminder.js';

const Row = ({ icon, title, text, children, onPress, last }) => (
  <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.row, !last && s.under, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={22} color={c.dark} />
    <View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{!!text && <Text style={s.muted}>{text}</Text>}</View>
    {children ?? (onPress && <Icon name="chevron-right" color={c.passed} />)}
  </Pressable>
);

const KINDS = [
  ['nLeave', 'walk', 'Time to leave', 'When to walk to your stop'],
  ['nStarted', 'play', 'Bus has started', 'A bus on your route leaves'],
  ['nProblems', 'alert', 'Bus problems', 'Broken or full'],
  ['nNotices', 'bullhorn', 'Notices', 'News from the university'],
  ['nBoarding', 'bus-side', 'When I get on a bus', 'Counted on the bus'],
];
const Sw = ({ on, set, label }) => <Switch accessibilityLabel={label} value={on !== false} onValueChange={set} trackColor={{ true: c.okBg, false: c.line }} thumbColor={on !== false ? c.accent : c.passed} />;

export default function Profile({ user, prefs, routes, stop, connected, onChooseStop, onLogout, onSaved }) {
  const [allowed, setAllowed] = useState({ place: true, alerts: true });
  const [more, setMore] = useState(false);
  useEffect(() => {
    const check = async () => {
      const [place, alerts] = await Promise.all([Location.getForegroundPermissionsAsync().then((p) => p.granted), allowAlerts()]);
      setAllowed({ place, alerts });
    };
    check().catch(() => {});
    const sub = AppState.addEventListener('change', (x) => { if (x === 'active') check().catch(() => {}); });
    return () => sub.remove();
  }, []);
  const route = routes.find((r) => r.id === prefs.route);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <View style={s.head}>
        <Avatar url={user?.avatarUrl} name={user?.name} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.name} numberOfLines={1}>{user?.name}</Text>
          {!!user?.email && <Text style={s.muted} numberOfLines={1}>{user.email}</Text>}
        </View>
        <View style={s.dot}><View style={[s.live, { backgroundColor: connected ? c.accent : c.bad }]} /></View>
      </View>

      <Card style={s.list}>
        {/* The type is set by an admin: shown here, not editable. */}
        <Row icon={user?.faculty ? 'account-tie' : 'school'} title="Type" text="Set by the admin" last><View><Pill tone="ok">{user?.faculty ? 'Faculty / staff' : 'Student'}</Pill></View></Row>
      </Card>

      {user && 'studentId' in user && <ProfileFields me={user} onSaved={onSaved} />}

      <Card style={s.list}>
        <Row icon="map-marker-radius" title="My stop" text={stop?.name ?? 'Nearest to me'} onPress={onChooseStop} />
        <Row icon="routes" title="My route" text={route?.name ?? 'All routes'} last>{route ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setPrefs({ route: null })}><Text style={s.link}>Show all</Text></Pressable> : null}</Row>
      </Card>

      <LookPicker />

      <Card style={s.list}>
        <Row icon="bell-ring" title="Notifications" text={allowed.alerts ? undefined : 'Not allowed on this phone'}>
          <Switch accessibilityLabel="Notifications" value={prefs.alerts} onValueChange={(alerts) => setPrefs({ alerts })} trackColor={{ true: c.okBg, false: c.line }} thumbColor={prefs.alerts ? c.accent : c.passed} />
        </Row>
        <Row icon="bus-side" title="Detect when I get on a bus" last={!prefs.alerts}>
          <Switch accessibilityLabel="Detect when I get on a bus" value={prefs.autoBoard !== false} onValueChange={(autoBoard) => setPrefs({ autoBoard })} trackColor={{ true: c.okBg, false: c.line }} thumbColor={prefs.autoBoard !== false ? c.accent : c.passed} />
        </Row>
        {prefs.alerts && <Row icon={more ? 'chevron-up' : 'chevron-down'} title="More notification settings" onPress={() => setMore(!more)} last={!more}>{null}</Row>}
      </Card>

      {prefs.alerts && more && (
        <Card style={s.list}>
          {KINDS.map(([key, icon, title, text]) => <Row key={key} icon={icon} title={title} text={text}><Sw on={prefs[key]} label={title} set={(v) => setPrefs({ [key]: v })} /></Row>)}
          <Row icon="clock-outline" title="Tell me early" text="Added to your walking time, for the leave-now alert">
            <View style={s.chips}>{[0, 2, 5, 10].map((m) => <Chip key={m} title={m ? `+${m}` : 'Off'} on={(prefs.lead ?? 0) === m} onPress={() => setPrefs({ lead: m })} />)}</View>
          </Row>
          <Row icon="bell-ring" title="Sound"><Sw on={prefs.sound} label="Sound" set={(sound) => setPrefs({ sound })} /></Row>
          <Row icon="alert" title="Vibration"><Sw on={prefs.vibrate} label="Vibration" set={(vibrate) => setPrefs({ vibrate })} /></Row>
          <Row icon="bell-off-outline" title="Quiet hours" text="No alerts from 10 pm to 6 am" last><Sw on={prefs.quiet} label="Quiet hours" set={(quiet) => setPrefs({ quiet })} /></Row>
        </Card>
      )}

      {!(allowed.place && allowed.alerts) && <Button kind="ghost" icon="cog-outline" title="Open phone settings" onPress={() => Linking.openSettings()} />}
      <Button kind="ghost" icon="logout" title="Log out" onPress={onLogout} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 16, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  face: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.deep, alignItems: 'center', justifyContent: 'center' },
  letter: { color: '#fff', fontSize: 26, fontWeight: '800' },
  name: { fontSize: 21, fontWeight: '800', color: c.text },
  chips: { flexDirection: 'row', gap: 6 },
  dot: { padding: 6 },
  live: { width: 10, height: 10, borderRadius: 5 },
  list: { paddingVertical: 2, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  under: { borderBottomWidth: 1, borderColor: c.line },
  title: { fontSize: 15, fontWeight: '700', color: c.text },
  link: { color: c.accent, fontWeight: '700' },
  input: { minWidth: 130, paddingVertical: 6, paddingHorizontal: 8, borderBottomWidth: 1, borderColor: c.line, color: c.text, fontWeight: '700', textAlign: 'right' },
  muted: { color: c.muted, fontSize: 13, lineHeight: 19 },
}));
