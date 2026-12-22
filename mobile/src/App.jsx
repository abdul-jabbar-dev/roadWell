import { Component, useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { savedUser, logout } from './api.js';
import { installErrorReporting, reportError } from './errorLog.js';
import { isRider } from './which.js';

installErrorReporting();
import { FONTS, Text } from './Text.jsx';
import { Button } from './ui.jsx';
import Login from './Login.jsx';
import { c, useTheme } from './theme.js';
import { t } from './i18n.js';
import { useLang } from './useLang.js';

const Home = isRider ? require('./rider/Rider.jsx').default : require('./Driver.jsx').default;

/** One broken screen must not close the whole app. A driver's location sharing goes on in the meantime. */
class Guard extends Component {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(err, info) { reportError(err?.message || String(err), info?.componentStack || err?.stack || '', 'ui'); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14 }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: c.text, textAlign: 'center' }}>{t('Something went wrong')}</Text>
        <Text style={{ color: c.muted, textAlign: 'center' }}>{t('Your account and settings are safe.')}</Text>
        <Button icon="refresh" title={t('Open again')} onPress={() => this.setState({ broken: false })} />
      </View>
    );
  }
}

export default function App() {
  useLang(); // the login page and the error page change with the language
  const { dark } = useTheme();
  const [user, setUser] = useState(savedUser);
  const [loaded, failed] = useFonts(FONTS);
  if (!loaded && !failed) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1, backgroundColor: c.card }}>
        <Guard>
          {user ? <Home user={user} onLogout={async () => { await logout(); setUser(null); }} /> : <View style={{ flex: 1, backgroundColor: c.bg }}><Login onDone={setUser} /></View>}
        </Guard>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
