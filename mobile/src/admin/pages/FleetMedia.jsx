// Pictures and papers of a vehicle or a person, as on the web (web/src/media.jsx). The server decides who may see and change
// them (server/src/media.js); this only hides the buttons that it would refuse. A paper is sent as a photo; a PDF is read on the website.
import { useState } from 'react';
import { View } from 'react-native';
import { File } from 'expo-file-system';
import { Btn, Card, Empty, Head, Hint, Icon, Row, Rows, Sheet, T, Trouble, useWords } from '../../common/ui.jsx';
import { api, sendPicture } from '../../common/api.js';
import { pick, ServerPicture } from '../../common/photo.jsx';
import { useColors } from '../../common/look.js';
import { useGet } from '../live.js';
import { Confirm, DateField, FormSheet, TextField, useAct } from '../kit.jsx';
import { isDay } from '../sums.js';
import { endOfDay, endState } from './fleet.sums.js';
import { EndPill } from './FleetData.jsx';
import '../words/fleet.js';

const SIZE = { avatar: { longest: 256, square: true }, bus: { longest: 1000 }, paper: { longest: 1600 } };
const drop = (uri) => { try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* in the cache: Android clears that */ } };
/** Takes or chooses a picture, makes it small and sends it. */
async function send(from, path, size) {
  const uri = await pick(from, size);
  if (!uri) return false;
  try { await sendPicture(path, uri); } finally { drop(uri); }
  return true;
}

