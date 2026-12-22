import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from './Text.jsx';
import { Card, Pill } from './ui.jsx';
import { api } from './api.js';
import { c, themed } from './theme.js';
import { Avatar } from './parts.jsx';
import { t } from './i18n.js';

const Person = ({ p }) => (
  <View style={s.person}>
    <Avatar url={p.avatarUrl} name={p.name} size={36} />
    <View style={{ flex: 1 }}>
      <View style={s.line}><Text style={s.name} numberOfLines={1}>{p.name}</Text>{p.priority && <Pill tone="wait">{t('Priority')}</Pill>}</View>
      <Text style={s.muted} numberOfLines={1}>{[p.memberId, p.phone, p.email].filter(Boolean).join(' · ')}</Text>
    </View>
  </View>
);

/** For the driver: how many are waiting and on this bus. Tap it to see who (name, ID, e-mail). */
export default function Riders({ riders, busId }) {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState([]);
  const [error, setError] = useState('');
  const waiting = riders.waiting.count;
  const mine = riders.onboard[busId]?.count ?? 0;

  // The e-mail is not in the live message: ask for the full list while it is open, and again when the numbers change.
  useEffect(() => {
    if (!open) return;
    api('/riders').then((r) => { setPeople(r.people ?? []); setError(''); }).catch((e) => setError(e.message));
  }, [open, waiting, mine]);

  const here = people.filter((p) => p.state === 'waiting');
  const aboard = people.filter((p) => p.state === 'onboard' && String(p.busId) === String(busId));
  return (
    <Card style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Show who is waiting and on board')} onPress={() => setOpen(!open)} style={s.head}>
        <Icon name="account-group" size={24} color={c.dark} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{riders.waiting.priority ? t('{n} waiting ({f} priority)', { n: waiting, f: riders.waiting.priority }) : t('{n} waiting', { n: waiting })}</Text>
          <Text style={s.muted}>{t('{n} on your bus', { n: mine })}</Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={22} color={c.muted} />
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          {!!error && <Text style={[s.muted, { color: c.bad }]}>{t(error)}</Text>}
          {!people.length && !error && <Text style={s.muted}>{t('Nobody is sharing right now.')}</Text>}
          {aboard.length > 0 && <Text style={s.group}>{t('On your bus')}</Text>}
          {aboard.map((p, i) => <Person key={`a${i}`} p={p} />)}
          {here.length > 0 && <Text style={s.group}>{t('Waiting')}</Text>}
          {here.map((p, i) => <Person key={`w${i}`} p={p} />)}
        </View>
      )}
    </Card>
  );
}

const s = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 17, fontWeight: '800', color: c.text },
  muted: { color: c.muted, fontSize: 13 },
  group: { color: c.muted, fontSize: 12, fontWeight: '800', textTransform: 'uppercase' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, color: c.text, fontWeight: '700' },
}));
