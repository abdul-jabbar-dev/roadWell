import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '../api.js';
import { Icon, Text } from '../Text.jsx';
import { Button, Card, Notice, Pill } from '../ui.jsx';
import { DIRECTION } from '../ride.js';
import { fmtEta, fmtTime } from '../format.js';
import { c, themed } from '../theme.js';
import { call } from './BusCard.jsx';
import { BLUE, Chip, Empty, Ghosts, Line } from '../parts.jsx';

const DAYS = [-1, 0, 1, 2, 3, 4, 5, 6];
const dayOf = (offset) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FOR = { regular: 'Regular riders only', priority: 'Priority riders only' };

/** The trips of one day, with the time at this person's own stop. */
export default function Trips({ today, notices, buses, prefs, mine, now, loading, onRefresh, onShow }) {
  const [day, setDay] = useState(0);
  const [other, setOther] = useState(null); // trips of another day
  const [error, setError] = useState('');
  const [mineOnly, setMineOnly] = useState(!!prefs.route);
  const [open, setOpen] = useState(null);
  const [pulling, setPulling] = useState(false);

  const load = useCallback(() => (day ? api(`/board?date=${iso(dayOf(day))}`).then((b) => b.trips) : Promise.resolve(null)), [day]);
  useEffect(() => {
    let gone = false;
    setOther(null); setError('');
    load().then((x) => { if (!gone) setOther(x); }).catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; };
  }, [load]);
  async function pull() {
    setPulling(true); setError('');
    try { day ? setOther(await load()) : await onRefresh(); } catch (e) { setError(e.message); }
    setPulling(false);
  }

  const busy = day ? !other && !error : loading;
  const list = (day ? other ?? [] : today).filter((t) => !(mineOnly && prefs.route) || t.routeId === prefs.route).sort((a, b) => a.startAt - b.startAt);
  const groups = [['Running now', list.filter((t) => t.active)], [day ? 'Trips' : 'Coming up', list.filter((t) => !t.active && !t.endedAt)], ['Finished', list.filter((t) => t.endedAt).reverse()]];
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[c.accent]} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days} style={{ marginHorizontal: -14 }}>
        {DAYS.map((d) => {
          const date = dayOf(d), on = d === day;
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.day, on && s.dayOn]} onPress={() => setDay(d)}>
              <Text style={[s.dayName, on && { color: '#fff' }]}>{d === 0 ? 'Today' : NAMES[date.getDay()]}</Text>
              <Text style={[s.dayNumber, on && { color: '#fff' }]}>{date.getDate()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {!!prefs.route && <View style={s.row}><Chip icon="star" title="My route" on={mineOnly} onPress={() => setMineOnly(true)} /><Chip icon="routes" title="All routes" on={!mineOnly} onPress={() => setMineOnly(false)} /></View>}
      {!day && notices.map((n) => <View key={n.id} style={s.news}><Icon name="bullhorn" size={20} color={c.warnText} /><Text style={s.newsText}>{n.text}{n.route_name ? `\n${n.route_name}` : ''}</Text></View>)}
      {!!error && <Notice>{error}</Notice>}
      {busy && <Ghosts />}
      {!busy && !error && !list.length && <Empty icon="calendar-month-outline" title={day ? 'No trips planned for this day' : 'No trips today'} text="Pull down to look again." />}
      {groups.map(([title, trips]) => trips.length > 0 && (
        <View key={title} style={{ gap: 10 }}>
          <Text style={s.heading}>{title}</Text>
          {trips.map((t) => <Trip key={t.id} trip={t} bus={t.active ? buses.find((b) => b.busId === t.busId) : null} mine={mine} now={now} open={open === t.id} onOpen={() => setOpen(open === t.id ? null : t.id)} onShow={onShow} />)}
        </View>
      ))}
    </ScrollView>
  );
}

function Trip({ trip: t, bus, mine, now, open, onOpen, onShow }) {
  const at = t.stops.find((x) => mine.has(x.id)), wait = (t.startAt - now) / 1000;
  const state = t.active ? (bus?.paused ? ['Paused', 'wait'] : bus?.online && !bus.waiting ? ['Live', 'ok'] : ['Not started', 'off']) : !t.endedAt && wait > 0 && wait < 12 * 3600 ? [`in ${fmtEta(wait)}`, 'wait'] : null;
  return (
    <Card style={[{ padding: 0, gap: 0, overflow: 'hidden' }, t.endedAt && { opacity: 0.65 }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onOpen} style={s.trip}>
        <View style={[s.stripe, { backgroundColor: t.color }]} />
        <View style={{ flex: 1, gap: 5 }}>
          <View style={s.row}><Text style={s.title} numberOfLines={1}>{t.routeName}</Text>{state && <Pill tone={state[1]}>{state[0]}</Pill>}</View>
          <View style={s.row}><Text style={s.times}>{fmtTime(t.startAt)}</Text><Icon name="chevron-right" size={18} color={c.muted} /><Text style={s.times}>{fmtTime(t.expectedEnd)}</Text></View>
          {at && <Line icon="star" color={BLUE} strong>{at.name} at {fmtTime(at.at)}</Line>}
          <Line icon={t.direction === 'outgoing' ? 'arrow-left' : 'school'}>{DIRECTION[t.direction]}</Line>
          <Line icon="bus">{t.busName} · {t.driverName}</Line>
          {FOR[t.audience] && <Pill tone="wait">{FOR[t.audience]}</Pill>}
          {t.custom && <Line icon="alert" color={c.warnText}>Route changed{t.note ? `: ${t.note}` : ' for this trip'}</Line>}
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} color={c.muted} />
      </Pressable>
      {open && (
        <View style={s.more}>
          {t.stops.map((x) => <View key={x.id} style={s.stop}><Text style={[s.stopTime, mine.has(x.id) && { color: BLUE }]}>{fmtTime(x.at)}</Text><Text style={[s.stopName, mine.has(x.id) && { color: BLUE, fontWeight: '800' }]}>{x.name}</Text></View>)}
          {(bus || !!t.driverPhone) && (
            <View style={s.row}>
              {bus && <View style={{ flex: 1 }}><Button kind="ghost" icon="map" title="On map" onPress={() => onShow(t)} /></View>}
              {!!t.driverPhone && <View style={{ flex: 1 }}><Button kind="ghost" icon="phone" title="Call driver" onPress={() => call(t.driverPhone)} /></View>}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  page: { padding: 14, gap: 14 },
  days: { gap: 8, paddingHorizontal: 14 },
  day: { width: 58, minHeight: 62, borderRadius: 18, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: c.deep },
  dayName: { color: c.muted, fontSize: 12, fontWeight: '600' },
  dayNumber: { color: c.text, fontSize: 20, fontWeight: '800' },
  heading: { fontSize: 14, fontWeight: '800', color: c.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  stripe: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: c.text },
  times: { fontSize: 20, fontWeight: '800', color: c.dark },
  news: { flexDirection: 'row', gap: 10, backgroundColor: c.warnBg, borderRadius: 14, padding: 12 },
  newsText: { flex: 1, color: c.warnText, lineHeight: 20 },
  more: { padding: 14, paddingTop: 10, gap: 6, borderTopWidth: 1, borderColor: c.line },
  stop: { flexDirection: 'row', gap: 14, minHeight: 32, alignItems: 'center' },
  stopTime: { width: 78, color: c.dark, fontWeight: '800', textAlign: 'right' },
  stopName: { flex: 1, color: c.text },
}));
