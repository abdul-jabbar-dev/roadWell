import { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../Text.jsx';
import { Card, Notice } from '../ui.jsx';
import { STATUS } from '../ride.js';
import { fmtEta, fmtMetres, fmtTime } from '../format.js';
import { c, themed } from '../theme.js';
import { BLUE, Empty, Line, Round } from '../parts.jsx';
import { setPrefs, usePrefs } from './prefs.js';
import { allowAlerts } from './reminder.js';

const WALKS = [0, 2, 5, 10, 15, 20, 30];
export const REPORTS = { jam: 'Traffic jam', late: 'Running late', accident: 'Accident' };

/** The bus, the stops between, and you. */
function Track({ bus, ids, color }) {
  const to = bus.etas.findIndex((e) => ids.has(e.stopId));
  const between = Math.max(0, to), dots = Math.min(between, 5);
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={between ? `${between} stops before yours` : 'Your stop is next'}>
      <View style={s.track}>
        <View style={[s.trackLine, { backgroundColor: color }]} />
        <View style={[s.bead, { backgroundColor: color }]}><Icon name="bus" size={17} color="#fff" /></View>
        {Array.from({ length: dots }, (_, i) => <View key={i} style={[s.between, { borderColor: color }]} />)}
        <View style={[s.bead, { backgroundColor: BLUE }]}><Icon name="map-marker" size={17} color="#fff" /></View>
      </View>
      <View style={s.row}>
        <Text style={[s.muted, { flex: 1 }]}>{between === 0 ? 'Your stop is next' : `${between} stop${between > 1 ? 's' : ''} before yours`}</Text>
        {bus.eta.meters != null && <Text style={s.muted}>{fmtMetres(bus.eta.meters)} away</Text>}
      </View>
    </View>
  );
}

const SAY = { ok: ['clock-outline', '#e8f5ec', '#1b5e2f'], wait: ['walk', '#fff3cd', '#7a5200'], bad: ['run', '#fdecec', '#8e1c1c'] };

/** What to do now at this person's stop. The name and the time are in the panel's top row. */
export default function StopCard({ stop, ids, own, bus, color, after, say, planned, walkMin, waiting, canWait, now, onForget }) {
  const { walk, alerts } = usePrefs();
  const [error, setError] = useState('');
  async function toggleAlerts() {
    setError('');
    if (!alerts && !(await allowAlerts().catch(() => false))) return setError('Notifications are off for MIU Rider. Turn them on in the phone settings.');
    setPrefs({ alerts: !alerts });
  }
  const share = () => Share.share({ message: `${bus.name} reaches ${stop.name} at about ${fmtTime(now + bus.eta.seconds * 1000)} (${fmtEta(bus.eta.seconds)}).` }).catch(() => {});
  const step = (by) => { const i = WALKS.indexOf(walk); setPrefs({ walk: WALKS[Math.max(0, Math.min(WALKS.length - 1, (i < 0 ? 2 : i) + by))] }); };

  const count = [...ids].reduce((n, id) => n + (waiting[id] ?? 0), 0);
  const [icon, bg, fg] = SAY[say?.tone] ?? SAY.ok;
  const status = STATUS[bus?.status];
  return (
    <Card>
      {bus ? (
        <>
          {say && <View style={[s.say, { backgroundColor: bg }]} accessibilityLiveRegion="polite"><Icon name={icon} size={24} color={fg} /><Text style={[s.sayText, { color: fg }]}>{say.text}</Text></View>}
          <Track bus={bus} ids={ids} color={color} />
          {bus.report && <Notice tone="wait">{REPORTS[bus.report.kind]}: it may take longer</Notice>}
        </>
      ) : <Empty icon="bus-clock" title={planned ? `Next bus at ${fmtTime(planned.at)}` : 'No more buses here today'} text={planned ? `${planned.route}. It shows on the map when it starts.` : 'Look in Schedule for the coming days.'} />}

      <View style={s.row}>
        <View style={{ flex: 1 }} />
        <Round icon={alerts ? 'bell-ring' : 'bell-off-outline'} label={alerts ? 'Alert is on' : 'Alert is off'} color={alerts ? '#b45309' : c.muted} onPress={toggleAlerts} />
        {bus && <Round icon="share-variant" label="Share the arrival time" onPress={share} />}
      </View>
      {!!error && <Notice>{error}</Notice>}

      <View style={s.facts}>
        {walkMin != null ? <Line icon="walk">{walkMin ? `${walkMin} min walk from you` : 'You are at the stop'}</Line> : (
          <View style={s.row}>
            <Line icon="walk" style={{ flex: 1 }}>{walk ? `I need ${walk} min to get there` : 'I am at the stop'}</Line>
            <Pressable accessibilityRole="button" accessibilityLabel="Less time" hitSlop={6} style={s.step} onPress={() => step(-1)}><Icon name="minus" size={18} color={c.dark} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="More time" hitSlop={6} style={s.step} onPress={() => step(1)}><Icon name="plus" size={18} color={c.dark} /></Pressable>
          </View>
        )}
        {status && <Line icon="seat-passenger" color={status.fg} strong>{status.label}: {status.hint.toLowerCase()}</Line>}
        {own && <Pressable accessibilityRole="button" hitSlop={6} onPress={onForget}><Line icon="crosshairs-gps" color={BLUE} strong>Use the nearest stop instead</Line></Pressable>}
      </View>
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  muted: { color: c.muted, fontSize: 13 },
  say: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  sayText: { flex: 1, fontSize: 17, fontWeight: '800' },
  track: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  trackLine: { position: 'absolute', left: 14, right: 14, height: 5, borderRadius: 3, opacity: 0.35 },
  bead: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  between: { width: 13, height: 13, borderRadius: 7, borderWidth: 3, backgroundColor: c.card },
  facts: { gap: 9 },
  step: { width: 38, height: 38, borderRadius: 12, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
}));
