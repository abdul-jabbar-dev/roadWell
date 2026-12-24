// The four pages of the driver, and what lies over everything: a word from the office.
import { useState } from 'react';
import { Modal, View } from 'react-native';
import { Btn, Hint, Icon, T, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { Frame, Tabs } from '../common/Shell.jsx';
import Login from '../common/Login.jsx';
import { StartCheck } from '../common/Ready.jsx';
import { confirm, useCalls } from './alerts.js';
import { useDrive } from './drive.js';
import { tellServer } from './live.js';
import Trip from './Trip.jsx';
import MapPage from './Map.jsx';
import Plan from './Plan.jsx';
import Me from './Me.jsx';

const TABS = [['trip', 'steering', 'steering', 'tabTrip', Trip], ['map', 'map-outline', 'map', 'tabMap', MapPage], ['plan', 'calendar-clock-outline', 'calendar-clock', 'tabPlan', Plan], ['me', 'account-circle-outline', 'account-circle', 'tabMe', Me]];

// What a trip needs from the phone, asked once when the app starts.
const CHECKS = ['located', 'precise', 'gpsOn', 'saver', 'tell'];
const Pages = () => { const [tab, setTab] = useState('trip'); return <Tabs tabs={TABS} tab={tab} onTab={setTab} busy={useDrive((s) => s.sharing)}><Office /><StartCheck checks={CHECKS} /></Tabs>; };
export default () => <Frame login={<Login logo={require('../../assets/driver/icon.png')} />} Inside={Pages} />;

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
        <Btn label={t.gotIt} onPress={() => confirm(m, (id, done) => tellServer('driver:seen', id, done))} style={{ alignSelf: 'stretch' }} />
      </View></View>
    </Modal>
  );
}
