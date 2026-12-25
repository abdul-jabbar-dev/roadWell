// The frame of both apps: the pages, the bar below them, and what a fault on one page shows.
import { Component, createContext, useContext, useEffect, useState } from 'react';
import { Appearance, BackHandler, Pressable, StatusBar, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Hint, Icon, T, useWords } from './ui.jsx';
import { useColors } from './look.js';
import { usePref } from './prefs.js';
import { onSession, report, signedIn } from './api.js';
import NewVersion from './NewVersion.jsx';
import Updating from './Updating.jsx';

/** A fault on one page: the others go on. */
class Guard extends Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e) { report(e?.message ?? 'Page fault', this.props.name, e?.stack); }
  render() { return this.state.bad ? <Broke onAgain={() => this.setState({ bad: false })} /> : this.props.children; }
}
function Broke({ onAgain }) { const t = useWords(), c = useColors(); return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 24, gap: 12 }}><Icon name="hammer-wrench" size={40} c="muted" /><T size={22} w={800}>{t.broke}</T><Hint>{t.brokeMore}</Hint><Btn label={t.again} onPress={onAgain} /></View>; }

/** `login`: the page for somebody who is not signed in. `Inside`: the rest. */
export function Frame({ login, Inside }) {
  const [user, setUser] = useState(signedIn), c = useColors(), look = usePref('look');
  useEffect(() => { Appearance.setColorScheme(look === 'auto' ? 'unspecified' : look); }, [look]); // the phone's own bars, keyboard and questions too
  useEffect(() => { const off = onSession(setUser); setUser(signedIn()); return off; }, []);
  return <SafeAreaProvider><StatusBar barStyle={c.dark ? 'light-content' : 'dark-content'} /><Guard name="app">{user ? <Inside key={user.id} /> : login}</Guard><Guard name="update"><Updating /></Guard></SafeAreaProvider>;
}

const Shown = createContext(true);
/** Is this page the one that is looked at? */
export const useShown = () => useContext(Shown);
/** What Back does first, before it leads to the first page: a page opened inside a page closes (admin/nav.jsx). Newest first. */
const firstBacks = [];
export function onBackFirst(fn) { firstBacks.push(fn); return () => { const i = firstBacks.indexOf(fn); if (i >= 0) firstBacks.splice(i, 1); }; }
/** `busy`: not the moment to put a new version on the phone. `tabs`: [key, icon, icon when it is open, word, page]. The first one is where Back leads to. */
export function Tabs({ tabs, tab, onTab, busy, children }) {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets(), [seen, setSeen] = useState({}), home = tabs[0][0];
  if (!seen[tab]) setSeen({ ...seen, [tab]: true });
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { for (const b of [...firstBacks].reverse()) if (b()) return true; if (tab === home) return false; onTab(home); return true; }); return () => s.remove(); }, [tab, home, onTab]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* A page stays as it was left, except the map: only while it is looked at. */}
      <View style={{ flex: 1 }}>{tabs.map(([k, , , , Page]) => (tab === k || (k !== 'map' && seen[k])) && <View key={k} style={{ flex: 1, display: tab === k ? 'flex' : 'none' }}><Shown.Provider value={tab === k}><Guard name={k}><Page /></Guard></Shown.Provider></View>)}</View>
      {!busy && <NewVersion />}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.bar, borderTopWidth: 1, borderColor: c.line, paddingBottom: inset.bottom }}>{tabs.map(([k, icon, full, word]) => { const on = tab === k; return (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onTab(k)} android_ripple={{ color: c.ripple, borderless: true }} style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 1 }}><Icon name={on ? full : icon} size={26} c={on ? 'accent' : 'muted'} /><T size={13} w={on ? 800 : 400} c={on ? 'accent' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.15}>{t[word]}</T></Pressable>); })}</View>
      {children}
    </View>
  );
}
