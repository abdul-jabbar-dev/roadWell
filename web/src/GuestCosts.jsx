// What a driver with a link paid on the way: the same buttons as for a driver with an account.
import { useCallback } from 'react';
import { ask } from './guestLink.js';
import DriverCosts from './DriverCosts.jsx';
import { DRIVER_WORDS } from './driverWords.js';

export default function GuestCosts({ token, lang }) {
  const send = useCallback((path, options) => ask(token, `/${path}`, options?.body, options?.method), [token]);
  return <DriverCosts send={send} t={DRIVER_WORDS[lang]} lang={lang} />;
}
