// Who is on board, for a driver with a link: the same seats as for a driver with an account.
import { ask } from './guestLink.js';
import DriverPassengers from './DriverPassengers.jsx';
import { DRIVER_WORDS } from './driverWords.js';

export default function GuestSeats({ token, trip, live, lang }) {
  const send = (path, options) => ask(token, `/${path}`, options?.body, options?.method);
  return <DriverPassengers bus={{ trip: { id: trip, seats: live.seats, rev: live.rev } }} stops={[]} waiting={{}} t={DRIVER_WORDS[lang]} lang={lang} send={send} />;
}
