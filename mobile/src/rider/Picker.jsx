// Choosing the stop and the route the rider follows. One list to read, and one field to search it.
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Hint, Icon, Input, Row, Rows, Sheet, T, useWords } from '../common/ui.jsx';
import { useColors } from '../common/look.js';
import { Dot } from '../common/trips.jsx';
import { chooseRoute, chooseStop, nav } from './live.js';
import LinkCode from './LinkCode.jsx';

const same = (text) => text.normalize('NFC').toLowerCase();
/** The stops with this name; where only the route is called so, all of its stops. */
function search(routes, q) {
  const stops = routes.map((r) => ({ ...r, stops: r.stops.filter((s) => same(s.name).includes(q)) })).filter((r) => r.stops.length);
  return stops.length ? stops : routes.filter((r) => same(r.name).includes(q));
}
/** `only`: just the route, for the list of buses. `none`: what it means to choose none. */
export default function Picker({ v, only, none, onClose }) {
  const t = useWords(), c = useColors(), [text, setText] = useState(''), [open, setOpen] = useState(v.own ? v.routes?.find((r) => r.stops.some((s) => s.id === v.own.id))?.id : v.routes?.length === 1 ? v.routes[0].id : null), routes = v.routes ?? [];
  const q = same(text.trim());
  const found = useMemo(() => (q ? search(routes, q) : routes), [q, routes]); // eslint-disable-line
  if (only) return (
    <Sheet title={t.myRoute} onClose={onClose}><Rows>
      <Row first icon="routes" title={none ?? t.allRoutes} chevron={false} right={!v.route ? <Icon name="check" c="accent" /> : null} onPress={() => { chooseRoute(null, routes); onClose(); }} />
      {routes.map((r) => <Row key={r.id} title={r.name} sub={r.stops.length > 1 ? `${r.stops[0].name} – ${r.stops.at(-1).name}` : null} chevron={false} right={v.route === r.id ? <Icon name="check" c="accent" /> : <Dot color={r.color} />} onPress={() => { chooseRoute(r.id, routes); onClose(); }} />)}
    </Rows><LinkCode onDone={onClose} /></Sheet>
  );
  const take = (id) => { chooseStop(id, routes); nav.set({ picked: null }); onClose(); };
  return (
    <Sheet title={t.chooseStop} onClose={onClose}>
      <Input accessibilityLabel={t.findRoute} placeholder={t.findRoute} autoCorrect={false} returnKeyType="search" value={text} onChangeText={setText} />
      {v.own && v.here && !q && <Rows><Row first icon="crosshairs-gps" title={t.autoStop} chevron={false} onPress={() => take(null)} /></Rows>}
      {!found.length && <Hint center>{t.notFound}</Hint>}
      {found.map((r) => { const on = !!q || open === r.id; return (
        <Rows key={r.id}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => setOpen(on ? null : r.id)} android_ripple={{ color: c.ripple }} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8 }}><Dot color={r.color} size={12} /><View style={{ flex: 1 }}><T w={800}>{r.name}</T></View>{!q && <Icon name={on ? 'chevron-up' : 'chevron-down'} c="muted" />}</Pressable>
          {on && r.stops.map((s) => <Row key={s.id} title={s.name} chevron={false} right={v.own?.id === s.id ? <Icon name="check" c="accent" /> : null} onPress={() => take(s.id)} />)}
        </Rows>); })}
      <LinkCode onDone={onClose} />
    </Sheet>
  );
}
