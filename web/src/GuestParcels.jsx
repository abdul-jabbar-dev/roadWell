// The parcels of a driver with a link: the same cards as for a driver with an account.
import { useCallback, useEffect } from 'react';
import { ask } from './guestLink.js';
import DriverParcels, { useParcels } from './DriverParcels.jsx';
import { DRIVER_WORDS } from './driverWords.js';

/** `rev` changes when the office loads something. After the trip (`over`) only what is left to do is shown. `onLeft`: told how many are still to hand over. */
export default function GuestParcels({ token, trip, rev, to, over, lang, onLeft }) {
  const send = useCallback((path, options) => ask(token, `/${path}`, options?.body, options?.method), [token]);
  const stops = to?.lat != null ? [to] : [], mine = useParcels(trip, stops, () => rev, false, send), left = mine.left.length;
  useEffect(() => onLeft?.(left), [onLeft, left]);
  if (over && !left && !mine.failed.length && !mine.cash) return null;
  return <div className="go-parcels"><DriverParcels mine={mine} stops={stops} t={DRIVER_WORDS[lang]} lang={lang} /></div>;
}
