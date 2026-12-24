// A new route, or one changed: name, branch, colour, the depot, the stops in travel order; the base is its fixed end.
// A stop is set by pressing the map or by choosing a saved place; up and down change the order. Nothing is sent before Save.
// Dragging the line onto another road, and the other side of a divided road, are drawn on the website; what was drawn there stays.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, Foot, Head, Hint, Icon, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { useColors } from '../../common/look.js';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { Confirm, FormSheet, Loading, Picker, Screen, TextField, useAct } from '../kit.jsx';
import { usePlace } from '../place.js';
import { ROUTE_COLORS, addStop, isSpot, moveStop, removeStop, renameStop, routeBody, routeFault, shiftStop, splitRoute, waypointsOf } from './routes.sums.js';
import { BranchField, fresh, usePlaces, useRoutes } from './RouteBits.jsx';
import RouteMap from './RouteMap.jsx';
import '../words/routes.js';

/** Waits for the base: a route that ends there must not get the base as an ordinary stop. */
export default function RouteEdit({ route }) {
  const t = useWords(), place = usePlace(), base = useGet('/base'), { routes } = useRoutes(place);
  return (
    <Screen title={route ? t.rtEdit : t.rtNew}>
      <Loading got={base}>{isSpot(base.data) ? <Editor route={route} base={base.data} count={routes.length} /> : <Trouble text="rtNoBase" />}</Loading>
    </Screen>
  );
}

function IconBtn({ icon, label, disabled, onPress }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} android_ripple={{ color: c.ripple }} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10, opacity: disabled ? 0.35 : 1 }}><Icon name={icon} c="muted" /></Pressable>;
}

