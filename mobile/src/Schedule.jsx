import { useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { Card, Pill } from './ui.jsx';
import { Empty, Ghosts, Line } from './parts.jsx';
import { DIRECTION, STATUS } from './ride.js';
import { fmtEta, fmtTime } from './format.js';
import { c, themed } from './theme.js';
import { t as tr } from './i18n.js';

/** Today's trips: my own first, then what the others drive, and the notices. */
export default function Schedule({ trips, notices, buses, now, loading, onRefresh }) {
  const [pulling, setPulling] = useState(false);
  const pull = async () => { setPulling(true); await onRefresh(); setPulling(false); };
  const sorted = [...trips].sort((a, b) => a.startAt - b.startAt), open = (t) => !t.endedAt;
  const groups = [
    [tr('My rides'), sorted.filter((t) => t.mine && open(t))],
    [tr('Other buses today'), sorted.filter((t) => !t.mine && open(t))],
    [tr('Finished'), sorted.filter((t) => !open(t)).reverse()],
  ];
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[c.accent]} />}>
      {notices.map((n) => (
        <View key={n.id} style={s.notice}>
          <Icon name="bullhorn" size={20} color={c.warnText} />
          <View style={{ flex: 1 }}><Text style={{ color: c.warnText, lineHeight: 21 }}>{n.text}</Text>{!!n.route_name && <Text style={[s.muted, { color: c.warnText }]}>{n.route_name}</Text>}</View>
        </View>
      ))}
      {loading && <Ghosts />}
      {!loading && !sorted.length && <Empty icon="calendar-month-outline" title={tr('No trips today')} text={tr('Pull down to look again.')} />}
      {groups.map(([title, list]) => list.length > 0 && (
        <View key={title} style={{ gap: 10 }}>
          <Text style={s.heading}>{title}</Text>
          {list.map((t) => <Trip key={t.id} trip={t} bus={t.active ? buses.find((b) => b.busId === t.busId) : null} now={now} />)}
        </View>
      ))}
    </ScrollView>
  );
}

function Trip({ trip: t, bus, now }) {
  const wait = (t.startAt - now) / 1000, said = STATUS[bus?.status];
  const state = t.endedAt ? null : t.active ? (bus?.paused ? [tr('Paused'), 'wait'] : bus?.online && !bus.waiting ? [tr('Live'), 'ok'] : [tr('Not started'), 'off']) : wait > 0 ? [tr('in {eta}', { eta: fmtEta(wait) }), 'wait'] : [tr('Not started'), 'off'];
  return (
    <Card style={[s.trip, t.endedAt && { opacity: 0.65 }]}>
      <View style={[s.stripe, { backgroundColor: t.color }]} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={s.row}><Text style={s.title} numberOfLines={1}>{t.routeName}</Text>{state && <Pill tone={state[1]}>{state[0]}</Pill>}</View>
        <View style={s.row}><Text style={s.times}>{fmtTime(t.startAt)}</Text><Icon name="chevron-right" size={18} color={c.muted} /><Text style={s.times}>{fmtTime(t.expectedEnd)}</Text></View>
        <Line icon={t.direction === 'outgoing' ? 'arrow-left' : 'school'}>{tr(DIRECTION[t.direction])}</Line>
        <Line icon="bus">{t.busName}{t.mine ? '' : ` · ${t.driverName}`}</Line>
        {said && <Line icon={said.glyph} color={said.fg} strong>{tr(said.label)}</Line>}
      </View>
      {!t.mine && !!t.driverPhone && (
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Call {name}', { name: t.driverName })} style={({ pressed }) => [s.call, pressed && { opacity: 0.6 }]} onPress={() => Linking.openURL(`tel:${t.driverPhone.replace(/[^\d+]/g, '')}`).catch(() => {})}>
          <Icon name="phone" size={22} color={c.accent} />
        </Pressable>
      )}
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 14, gap: 14 },
  heading: { fontSize: 14, fontWeight: '800', color: c.muted },
  notice: { flexDirection: 'row', gap: 10, backgroundColor: c.warnBg, borderRadius: 16, padding: 14 },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  stripe: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: c.text },
  times: { fontSize: 20, fontWeight: '800', color: c.dark },
  muted: { color: c.muted, fontSize: 13 },
  call: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' },
}));
