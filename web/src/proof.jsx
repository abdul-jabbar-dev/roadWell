// Proof of a delivery: a photo made small in the browser, and a signature drawn with a finger.
import { useEffect, useRef, useState } from 'react';
import { api, picture } from './api.js';
import { shrink } from './media.jsx';
import Modal from './Modal.jsx';

function SignPad({ onDraw }) {
  const ref = useRef(null);
  const last = useRef(null);
  const [drawn, setDrawn] = useState(false);
  const at = (e) => { const c = ref.current, r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)]; };
  const begin = (e) => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); last.current = at(e); };
  const move = (e) => {
    if (!last.current) return;
    const g = ref.current.getContext('2d'), to = at(e);
    Object.assign(g, { lineWidth: 4, lineCap: 'round', strokeStyle: '#111' });
    g.beginPath(); g.moveTo(...last.current); g.lineTo(...to); g.stroke();
    last.current = to;
    if (!drawn) { setDrawn(true); onDraw(ref.current); }
  };
  const end = () => { last.current = null; };
  const clear = () => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); setDrawn(false); onDraw(null); };
  return (
    <div className="sign">
      <canvas ref={ref} width={600} height={200} aria-label="Sign here" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      {drawn ? <button type="button" className="ghost small" onClick={clear}>Clear</button> : <span className="muted small">Sign here with a finger</span>}
    </div>
  );
}

/** The photo and signature of one hand-over. `send()` uploads what is new; what arrived is not sent again after a wrong code. */
export function useProof(p) {
  const [photo, setPhoto] = useState(null); // { blob, url }
  const [error, setError] = useState('');
  const [signed, setSigned] = useState(p.sign);
  const pad = useRef(null);
  const sent = useRef({});
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const take = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same picture can be chosen again
    if (!file) return;
    setError('');
    try { const blob = await shrink(file); setPhoto({ blob, url: URL.createObjectURL(blob) }); sent.current.photo = false; } catch (e2) { setError(e2.message); }
  };
  const put = async (kind, body) => { await api(`/driver/parcels/${p.id}/proof/${kind}`, { method: 'PUT', body }); sent.current[kind] = true; };
  const send = async () => {
    if (p.needsPhoto && !photo && !p.photo) throw new Error('Take a photo of the parcel first');
    if (p.needsSign && !signed) throw new Error('Let the receiver sign first');
    if (photo && !sent.current.photo) await put('photo', photo.blob);
    if (pad.current && !sent.current.sign) await put('sign', await new Promise((done) => pad.current.toBlob(done, 'image/png')));
  };
  const fields = (
    <>
      <div className="proof">
        <label className="shoot">{photo ? <img src={photo.url} alt="The parcel" /> : <span>📷 {p.photo ? 'Photo is saved. Take another?' : 'Take a photo'}{!p.needsPhoto && !p.photo && ' (optional)'}</span>}
          <input type="file" accept="image/*" capture="environment" onChange={take} aria-label="Photo of the parcel" /></label>
        {photo && <span className="muted small">Tap the picture to take it again</span>}
        {error && <div className="error" role="alert">{error}</div>}
      </div>
      {p.needsSign && <div className="proof"><strong className="small">Signature of the receiver</strong><SignPad onDraw={(c) => { pad.current = c; sent.current.sign = false; setSigned(!!c || p.sign); }} />{p.sign && !pad.current && <span className="muted small">A signature is saved already</span>}</div>}
    </>
  );
  return { fields, send };
}

/** For the office. */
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
