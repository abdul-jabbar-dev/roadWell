import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { settle } from './ride.js';
import { c, themed } from './theme.js';

const FULL = 0, MID = 1, PEEK = 2;
export const REST = { full: FULL, mid: MID, peek: PEEK };

/**
 * A control panel over the map. It rests at 10% (only `peek` shows), 50% or 92% of the height.
 * Drag it anywhere, or tap the top part. `rest`: where to go when this value, or `again`, changes.
 * onCover(px): how much of the map it hides.
 */
export default function Sheet({ rest, again, peek, children, onCover }) {
  const [height, setHeight] = useState(0);
  const [at, setAt] = useState(REST[rest]);
  const y = useRef(new Animated.Value(2000)).current;
  const scrolled = useRef(0);
  const dragged = useRef(0); // when the last drag ended, so that it does not count as a tap too
  const scroll = useRef(null);
  const low = Math.max(78, Math.round(height * 0.1));
  const tall = Math.round(height * 0.92);
  const tops = useMemo(() => [0, tall - Math.round(height * 0.5), tall - low], [tall, height, low]);

  useEffect(() => setAt(REST[rest]), [rest, again]);
  useEffect(() => {
    if (!height) return;
    Animated.spring(y, { toValue: tops[at], useNativeDriver: true, bounciness: 3, speed: 16 }).start();
    if (at !== FULL) scroll.current?.scrollTo({ y: 0, animated: false });
    onCover(at === PEEK ? low : Math.round(height * 0.5));
  }, [at, tops]); // eslint-disable-line

  const pan = useMemo(() => {
    let from = tops[at];
    const place = (g) => Math.max(0, Math.min(tops[PEEK], from + g.dy));
    const wants = (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) && (at !== FULL || (scrolled.current <= 0 && g.dy > 0));
    const back = (to) => { dragged.current = Date.now(); setAt(to); Animated.spring(y, { toValue: tops[to], useNativeDriver: true, bounciness: 3, speed: 16 }).start(); };
    return PanResponder.create({
      onMoveShouldSetPanResponder: wants,
      onMoveShouldSetPanResponderCapture: wants,
      onPanResponderGrant: () => { from = tops[at]; y.stopAnimation(); },
      onPanResponderMove: (_, g) => y.setValue(place(g)),
      onPanResponderRelease: (_, g) => back(settle(tops, place(g), g.vy)),
      onPanResponderTerminate: (_, g) => back(settle(tops, place(g), 0)),
      onPanResponderTerminationRequest: () => false,
    });
  }, [at, tops, y]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 && (
        <Animated.View {...pan.panHandlers} style={[s.sheet, { height: tall, transform: [{ translateY: y }] }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={at === PEEK ? 'Open the panel' : 'Close the panel'} accessibilityState={{ expanded: at !== PEEK }}
            style={[s.peek, { minHeight: low }]} onPress={() => { if (Date.now() - dragged.current > 250) setAt(at === PEEK ? MID : PEEK); }}>
            <View style={s.grip} />
            {peek}
          </Pressable>
          <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={s.inside} scrollEnabled={at === FULL} keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16} onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; }}
            accessibilityElementsHidden={at === PEEK} importantForAccessibility={at === PEEK ? 'no-hide-descendants' : 'auto'}>
            {children}
          </ScrollView>
        </Animated.View>
      )}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden', elevation: 16, shadowColor: c.shadow, shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: -3 } },
  peek: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: c.card, borderBottomWidth: 1, borderColor: c.line },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: c.grip, marginTop: 7, marginBottom: 6 },
  inside: { padding: 14, gap: 12, paddingBottom: 28 },
}));
