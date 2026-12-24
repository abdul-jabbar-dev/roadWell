// What cannot wait, at the top of Today: drivers who call for help (SOS), who drive too fast, and whose phone lost the
// connection. The same as LostDrivers of web/src/TellDriver.jsx. They go away by themselves when it is over.
import { useEffect, useRef, useState } from 'react';
import { Vibration, View } from 'react-native';
import { Btn, Card, Hint, Icon, Pill, T, Trouble, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { api } from '../../common/api.js';
import { useLive } from '../live.js';
import { useAct } from '../kit.jsx';
import { lostDrivers, lostKey, speeding } from './today.sums.js';
import { call, tellDriver } from './Tell.jsx';
import '../words/today.js';

const SHOWN = 3, BUZZ = [0, 600, 300, 600, 300, 600];

/** `list`: the vehicles of the place. `onTell(tripId)`, `onMap(bus)`. Only for someone who may start and end trips. */
export default function Alerts({ list, onTell, onMap }) {
  const t = useWords(), c = useColors(), linked = useLive((s) => s.linked), sos = useLive((s) => s.sos);
  const [closed, setClosed] = useState([]), [poked, setPoked] = useState({}), seen = useAct();
  const lost = linked ? lostDrivers(list, closed) : [], fast = speeding(list, closed);
  // A new call shakes the phone, also when nobody looks at the screen.
  const newest = sos.length ? Math.max(...sos.map((x) => x.at ?? 0)) : 0, heard = useRef(0);
  useEffect(() => { if (newest > heard.current) { heard.current = newest; Vibration.vibrate(BUZZ); } }, [newest]);
  const poke = (b) => {
    const k = lostKey(b);
    setPoked((p) => ({ ...p, [k]: t.wait }));
    tellDriver(b.trip.id).then(() => setPoked((p) => ({ ...p, [k]: b.link?.kind === 'net' ? t.tdWaitsPhone : t.tdPoked })), (e) => setPoked((p) => ({ ...p, [k]: e.status === 403 ? t.notAllowed : t.failed })));
  };
  const close = (k) => setClosed((x) => [...x, k]);
  if (!sos.length && !lost.length && !fast.length) return null;
  const busOf = (id) => list.find((b) => b.busId === id);
  return (
    <View style={{ gap: 10 }} accessibilityLiveRegion="polite">
      {sos.map((x) => { const bus = busOf(x.busId); return (
        <Card key={`sos-${x.busId}`} strong style={{ borderColor: c.sos ?? c.badFg, backgroundColor: c.badBg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="lifebuoy" c="badFg" /><T size={18} w={800} c="badFg" style={{ flex: 1 }}>{`${t.tdSos}: ${x.busName ?? ''}`}</T><T w={600} c="badFg">{t.at(x.at)}</T></View>
          {x.driverName ? <T>{x.driverName}</T> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {x.driverPhone ? <Btn small kind="stop" icon="phone" label={t.call} onPress={() => call(x.driverPhone)} /> : null}
            {x.tripId != null ? <Btn small kind="plain" icon="message-text" label={t.tdMessage} onPress={() => onTell(x.tripId)} /> : null}
            {bus && bus.lat != null ? <Btn small kind="plain" icon="map-marker" label={t.tdOnMap} onPress={() => onMap(bus)} /> : null}
            <Btn small kind="plain" icon="check" label={t.tdSeenIt} busy={seen.busy} onPress={() => seen.run(() => api(`/admin/buses/${x.busId}/sos`, { method: 'DELETE' }))} />
          </View>
          <Trouble text={seen.error} />
        </Card>
      ); })}
      {fast.slice(0, SHOWN).map((x) => (
        <Card key={x.key}>
          <Head2 icon="speedometer" title={x.bus.name} pill={`${t.n(x.kmh)} ${t.kmh}`} onClose={() => close(x.key)} closeLabel={t.close} />
          <Hint>{[x.bus.trip?.driverName, x.limit && `${t.tdLimit} ${t.n(x.limit)} ${t.kmh}`].filter(Boolean).join(' · ')}</Hint>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn small kind="plain" icon="message-text" label={t.tdMessage} onPress={() => onTell(x.bus.trip.id)} />
            {x.bus.lat != null ? <Btn small kind="plain" icon="map-marker" label={t.tdOnMap} onPress={() => onMap(x.bus)} /> : null}
          </View>
        </Card>
      ))}
      {lost.slice(0, SHOWN).map((b) => { const k = lostKey(b), phone = b.trip.driverPhone, minutes = b.lostAt ? Math.floor((Date.now() - b.lostAt) / 60_000) : 0; return (
        <Card key={k}>
          <Head2 icon={b.link.kind === 'gps' ? 'satellite-variant' : 'wifi-off'} title={b.name} pill={`${b.link.kind === 'gps' ? t.tdNoGps : t.tdNoNet}${minutes ? `, ${t.n(minutes)} ${t.minute}` : ''}`} onClose={() => close(k)} closeLabel={t.close} />
          {b.trip.driverName ? <Hint>{b.trip.driverName}</Hint> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {phone ? <Btn small icon="phone" label={t.call} onPress={() => call(phone)} /> : null}
            <Btn small kind="plain" icon="bell-ring" label={poked[k] ?? t.tdPoke} disabled={!!poked[k]} onPress={() => poke(b)} />
            <Btn small kind="plain" icon="message-text" label={t.tdMessage} onPress={() => onTell(b.trip.id)} />
          </View>
        </Card>
      ); })}
      {lost.length > SHOWN && <Hint>{`${t.tdAndMore} ${t.n(lost.length - SHOWN)}`}</Hint>}
    </View>
  );
}

function Head2({ icon, title, pill, onClose, closeLabel }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} c="badFg" /><T size={17} w={800} style={{ flexShrink: 1 }}>{title}</T><Pill tone="bad">{pill}</Pill><View style={{ flex: 1 }} />
      <Btn small kind="quiet" icon="close" accessibilityLabel={`${closeLabel}: ${title}`} onPress={onClose} style={{ paddingHorizontal: 6 }} />
    </View>
  );
}
