// The trips tab: what is on the road now, the trips of a day before, and the links of instant trips. A press opens one trip.
// The same as the web's Trips.jsx (running trips), History.jsx (past trips) and Instant.jsx (links), for a phone.
import { useState } from 'react';
import { View } from 'react-native';
import '../words/trips.js';
import { Btn, Card, Choice, Empty, Hint, Pill, useWords } from '../../common/ui.jsx';
import { useLive } from '../live.js';
import { useNav } from '../nav.jsx';
import { List, Screen, SearchBox, useSearch } from '../kit.jsx';
import { usePlace } from '../place.js';
import { BranchPicker } from '../Where.jsx';
import { lineName, RunningRow, useRunning, useWaitingFor } from './TripBits.jsx';
import Trip from './Trip.jsx';
import TripForm from './TripForm.jsx';
import TripsPast from './TripsPast.jsx';
import TripLinks from './TripLinks.jsx';
import Requests from './Requests.jsx';

export default function Trips() {
  const t = useWords(), place = usePlace(), nav = useNav(), [view, setView] = useState('now'), edit = place.can('trips');
  const { list, lines, board } = useRunning(place), waiting = useWaitingFor(), linked = useLive((s) => s.linked);
  const views = [['now', t.trNow, list.length ? t.n(list.length) : null], ['past', t.trPast], edit && ['links', t.trLinks]].filter(Boolean);
  const [q, setQ, found] = useSearch(list, (b) => [b.name, b.plate, b.trip.driverName, lineName(t, b, lines.get(b.trip.id)), String(b.trip.id)]);
  return (
    <Screen title={t.tabTrips} refresh={board.reload}>
      <BranchPicker place={place} />
      <Choice options={views} value={view} onChange={setView} />
      {view === 'now' && (
        <>
          {edit && <Btn icon="play" label={t.trStart} onPress={() => nav.push(TripForm, {})} />}
          {edit && <Btn small kind="plain" icon="ticket-confirmation-outline" label={t.rqOffice} onPress={() => nav.push(Requests, {})} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Pill tone={linked ? 'ok' : 'warn'}>{linked ? t.live : t.linking}</Pill><Hint style={{ flex: 1 }}>{t.trNowHint}</Hint></View>
          {list.length > 5 && <SearchBox value={q} onChange={setQ} label={t.trFind} />}
          {!list.length ? <Card><Empty icon="steering" title={t.trNoneNow} more={edit ? t.trNoneNowMore : undefined} /></Card>
            : <List items={found} max={40} empty={t.notFound} row={(b, first) => <RunningRow key={b.trip.id} b={b} line={lines.get(b.trip.id)} ahead={waiting[b.trip.id] ?? 0} first={first} onPress={() => nav.push(Trip, { id: b.trip.id })} />} />}
        </>
      )}
      {view === 'past' && <TripsPast />}
      {view === 'links' && edit && <TripLinks />}
    </Screen>
  );
}
