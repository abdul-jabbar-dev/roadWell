import { useEffect, useRef, useState } from 'react';

/**
 * Where the student is. It stays in this browser and is never sent to the server.
 * Phones give it only to https pages; otherwise the student taps the map instead.
 */
export function useHere() {
  const [here, setHere] = useState(null);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const watch = useRef(null);
  const possible = !!navigator.geolocation && window.isSecureContext;

  const stop = () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); watch.current = null; };
  function follow() {
    setError(''); setPicking(false);
    if (!possible) return setError('This address cannot read your location. Tap the map where you are.');
    stop();
    watch.current = navigator.geolocation.watchPosition(
      (p) => { setHere({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); setError(''); },
      () => setError('Location is blocked. Allow it, or tap the map where you are.'),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
  }
  const pick = (point) => { stop(); setHere(point); setPicking(false); setError(''); };

  useEffect(() => { if (possible) follow(); else setPicking(true); return stop; }, []); // eslint-disable-line
  return { here, error, picking, follow, pick, choose: () => setPicking(true) };
}
