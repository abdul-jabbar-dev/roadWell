// Pictures and papers: showing, choosing and sending them. Who may do what is decided by the server (media.js).
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api, picture } from './api.js';
import Modal from './Modal.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import { Field, Form, More } from './Form.jsx';

const toBlob = (canvas, type, quality) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('This picture cannot be used'))), type, quality));

/**
 * Small enough for a weak connection. Drawing it anew also drops the place and phone model that cameras write into a file.
 * `square` cuts the middle out, for a face. `clear` keeps a see-through background, for a logo.
 */
export async function shrink(file, { longest = 1000, square = false, clear = false } = {}) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This picture cannot be used. Choose a JPEG or PNG.'); });
  const side = Math.min(img.width, img.height), w = square ? side : img.width, h = square ? side : img.height;
  const by = Math.min(1, longest / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * by)), height: Math.max(1, Math.round(h * by)) });
  const g = canvas.getContext('2d'), png = clear && file.type === 'image/png';
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); }
  g.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  img.close();
  return toBlob(canvas, png ? 'image/png' : 'image/jpeg', 0.7);
}
const SIZE = { logo: { longest: 400, clear: true }, avatar: { longest: 256, square: true }, bus: { longest: 1000 } };
const post = (kind, owner, body, about = {}) => api(`/files/${kind}/${owner ?? 'org'}?${new URLSearchParams(about)}`, { method: 'POST', body });

// A file never changes, so each is fetched once while the page is open.
const loaded = new Map();
const addressOf = (id) => {
  if (!loaded.has(id)) loaded.set(id, picture(`/files/${id}`).catch((e) => { loaded.delete(id); throw e; }));
  return loaded.get(id);
};
/** A picture by its id. `children` is shown while there is none. */
export function Pic({ id, alt, className, children = null }) {
  const [got, setGot] = useState(null); // { id, url }
  useEffect(() => {
    let current = true;
    if (id) addressOf(id).then((url) => current && setGot({ id, url }), () => {});
    return () => { current = false; };
  }, [id]);
  return got && got.id === id ? <img className={className} src={got.url} alt={alt} /> : children;
}
export const Face = ({ name, id, ...rest }) => <i className="avatar" {...rest}><Pic id={id} alt="">{name.slice(0, 1)}</Pic></i>;

/** Files of one kind that this person may see: { list, of(ownerId), reload }. */
export function useFiles(kind, { owner, org, on = true } = {}) {
  const [list, setList] = useState([]);
  const [error, setError] = useState('');
  const reload = useCallback(() => (on ? api(`/files?${new URLSearchParams({ kind, ...(owner && { owner }), ...(org && { org }) })}`).then((l) => { setList(l); setError(''); }).catch((e) => setError(e.message)) : Promise.resolve()), [kind, owner, org, on]);
  useEffect(() => { reload(); }, [reload]);
  return { list, error, reload, of: (id) => list.find((f) => f.ownerId === id)?.id ?? null };
}

