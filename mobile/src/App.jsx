import { Component, useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { savedUser, logout } from './api.js';
import { installErrorReporting, reportError } from './errorLog.js';

installErrorReporting();
import { FONTS, Text } from './Text.jsx';
import { Button } from './ui.jsx';
import Login from './Login.jsx';
import Rider from './rider/Rider.jsx';
import { c, useTheme } from './theme.js';
import { t } from './i18n.js';

// The rider app. The driver app is in src/driver.

/** One broken screen must not close the whole app. */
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
  const { dark } = useTheme();
  const [user, setUser] = useState(savedUser);
  const [loaded, failed] = useFonts(FONTS);
  if (!loaded && !failed) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <SafeAreaView style={{ flex: 1, backgroundColor: c.card }}>
        <Guard>
          {user ? <Rider user={user} onLogout={async () => { await logout(); setUser(null); }} /> : <View style={{ flex: 1, backgroundColor: c.bg }}><Login onDone={setUser} /></View>}
        </Guard>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
