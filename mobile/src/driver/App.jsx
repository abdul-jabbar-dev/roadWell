// The four pages, the bar below them, and what lies over everything: a word from the office.
import { Component, useEffect, useState } from 'react';
import { Appearance, BackHandler, Modal, Pressable, StatusBar, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Hint, Icon, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { usePref } from './prefs.js';
import { onSession, report, signedIn } from './api.js';
import { confirm, useCalls } from './alerts.js';
import { tellServer } from './live.js';
import Login from './Login.jsx';
import Trip from './Trip.jsx';
import MapPage from './Map.jsx';
import Plan from './Plan.jsx';
import Me from './Me.jsx';

const TABS = [['trip', 'steering', 'steering', 'tabTrip', Trip], ['map', 'map-outline', 'map', 'tabMap', MapPage], ['plan', 'calendar-clock-outline', 'calendar-clock', 'tabPlan', Plan], ['me', 'account-circle-outline', 'account-circle', 'tabMe', Me]];

/** A fault on one page: the others, and above all the positions, go on. */
class Guard extends Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e) { report(e?.message ?? 'Page fault', this.props.name, e?.stack); }
  render() { return this.state.bad ? <Broke onAgain={() => this.setState({ bad: false })} /> : this.props.children; }
}
function Broke({ onAgain }) { const t = useWords(), c = useColors(); return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24, gap: 12 }}><Icon name="hammer-wrench" size={40} c="muted" /><T size={22} w={800}>{t.broke}</T><Hint>{t.brokeMore}</Hint><Btn label={t.again} onPress={onAgain} /></View>; }

export default function App() {
  const [user, setUser] = useState(signedIn), c = useColors(), look = usePref('look');
  useEffect(() => { Appearance.setColorScheme(look === 'auto' ? 'unspecified' : look); }, [look]); // the phone's own bars, keyboard and questions too
  useEffect(() => { const off = onSession(setUser); setUser(signedIn()); return off; }, []);
  return <SafeAreaProvider><StatusBar barStyle={c.dark ? 'light-content' : 'dark-content'} /><Guard name="app">{user ? <Pages key={user.id} /> : <Login />}</Guard></SafeAreaProvider>;
}
function Pages() {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), [tab, setTab] = useState('trip'), [seen, setSeen] = useState({ trip: true });
  const go = (k) => { setSeen((s) => (s[k] ? s : { ...s, [k]: true })); setTab(k); };
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { if (tab === 'trip') return false; setTab('trip'); return true; }); return () => s.remove(); }, [tab]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* A page stays as it was left, except the map: only while it is looked at. */}
      <View style={{ flex: 1 }}>{TABS.map(([k, , , , P]) => (k === 'map' ? tab === k : seen[k]) && <View key={k} style={{ flex: 1, display: tab === k ? 'flex' : 'none' }}><Guard name={k}><P /></Guard></View>)}</View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.bar, borderTopWidth: 1, borderColor: c.line, paddingBottom: inset.bottom }}>{TABS.map(([k, icon, full, word]) => { const on = tab === k; return (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(k)} android_ripple={{ color: c.ripple, borderless: true }} style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 1 }}><Icon name={on ? full : icon} size={26} c={on ? 'accent' : 'muted'} /><T size={13} w={on ? 800 : 400} c={on ? 'accent' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.15}>{t[word]}</T></Pressable>); })}</View>
      <Office />
    </View>
  );
}
/** Over everything, with one button. The phone rings (alerts.js) until it is pressed. */
function Office() {
  const t = useWords(), c = useColors(), [m] = useCalls();
  if (!m) return null;
  return (
    <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: c.veil, justifyContent: 'center', padding: 18 }}><View accessibilityViewIsModal accessibilityLiveRegion="assertive" style={{ backgroundColor: c.card, borderRadius: 20, padding: 22, gap: 14, alignItems: 'center' }}>
        <Icon name={m.kind === 'poke' ? 'bell-ring' : m.kind === 'sos' ? 'check-circle' : 'message-text'} size={54} c={m.kind === 'sos' ? 'okFg' : 'accent'} />
        {m.kind === 'text' && <Hint>{t.fromOffice}</Hint>}
        <T size={24} w={800} center>{m.kind === 'sos' ? t.sosSeen : m.text ?? t.poke}</T>{m.kind === 'poke' && <Hint size={16} center>{t.pokeMore}</Hint>}
        <Btn label={t.gotIt} onPress={() => confirm(m, (id) => tellServer('driver:seen', id))} style={{ alignSelf: 'stretch' }} />
      </View></View>
    </Modal>
  );
}
