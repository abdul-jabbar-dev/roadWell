import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import * as Location from 'expo-location';

/** Where this person is, while the app is open. It is never sent to the server. */
export function useHere() {
  const [here, setHere] = useState(null);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const watch = useRef(null);
  const turn = useRef(0); // a newer request makes an older one stop

  const stop = () => { turn.current++; watch.current?.remove(); watch.current = null; };
  /** `wanted`: the person asked for it. Otherwise a "no" from before stays a no. */
  const follow = useCallback(async (wanted = false) => {
    stop();
    const mine = turn.current;
    setError(''); setPicking(false);
    try {
      let may = await Location.getForegroundPermissionsAsync();
      if (wanted && !may.granted && !may.canAskAgain) Linking.openSettings();
      else if (!may.granted && (wanted || may.status === 'undetermined')) may = await Location.requestForegroundPermissionsAsync();
      if (mine !== turn.current) return;
      if (!may.granted) return setError('Location is off for MIU Rider. Tap Find me to allow it, or set your place on the map.');
      const put = (p) => { if (mine === turn.current && p) { setHere({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); setError(''); } };
      put(await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000, requiredAccuracy: 200 }));
      const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 8, timeInterval: 5000 }, put);
      if (mine === turn.current) watch.current = sub; else sub.remove();
    } catch { if (mine === turn.current) setError('Turn on Location on this phone, or set your place on the map.'); }
  }, []);
  const pick = (point) => { stop(); setHere(point); setPicking(false); setError(''); };

  useEffect(() => { follow(); return stop; }, [follow]);
  return { here, error, picking, follow, pick, choose: () => setPicking(true), cancel: () => setPicking(false) };
}
