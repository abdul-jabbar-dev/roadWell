// Which vehicles take a place in the plan. A deactivated one keeps its history and is in no other list. As web/src/VehiclePlaces.jsx.
import { useState } from 'react';
import { Head, Hint, Row, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Confirm, List } from '../kit.jsx';
import '../words/fleet.js';

export const setActive = (id, active) => api(`/admin/buses/${id}/active`, { method: 'PUT', body: { active } });

/** The active vehicles, to deactivate some, or with `off` the deactivated ones. Shows nothing when there are none. */
export default function VehiclePlaces({ off = false, onDone }) {
  const t = useWords(), place = usePlace(), got = useGet('/admin/vehicles'), [ask, setAsk] = useState(null);
  const list = (Array.isArray(got.data) ? got.data : []).filter((v) => v.off === off && place.inPlace(v.branchId));
  if (!list.length) return null;
  return (
    <>
      <Head>{off ? t.flOff : t.flActive}</Head>
      {off && <Hint size={14}>{t.flOffMore}</Hint>}
      <List items={list} max={60} row={(v, first) => <Row key={v.id} first={first} icon={off ? 'bus-side' : 'minus'} title={v.name} sub={v.plate} right={off ? t.flTurnOn : t.flTurnOff} onPress={() => setAsk(v)} />} />
      {ask && <Confirm title={`${off ? t.flTurnOn : t.flTurnOff}: ${ask.name}`} text={off ? null : t.flTurnOffSure} kind={off ? 'go' : 'stop'} label={off ? t.flTurnOn : t.flTurnOff} work={() => setActive(ask.id, off)} onClose={() => setAsk(null)} onDone={() => { got.reload(); onDone?.(); }} />}
    </>
  );
}
