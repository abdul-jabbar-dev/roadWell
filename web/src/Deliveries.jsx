// Parcel trips that the office shows to this rider: where it was and when, and nothing to press. Without one, nothing is here.
import { useState } from 'react';
import { fmtTime } from './api.js';
import { useGet } from './useGet.js';
import Modal from './Modal.jsx';
import { Way } from './TripPath.jsx';

const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const running = (d) => !d.endedAt && d.startAt <= Date.now();
const stateOf = (d) => (d.endedAt ? `Ended ${fmtTime(d.endedAt)}` : running(d) ? 'On the way' : 'Not started yet');

function Delivery({ trip, onClose }) {
  const { data, error } = useGet(`/deliveries/${trip.id}`, trip.endedAt ? undefined : 20_000);
  return (
    <Modal title={trip.name} lead={`${trip.bus}, ${day(trip.startAt)}`} onClose={onClose}>
      {error && <p className="muted">{error}</p>}
      {data && <>
        <dl className="facts">
          <div><dt>Started</dt><dd>{data.points.length || data.endedAt || running(data) ? fmtTime(data.startAt) : `Planned for ${fmtTime(data.startAt)}`}</dd></div>
          {data.parcels.map((p, i) => <div key={i}><dt>{p.item}</dt><dd>{p.at ? `Delivered ${fmtTime(p.at)}` : p.status === 'failed' ? 'Not delivered' : 'On the way'}</dd></div>)}
          {data.endedAt && <div><dt>Ended</dt><dd>{fmtTime(data.endedAt)}</dd></div>}
        </dl>
        <Way data={data} live={!data.endedAt} />
      </>}
    </Modal>
  );
}

export default function Deliveries() {
  const { data } = useGet('/deliveries'), [open, setOpen] = useState(null);
  if (!data?.length) return null;
  return (
    <section className="page deliveries">
      <h2>Parcel trips</h2>
      {data.map((d) => <button key={d.id} className="ghost" onClick={() => setOpen(d)}><span><strong>{d.name}</strong><small>{day(d.startAt)}, {fmtTime(d.startAt)}, {d.bus}</small></span><small>{stateOf(d)}</small></button>)}
      {open && <Delivery trip={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
