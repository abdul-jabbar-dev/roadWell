// Follow one ride with its code, without an account: where the vehicle is and its stops, nothing more.
import { useEffect, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import { Camera, Map as MapView, Marker } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Hint, Input, T, Trouble, useWords } from './ui.jsx';
import { DARK, LIGHT, Line, line_, Vehicle, wide } from './mapbits.jsx';
import { useColors } from './look.js';
import { SERVER } from './api.js';

const EVERY_MS = 5000;
const KNOWN = { bad_code: 'rcBad', too_many: 'rcMany' };
async function ask(path, options) {
  const res = await fetch(`${SERVER}/api/ride${path}`, options);
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data;
  throw Object.assign(new Error(data?.error ?? ''), { status: res.status, code: data?.code });
}

export default function RideByCode({ onBack }) {
  const t = useWords(), c = useColors(), inset = useSafeAreaInsets();
  const [code, setCode] = useState(''), [token, setToken] = useState(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [ride, setRide] = useState(null), [line, setLine] = useState(null);
  const leave = () => { setToken(null); setRide(null); setLine(null); setCode(''); };

  useEffect(() => {
    if (!token) return undefined;
    let timer, stopped = false, drawn = false;
    const look = async () => {
      if (AppState.currentState !== 'background') { // nobody looks: nothing is asked
        try {
          const now = await ask(drawn ? '' : '?line=1', { headers: { authorization: `Bearer ${token}` } });
          if (stopped) return;
          if (now.line) { setLine(now.line); drawn = true; }
          setRide(now); setProblem('');
        } catch (e) {
          if (stopped) return;
          if (e.status === 410) { leave(); setProblem('rcOver'); return; }
          setProblem('rcOffline');
        }
      }
      timer = setTimeout(look, EVERY_MS);
    };
    look();
    return () => { stopped = true; clearTimeout(timer); };
  }, [token]); // eslint-disable-line

  const enter = async () => {
    if (code.length !== 6 || busy) return;
    setBusy(true); setProblem('');
    try { setToken((await ask('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) })).token); } catch (e) { setProblem(KNOWN[e.code] ?? 'rcOffline'); }
    setBusy(false);
  };

  if (!token || !ride) return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: inset.top + 24, paddingHorizontal: 20, gap: 16 }}>
      <T size={24} w={800} accessibilityRole="header">{t.rcEnter}</T>
      <Input accessibilityLabel={t.rcEnter} keyboardType="number-pad" autoFocus maxLength={6} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} onSubmitEditing={enter} style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center' }} />
      <Trouble text={problem && t[problem]} />
      <Btn label={t.rcSee} busy={busy || !!token} disabled={code.length !== 6} onPress={enter} />
      <Btn small kind="quiet" label={t.back} onPress={onBack} />
    </View>
  );
  const at = ride.lat == null ? null : [ride.lng, ride.lat], first = ride.stops[0];
  const state = problem ? t[problem] : ride.paused ? t.rcPaused : !at ? t.rcWaiting : !ride.online ? t.rcOld : '';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: inset.top + 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8, gap: 10 }}>
        <View style={{ flex: 1 }}><T size={18} w={800}>{ride.title ?? ride.vehicle}</T><Hint>{[ride.company, ride.vehicle, ride.plate].filter(Boolean).join(' · ')}</Hint></View>
        <Btn small kind="plain" label={t.rcLeave} onPress={leave} />
      </View>
      <MapView androidView="texture" style={{ height: '45%' }} mapStyle={c.dark ? DARK : LIGHT} logo={false} compass={false} touchPitch={false} touchRotate={false} attributionPosition={{ bottom: 4, left: 4 }}>
        <Camera initialViewState={{ center: at ?? [first.lng, first.lat], zoom: 13 }} minZoom={5} maxZoom={19} />
        <Line id="ride-line" data={line_(line)} paint={{ 'line-color': c.accent, 'line-width': wide(5.5) }} />
        {ride.stops.map((s, i) => <Marker key={i} id={`ride-stop-${i}`} lngLat={[s.lng, s.lat]}><View collapsable={false} accessibilityLabel={s.name} style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#fff', backgroundColor: s.passed ? '#8a8f98' : '#b02a20' }} /></Marker>)}
        {at && <Vehicle id="ride-bus" lat={ride.lat} lng={ride.lng} heading={ride.heading} color={c.accent} mine />}
      </MapView>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: inset.bottom + 16 }}>
        {!!state && <Hint>{state}</Hint>}
        {ride.stops.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }}>
            <T c={s.passed ? 'muted' : 'text'} style={{ flexShrink: 1 }}>{s.name}</T>
            <T w={600} c={s.passed ? 'muted' : 'text'}>{s.passed ? t.rcPassed : s.seconds == null ? '' : `${t.n(Math.ceil(s.seconds / 60))} ${t.rcMin}`}</T>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
