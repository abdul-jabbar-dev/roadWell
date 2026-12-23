// Photos and signatures of earlier deliveries, for the office. Drivers do not take them any more.
import { useEffect, useState } from 'react';
import { picture } from './api.js';
import Modal from './Modal.jsx';

export function ProofModal({ parcel: p, onClose }) {
  const [pics, setPics] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false;
    const urls = [];
    for (const kind of ['photo', 'sign'].filter((k) => p[k])) {
      picture(`/admin/parcels/${p.id}/proof/${kind}`).then((url) => { urls.push(url); if (gone) URL.revokeObjectURL(url); else setPics((x) => ({ ...x, [kind]: url })); }).catch((e) => { if (!gone) setError(e.message); });
    }
    return () => { gone = true; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [p]);
  return (
    <Modal title={`Proof of #${p.id}`} onClose={onClose} wide>
      <p className="muted">{p.receivedBy ? `Received by ${p.receivedBy}` : 'Not delivered yet'}</p>
      {p.photo && (pics.photo ? <img className="proof-pic" src={pics.photo} alt={`Photo of parcel ${p.id}`} /> : !error && <p className="muted">Loading…</p>)}
      {pics.sign && <img className="proof-pic sign-pic" src={pics.sign} alt="Signature of the receiver" />}
      {error && <div className="error" role="alert">{error}</div>}
      <p className="muted small">Pictures are deleted 90 days after the delivery.</p>
    </Modal>
  );
}
