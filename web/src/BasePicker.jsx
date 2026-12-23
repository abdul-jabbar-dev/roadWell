// The main location of an organization: its name, and a point on the map.
import PointPicker from './PointPicker.jsx';

export default function BasePicker({ name, setName, at, setAt }) {
  const pick = (p) => { setAt({ lat: p.lat, lng: p.lng }); if (p.name && !name) setName(p.name.slice(0, 80)); };
  return (
    <>
      <label>Name of the main location<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Shown as the last stop of every route" required maxLength={80} /></label>
      <span className="muted small">Main location (office, academy, factory): search or click the map. Every route starts or ends here; it cannot move once there are routes.</span>
      <PointPicker at={at} onPick={pick} saved={false} />
    </>
  );
}