/** The id of the picture of each owner: one ask for all vehicles or all faces. */
export function usePictures(kind, on = true) {
  const got = useGet(on ? `/files?kind=${kind}` : null);
  const list = Array.isArray(got.data) ? got.data : [];
  return { of: (owner) => list.find((f) => f.ownerId === owner)?.id ?? null, reload: got.reload };
}
/** A small round picture in a row, or a sign when there is none. */
export function Thumb({ id, icon }) {
  const c = useColors();
  const box = { width: 44, height: 44, borderRadius: 22, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' };
  return <View style={box}>{id ? <ServerPicture path={`/files/${id}`} style={{ width: 44, height: 44 }} fallback={<Icon name={icon} c="muted" />} /> : <Icon name={icon} c="muted" />}</View>;
}

/** The one picture of a vehicle (kind 'bus') or of a person (kind 'avatar'), with Change and Remove when `edit`. */
export function PictureBox({ kind, owner, edit, icon }) {
  const t = useWords(), c = useColors(), act = useAct(), pics = usePictures(kind), id = pics.of(owner), [asking, setAsking] = useState(false);
  const take = (from) => act.run(async () => { if (await send(from, `/files/${kind}/${owner}`, SIZE[kind])) pics.reload(); });
  const square = kind === 'avatar';
  return (
    <View style={{ gap: 8, alignItems: square ? 'center' : 'stretch' }}>
      <View style={{ height: square ? 120 : 180, width: square ? 120 : undefined, borderRadius: square ? 60 : 14, backgroundColor: c.soft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {id ? <ServerPicture path={`/files/${id}`} resizeMode="cover" style={{ width: '100%', height: '100%' }} fallback={<Icon name={icon} size={48} c="muted" />} /> : <Icon name={icon} size={48} c="muted" />}
      </View>
      {edit && (
        <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
          <Btn small kind="plain" icon="camera" label={t.camera} busy={act.busy} onPress={() => take('camera')} style={{ flex: 1 }} />
          <Btn small kind="plain" icon="image-outline" label={t.gallery} disabled={act.busy} onPress={() => take('gallery')} style={{ flex: 1 }} />
          {id && <Btn small kind="bad" icon="delete-outline" accessibilityLabel={t.flPictureRemove} disabled={act.busy} onPress={() => setAsking(true)} />}
        </View>
      )}
      <Trouble text={act.error} />
      {asking && <Confirm title={t.flPictureRemove} text={t.removeSure} label={t.remove} work={() => api(`/files/${id}`, { method: 'DELETE' })} onClose={() => setAsking(false)} onDone={pics.reload} />}
    </View>
  );
}

const USUAL = { bus_paper: ['flRegistration', 'flFitness', 'flTaxToken', 'flInsurance', 'flPermit'], person_paper: ['flLicence', 'flNationalId', 'flLetter'] };
/** Papers of a vehicle (bus_paper) or a driver (person_paper): each with its last day, to see, add and delete. */
export function Papers({ kind, owner }) {
  const t = useWords(), got = useGet(`/files?kind=${kind}&owner=${owner}`), [open, setOpen] = useState(null), [adding, setAdding] = useState(false), [asking, setAsking] = useState(null);
  const list = Array.isArray(got.data) ? got.data : [];
  return (
    <View style={{ gap: 8 }}>
      <Head right={<Btn small kind="quiet" icon="plus" label={t.flAddPaper} onPress={() => setAdding(true)} />}>{t.flPapers}</Head>
      {got.error && !got.data ? <Trouble text={got.error.message} /> : null}
      {list.length ? (
        <Rows>{list.map((f, i) => (
          <Row key={f.id} first={!i} icon="information-outline" title={f.title} sub={[`${t.flAdded} ${t.date(f.at)}`, f.until != null && `${t.flUntil} ${t.date(f.until - 1)}`, f.type === 'application/pdf' && 'PDF'].filter(Boolean).join(' · ')}
            right={f.until != null && endState(f.until)[0] !== 'ok' ? <EndPill until={f.until} /> : null} onPress={() => setOpen(f)} />
        ))}</Rows>
      ) : <Card><Empty icon="information-outline" title={t.flNoPapers} more={kind === 'bus_paper' ? t.flPapersBusWho : t.flPapersPersonWho} /></Card>}
      {open && (
        <Sheet title={open.title} lead={open.until != null ? `${t.flUntil} ${t.date(open.until - 1)}` : undefined} onClose={() => setOpen(null)}
          foot={<Btn kind="bad" icon="delete-outline" label={t.flPaperRemove} onPress={() => { setAsking(open); setOpen(null); }} />}>
          {open.type === 'application/pdf' ? <Hint>{t.flPdf} {t.onWeb}</Hint> : <ServerPicture path={`/files/${open.id}`} resizeMode="contain" style={{ height: 420, width: '100%' }} fallback={<Hint>{t.loading}</Hint>} />}
        </Sheet>
      )}
      {asking && <Confirm title={`${t.flPaperRemove}: ${asking.title}`} text={t.flPaperGone} label={t.remove} work={() => api(`/files/${asking.id}`, { method: 'DELETE' })} onClose={() => setAsking(null)} onDone={got.reload} />}
      {adding && <AddPaper kind={kind} owner={owner} onClose={() => setAdding(false)} onDone={got.reload} />}
    </View>
  );
}

function AddPaper({ kind, owner, onClose, onDone }) {
  const t = useWords(), [title, setTitle] = useState(''), [until, setUntil] = useState(''), [from, setFrom] = useState(null);
  const fault = () => (!title.trim() ? 'flSayWhat' : until && !isDay(until) ? 'badDate' : '');
  const save = async () => {
    const q = new URLSearchParams({ title: title.trim(), ...(until && { until: String(endOfDay(until)) }) });
    if (!(await send(from ?? 'camera', `/files/${kind}/${owner}?${q}`, SIZE.paper))) throw Object.assign(new Error('none'), { key: 'flNoPicture' });
  };
  return (
    <FormSheet title={t.flAddPaper} lead={t.flPaperLead} label={t.flSendPaper} fault={fault} save={save} onClose={onClose} onDone={onDone}>
      <TextField label={t.flWhatPaper} value={title} onChangeText={setTitle} maxLength={80} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{USUAL[kind].map((k) => <Btn key={k} small kind={title === t[k] ? 'brand' : 'plain'} label={t[k]} onPress={() => setTitle(t[k])} />)}</View>
      <DateField label={`${t.flValidUntil} (${t.optional})`} value={until} onChangeText={setUntil} />
      <T w={600}>{t.flPhotoFrom}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind={from !== 'gallery' ? 'brand' : 'plain'} icon="camera" label={t.camera} onPress={() => setFrom('camera')} style={{ flex: 1 }} />
        <Btn small kind={from === 'gallery' ? 'brand' : 'plain'} icon="image-outline" label={t.gallery} onPress={() => setFrom('gallery')} style={{ flex: 1 }} />
      </View>
      <Hint size={14}>{t.flPaperHow}</Hint>
    </FormSheet>
  );
}