function Editor({ route, base, count }) {
  const t = useWords(), c = useColors(), nav = useNav(), place = usePlace(), act = useAct();
  const { places } = usePlaces(place), depots = useGet('/depots').data;
  const [initial] = useState(() => ({ name: route?.name ?? '', color: route?.color ?? ROUTE_COLORS[count % ROUTE_COLORS.length], branch: route ? route.branch_id ?? null : place.home, ...splitRoute(route, base) }));
  const [name, setName] = useState(initial.name), [color, setColor] = useState(initial.color), [branch, setBranch] = useState(initial.branch);
  const [parts, setParts] = useState({ depot: initial.depot, stops: initial.stops }), { depot, stops } = parts;
  const [pick, setPick] = useState(null), [label, setLabel] = useState(''), [moving, setMoving] = useState(null), [naming, setNaming] = useState(null), [leaving, setLeaving] = useState(false);
  const step = depot ? 'stop' : 'depot', end = useMemo(() => ({ key: 'end', name: base.name, lat: base.lat, lng: base.lng }), [base]);
  const points = useMemo(() => [depot, ...stops, end].filter(Boolean), [depot, stops, end]);
  const dirty = JSON.stringify({ name, color, branch, depot, stops }) !== JSON.stringify({ name: initial.name, color: initial.color, branch: initial.branch, depot: initial.depot, stops: initial.stops });

  // The way along real roads, when it comes; straight lines until then.
  const through = useMemo(() => waypointsOf(points), [points]), key = JSON.stringify(through), [road, setRoad] = useState({ key: '', path: null });
  useEffect(() => {
    if (through.length < 2 || through.length > 200) return undefined;
    let stale = false;
    const wait = setTimeout(() => api('/admin/road', { method: 'POST', body: { points: through } }).then((x) => { if (!stale) setRoad({ key, path: Array.isArray(x?.path) ? x.path : null }); }, () => {}), 600);
    return () => { stale = true; clearTimeout(wait); };
  }, [key]); // eslint-disable-line
  const marks = useMemo(() => points.map((p, i) => ({ key: p.key, lat: p.lat, lng: p.lng, name: p.name, n: i + 1, kind: p === depot ? 'depot' : p === end ? 'end' : 'stop' })), [points, depot, end]);

  const saved = useMemo(() => [
    ...(step === 'depot' && Array.isArray(depots) ? depots.map((d) => ({ value: `d${d.id}`, label: d.name, sub: t.rtDepotOfRoute, at: d })) : []),
    ...places.map((p) => ({ value: `p${p.id}`, label: p.name, sub: t[`rtKind_${p.kind}`] ?? undefined, at: p })),
  ], [step, depots, places, t]);
  const fromSaved = (v) => { const o = saved.find((x) => x.value === v); if (o) { setPick({ lat: o.at.lat, lng: o.at.lng }); setLabel(String(o.at.name ?? '').slice(0, 80)); act.setError(''); } };
  const onMap = (p) => { if (moving != null) { setParts((x) => moveStop(x, moving, p)); setMoving(null); } else { setPick(p); act.setError(''); } };
  const confirmPoint = () => {
    if (!pick) return act.setError('rtTapMapFirst');
    if (!label.trim()) return act.setError('rtNeedPlaceName');
    setParts((x) => addStop(x, { name: label.trim(), ...pick }));
    setPick(null); setLabel(''); act.setError('');
    return undefined;
  };
  const save = async () => {
    const f = routeFault({ name, depot, stops });
    if (f) return act.setError(f);
    if (await act.run(() => api(route ? `/admin/routes/${route.id}` : '/admin/routes', { method: route ? 'PUT' : 'POST', body: routeBody({ name, color, branch, depot, stops }, route, initial.branch) }))) { nav.back(); fresh(); }
    return undefined;
  };
  const leave = () => (dirty ? setLeaving(true) : nav.back());
  const index = (p) => (p === depot ? -1 : stops.indexOf(p));

  return (
    <>
      <TextField label={t.rtName} value={name} onChangeText={setName} maxLength={80} placeholder={t.rtNameHint} />
      <BranchField place={place} value={branch} onChange={setBranch} />
      <View style={{ gap: 6 }}>
        <T w={600}>{t.rtColour}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ROUTE_COLORS.map((x, i) => <Pressable key={x} accessibilityRole="radio" accessibilityLabel={`${t.rtColour} ${t.n(i + 1)}`} accessibilityState={{ checked: x === color }} onPress={() => setColor(x)} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: x, borderWidth: x === color ? 4 : 0, borderColor: c.text }} />)}
        </View>
      </View>

      <RouteMap points={marks} line={road.key === key ? road.path : null} color={color} pick={pick} onPress={onMap} height={300} />
      {moving != null ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}><T w={600} style={{ flex: 1 }}>{t.rtTapNewPlace}: {(moving < 0 ? depot : stops[moving])?.name}</T><Btn small kind="plain" label={t.cancel} onPress={() => setMoving(null)} /></Card>
      ) : (
        <Card>
          <T size={17} w={800}>{step === 'depot' ? t.rtDepot : `${t.rtStopN} ${t.n(stops.length + 2)}`}</T>
          {saved.length > 0 && <Picker label={t.rtUseSaved} value={null} options={saved.map(({ at, ...o }) => o)} onChange={fromSaved} />}
          <TextField label={t.name} value={label} onChangeText={setLabel} maxLength={80} />
          <Hint size={14}>{pick ? `${t.rtPicked}: ${pick.lat.toFixed(5)}, ${pick.lng.toFixed(5)}` : t.rtTapMap}</Hint>
          <Btn small icon={step === 'depot' ? 'bus-side' : 'plus'} label={step === 'depot' ? t.rtSetDepot : t.rtAddStop} onPress={confirmPoint} />
        </Card>
      )}

      <Head>{t.rtStops}</Head>
      <Rows>
        {points.map((p, i) => (p === end ? (
          <View key="end" style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderColor: c.line }}><Icon name="flag-checkered" c="muted" /><View style={{ flex: 1 }}><T w={600}>{p.name}</T><Hint size={14}>{t.rtEndFixed}</Hint></View></View>
        ) : (
          <View key={p.key} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 14, paddingRight: 4, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t.change}: ${p.name}`} onPress={() => setNaming(index(p))} style={{ flex: 1, paddingVertical: 8 }}>
              <T w={600}>{t.n(i + 1)}. {p.name}</T>{p === depot ? <Hint size={14}>{t.rtDepot}</Hint> : p.back ? <Hint size={14}>{t.rtHasBack}</Hint> : null}
            </Pressable>
            {p !== depot && <IconBtn icon="chevron-up" label={`${t.rtUp}: ${p.name}`} disabled={index(p) === 0} onPress={() => setParts((x) => shiftStop(x, index(p), -1))} />}
            {p !== depot && <IconBtn icon="chevron-down" label={`${t.rtDown}: ${p.name}`} disabled={index(p) === stops.length - 1} onPress={() => setParts((x) => shiftStop(x, index(p), 1))} />}
            <IconBtn icon="close" label={`${t.remove}: ${p.name}`} onPress={() => setParts((x) => removeStop(x, index(p)))} />
          </View>
        )))}
      </Rows>
      {!depot && <Hint size={14}>{t.rtDepotFirst}</Hint>}
      <Hint size={14}>{t.rtRoadKept} {t.onWeb}</Hint>

      <Foot error={act.error} onBack={leave} back={t.cancel} busy={act.busy} disabled={!depot || (!!route && !dirty)} label={route ? t.rtSaveChanges : t.rtCreate} onPress={save} />
      {naming != null && (naming < 0 ? depot : stops[naming]) && <NameSheet p={naming < 0 ? depot : stops[naming]} onClose={() => setNaming(null)} onName={(text) => setParts((x) => renameStop(x, naming, text))} onMove={() => { setMoving(naming); setNaming(null); }} />}
      {leaving && <Confirm title={t.rtLeave} text={t.rtLeaveMore} label={t.rtLeaveYes} work={async () => {}} onClose={() => setLeaving(false)} onDone={() => nav.back()} />}
    </>
  );
}

function NameSheet({ p, onClose, onName, onMove }) {
  const t = useWords(), [text, setText] = useState(p.name);
  return (
    <FormSheet title={p.name} label={t.done} fault={() => (text.trim() ? '' : 'rtNeedPlaceName')} save={async () => onName(text.trim())} onClose={onClose}>
      <TextField label={t.name} value={text} onChangeText={setText} maxLength={80} />
      <Btn small kind="plain" icon="crosshairs-gps" label={t.rtMoveOnMap} onPress={onMove} />
    </FormSheet>
  );
}
