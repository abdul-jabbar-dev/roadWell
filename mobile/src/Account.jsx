import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Location from 'expo-location';
import { Icon, Text } from './Text.jsx';
import { Button, Card, Choice, Pill } from './ui.jsx';
import { c, themed } from './theme.js';
import { t } from './i18n.js';
import LookPicker from './LookPicker.jsx';
import { chooseLang, useLang } from './useLang.js';

export const openBattery = () => Alert.alert(t('Keep the GPS on in the background'), t('Find “MIU Driver” in the next list and choose “Don’t optimise” or “Unrestricted”. Otherwise some phones stop the GPS when the screen is off.'), [
  { text: t('Cancel'), style: 'cancel' },
  { text: t('Open settings'), onPress: () => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS).catch(() => Linking.openSettings()) },
]);

const Row = ({ icon, title, text, ok, state, onPress, last }) => (
  <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.row, !last && s.under, pressed && { opacity: 0.6 }]}>
    <Icon name={icon} size={22} color={c.dark} />
    <View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{!!text && <Text style={s.muted}>{text}</Text>}</View>
    {!!state && <View><Pill tone={ok ? 'ok' : 'wait'}>{state}</Pill></View>}
    {onPress && <Icon name="chevron-right" color={c.passed} />}
  </Pressable>
);

export default function Account({ user, saver, connected, onLogout }) {
  const lang = useLang();
  const [gps, setGps] = useState({ allowed: true, on: true });
  useEffect(() => {
    const check = async () => {
      const [p, on] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.hasServicesEnabledAsync()]);
      setGps({ allowed: p.granted && p.android?.accuracy !== 'coarse', on });
    };
    check().catch(() => {});
    const sub = AppState.addEventListener('change', (x) => { if (x === 'active') check().catch(() => {}); });
    return () => sub.remove();
  }, []);
  const settings = () => Linking.openSettings();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page}>
      <View style={s.who}>
        <View style={s.face}><Text style={s.letter}>{(user?.name ?? '?').trim()[0]?.toUpperCase()}</Text></View>
        <View style={{ flex: 1 }}><Text style={s.name} numberOfLines={1}>{user?.name}</Text><Text style={s.muted}>{t('Driver · you stay logged in on this phone')}</Text></View>
      </View>
      <Text style={s.heading}>{t('Ready for a trip?')}</Text>
      <Card style={s.list}>
        <Row icon="crosshairs-gps" title={t('Exact location')} ok={gps.allowed && gps.on} state={!gps.allowed ? t('Not allowed') : gps.on ? t('Ready') : t('GPS is off')} onPress={gps.allowed && gps.on ? undefined : !gps.allowed ? settings : () => IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.LOCATION_SOURCE_SETTINGS).catch(settings)} />
        <Row icon="battery-alert" title={t('Runs with the screen off')} ok={!saver} state={saver ? t('Not ready') : t('Ready')} onPress={saver ? openBattery : undefined} />
        <Row icon="cellphone-cog" title={t('Permissions and autostart')} text={t('On Xiaomi, Oppo, Vivo, Realme and OnePlus phones also turn on “Autostart” or “Auto launch”.')} onPress={settings} last />
      </Card>
      <Text style={s.muted}>{t('During a trip the location goes on with the screen off, in other apps, and after you swipe this app away. A notification shows that it is on.')}</Text>
      <Card style={s.list}><Row icon="server" title={t('Connection')} ok={connected} state={connected ? t('Connected') : t('Offline')} last /></Card>
      <Text style={s.heading}>{lang === 'bn' ? 'ভাষা · Language' : 'Language · ভাষা'}</Text>
      <View style={s.langs}>
        <Choice style={{ flex: 1 }} on={lang === 'en'} title="English" onPress={() => chooseLang('en')} />
        <Choice style={{ flex: 1 }} on={lang === 'bn'} title="বাংলা" onPress={() => chooseLang('bn')} />
      </View>
      <LookPicker />
      <Button kind="ghost" icon="logout" title={t('Log out')} onPress={onLogout} />
    </ScrollView>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 16, gap: 14 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  face: { width: 60, height: 60, borderRadius: 30, backgroundColor: c.deep, alignItems: 'center', justifyContent: 'center' },
  letter: { color: '#fff', fontSize: 26, fontWeight: '800' },
  name: { fontSize: 21, fontWeight: '800', color: c.text },
  heading: { fontSize: 14, fontWeight: '800', color: c.muted },
  list: { paddingVertical: 2, gap: 0 },
  langs: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  under: { borderBottomWidth: 1, borderColor: c.line },
  title: { fontSize: 15, fontWeight: '700', color: c.text },
  muted: { color: c.muted, fontSize: 13, lineHeight: 19 },
}));