const PICK = { none: 'No picture', choose: 'Choose a picture', change: 'Change', remove: 'Remove', wait: 'Please wait…' };
/** One picture that can be chosen, changed and removed. `children`: what stands there while there is none. */
export function PickPicture({ kind, owner, id, label, onChange, words: w = PICK, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const act = async (fn) => { setBusy(true); setError(''); try { await fn(); await onChange(); } catch (e) { setError(e.message); } setBusy(false); };
  const choose = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same picture can be chosen again
    if (file) act(async () => post(kind, owner, await shrink(file, SIZE[kind])));
  };
  return (
    <div className="pick">
      <div className={`frame ${kind}`}><Pic id={id} alt={label}>{children ?? <span className="muted small">{w.none}</span>}</Pic></div>
      <div className="row wrap">
        <label className={`file-button${busy ? ' busy' : ''}`}>{busy ? w.wait : id ? w.change : w.choose}<input type="file" accept="image/*" disabled={busy} onChange={choose} aria-label={label} /></label>
        {id && <button type="button" className="ghost" disabled={busy} onClick={() => act(() => api(`/files/${id}`, { method: 'DELETE' }))}>{w.remove}</button>}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}

const DAY = 86_400_000;
const date = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** [colour, words] for a paper with an end date. */
export const validity = (until, now = Date.now()) => (until == null ? null : until <= now ? ['bad', `Ended ${date(until - 1)}`] : until - now < 30 * DAY ? ['wait', `Until ${date(until - 1)}`] : ['ok', `Until ${date(until - 1)}`]);

const USUAL = { bus_paper: ['Registration', 'Fitness certificate', 'Tax token', 'Insurance', 'Route permit'], person_paper: ['Driving licence', 'National ID', 'Appointment letter'] };

/** Opens a paper in a new tab. The tab is made at the click: after waiting, a browser would block it. */
function OpenFile({ file, children }) {
  const [error, setError] = useState('');
  const open = async () => {
    const tab = window.open('', '_blank');
    setError('');
    try {
      const url = await picture(`/files/${file.id}`);
      if (tab) tab.location = url; else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { tab?.close(); setError(e.message); }
  };
  return <><button type="button" className="link" onClick={open}>{children}</button>{error && <span className="changed small">{error}</span>}</>;
}
export const FileList = ({ files, onDelete }) => files.map((f) => {
  const v = validity(f.until);
  return (
    <div className="need" key={f.id}>
      <div><strong><OpenFile file={f}>{f.title}</OpenFile></strong><span>Added {date(f.at)} · {Math.ceil(f.size / 1000)} KB{f.type === 'application/pdf' && ' · PDF'}</span></div>
      {v && <span className={`pill ${v[0]}`}>{v[1]}</span>}
      {onDelete && <button type="button" className="ghost small" aria-label={`Delete ${f.title}`} onClick={() => onDelete(f)}>✕</button>}
    </div>
  );
});

/** A photo is made small, a PDF goes as it is. */
export function SendPaper({ kind, owner, label, hint, button, dated, extra, onDone }) {
  const [title, setTitle] = useState('');
  const [until, setUntil] = useState('');
  const [file, setFile] = useState(null);
  const [sent, setSent] = useState(0); // a new, empty box for the next file
  async function save() {
    const pdf = file.type === 'application/pdf';
    if (pdf && file.size > 3_000_000) throw new Error('The PDF is bigger than 3 MB. Send a photo of it.');
    const [y, m, d] = until.split('-').map(Number);
    await post(kind, owner, pdf ? file : await shrink(file, { longest: 1600 }), { title, ...extra, ...(until && { until: new Date(y, m - 1, d + 1).getTime() }) }); // valid to the end of that day
    setTitle(''); setUntil(''); setFile(null); setSent(sent + 1);
    await onDone();
  }
  const names = `names-${kind}`;
  return (
    <Form onSave={save} submit={button} saving="Sending…" cancel={null}>
      <Field label={label} hint={hint}><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={USUAL[kind] && `e.g. ${USUAL[kind][0]}`} required maxLength={80} list={USUAL[kind] && names} autoComplete="off" /></Field>
      {USUAL[kind] && <datalist id={names}>{USUAL[kind].map((t) => <option key={t} value={t} />)}</datalist>}
      <Field label="Photo or PDF"><input key={sent} type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files[0] ?? null)} required /></Field>
      {dated && <Field label="Valid until" optional hint="You are warned before it ends."><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
    </Form>
  );
}

function Papers({ kind, owner, onChange }) {
  const { list, error, reload } = useFiles(kind, { owner });
  const [bad, setBad] = useState(''), [ask, setAsk] = useState(null);
  const done = async () => { await reload(); onChange?.(); };
  const remove = async (f) => {
    setBad('');
    try { await api(`/files/${f.id}`, { method: 'DELETE' }); await done(); } catch (e) { setBad(e.message); }
    setAsk(null);
  };
  return (
    <section className="papers">
      <h3>Papers</h3>
      {(error || bad) && <div className="error" role="alert">{error || bad}</div>}
      {list.length ? <FileList files={list} onDelete={setAsk} /> : <p className="help">None yet. Only those who manage {kind === 'bus_paper' ? 'vehicles' : 'people'} can see them.</p>}
      <More title="Add a paper" now={USUAL[kind].slice(0, 3).join(', ')}><SendPaper kind={kind} owner={owner} label="What is it?" button="Add paper" dated onDone={done} /></More>
      <ConfirmModal open={!!ask} title={`Delete ${ask?.title}?`} message="The file is deleted for good." confirmText="Delete paper" onCancel={() => setAsk(null)} onConfirm={() => remove(ask)} />
    </section>
  );
}

/** Picture and papers of a vehicle or a person. */
export function MediaModal({ title, kind, paper, owner, id, onChange, onClose }) {
  return <Modal title={title} onClose={onClose} wide><PickPicture kind={kind} owner={owner} id={id} label={`Picture of ${title}`} onChange={onChange} />{paper && <Papers kind={paper} owner={owner} onChange={onChange} />}</Modal>;
}

const Profile = lazy(() => import('./Profile.jsx'));
/** The own face in the top bar. It opens the profile: as a page where there is one (`onOpen`), or as a window. */
export function MyFace({ user, refresh, onOpen }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="face-button" title={`${user.name}, ${user.email}`} aria-label="My profile" onClick={onOpen ?? (() => setOpen(true))}><Face name={user.name} id={user.avatar} /></button>
      {open && <Modal title="My profile" onClose={() => setOpen(false)}><Suspense fallback={<p className="muted">Loading…</p>}><Profile user={user} refresh={refresh} /></Suspense></Modal>}
    </>
  );
}
