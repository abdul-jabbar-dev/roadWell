// The kinds of vehicle of the organization: what a type carries decides what its trips ask for. A company admin adds and
// changes them; everyone else sees them. As web/src/Types.jsx.
import { useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Choice, Empty, Hint, Pill, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { useLive } from '../live.js';
import { Confirm, FormSheet, Loading, NumberField, Screen, TextField, Toggle, useAct } from '../kit.jsx';
import { typeBody } from './fleet.sums.js';
import { useCapacity, useFleet } from './FleetData.jsx';
import '../words/fleet.js';

const CATEGORY = { passenger: ['plan', 'flCatPassenger'], parcel: ['warn', 'flCatParcel'], mixed: ['done', 'flCatMixed'] };
const ABOUT = [['passenger', 'flAboutPassenger', ['flUsesSeatMap', 'flUsesAboard', 'flUsesWhere']], ['parcel', 'flAboutParcel', ['flUsesParcels', 'flUsesWho', 'flUsesOtp', 'flUsesCod', 'flUsesLimit']], ['mixed', 'flAboutMixed', ['flUsesBoth', 'flUsesApart']]];

export default function FleetTypes() {
  const t = useWords(), d = useFleet(), company = d.place.company, costs = !!useLive((s) => s.me)?.org?.costs, cap = useCapacity(), act = useAct();
  const [edit, setEdit] = useState(null), [asking, setAsking] = useState(null), [about, setAbout] = useState(false);
  const types = d.types, count = (id) => d.list.filter((b) => b.typeId === id).length;
  const uses = (x) => x.needs.filter((n) => costs || n !== 'cod').map((n) => (n === 'seats' ? t.flNeedSeats : t.flNeedCod)).join(', ') || t.flCountOnly;
  return (
    <Screen title={t.flTypes} refresh={d.reload}>
      <Hint>{t.flTypesSub}</Hint>
      <Btn small kind="plain" icon="information-outline" label={about ? t.hide : t.flWhatTypes} onPress={() => setAbout(!about)} />
      {about && ABOUT.map(([k, more, list]) => (
        <Card key={k}><View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Pill tone={CATEGORY[k][0]}>{t[CATEGORY[k][1]]}</Pill><Hint style={{ flex: 1 }}>{t[more]}</Hint></View>{list.filter((w) => costs || w !== 'flUsesCod').map((w) => <T key={w} size={15}>• {t[w]}</T>)}</Card>
      ))}
      {company && <Btn icon="plus" label={t.flAddType} onPress={() => setEdit({})} />}
      <Trouble text={act.error} />
      <Loading got={d.typesGot}>
        {!types.length ? (
          <Card>
            <Empty icon="bus-side" title={t.flNoTypes} more={company ? t.flNoTypesMore : t.flNoTypesAsk} />
            {company && <Btn kind="brand" label={t.flUsualTypes} busy={act.busy} onPress={() => act.run(async () => { await api('/admin/types/usual', { method: 'POST' }); d.reload(); })} />}
          </Card>
        ) : (
          <Rows>{types.map((x, i) => (
            <Row key={x.id} first={!i} title={x.name} sub={[cap(x), `${t.n(count(x.id))} ${t.flVehicles}`, uses(x)].filter(Boolean).join(' · ')} onPress={company ? () => setEdit(x) : undefined}
              right={<View style={{ alignItems: 'flex-end', gap: 4 }}><Pill tone={CATEGORY[x.category]?.[0] ?? 'done'}>{t[CATEGORY[x.category]?.[1]] ?? x.category}</Pill>{x.status !== 'active' && <Pill tone="done">{t.flDraft}</Pill>}</View>} />
          ))}</Rows>
        )}
      </Loading>
      <Hint size={14}>{t.flAllTypes}</Hint>
      {edit && <TypeForm type={edit} costs={costs} onClose={() => setEdit(null)} onDone={d.reload} onDelete={() => { setAsking(edit); setEdit(null); }} />}
      {asking && <Confirm title={`${t.flRemoveType}: ${asking.name}`} text={t.removeSure} label={t.remove} work={() => api(`/admin/types/${asking.id}`, { method: 'DELETE' })} onClose={() => setAsking(null)} onDone={d.reload} />}
    </Screen>
  );
}

function TypeForm({ type, costs, onClose, onDone, onDelete }) {
  const t = useWords();
  const [f, setF] = useState({ name: type.name ?? '', category: type.category ?? 'passenger', seats: type.seats ?? '', load: type.loadKg ?? '', needs: type.needs ?? ['seats'], status: type.status ?? 'active' });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v })), people = f.category !== 'parcel', parcels = f.category !== 'passenger';
  const has = (n) => f.needs.includes(n), flip = (n) => (v) => set('needs')(v ? [...f.needs, n] : f.needs.filter((x) => x !== n));
  const made = typeBody(f, costs);
  return (
    <FormSheet title={type.id ? `${t.edit}: ${type.name}` : t.flAddType} lead={type.id ? t.flTypeKeeps : t.flTypeLead} fault={() => made.fault ?? ''}
      save={() => api(type.id ? `/admin/types/${type.id}` : '/admin/types', { method: type.id ? 'PATCH' : 'POST', body: made.body })} onClose={onClose} onDone={onDone}>
      <TextField label={t.name} placeholder={t.flTypeEg} value={f.name} onChangeText={set('name')} maxLength={60} />
      <T w={600}>{t.flCarries}</T>
      <Choice value={f.category} onChange={set('category')} options={[['passenger', t.flCatPassenger], ['parcel', t.flCatParcel], ['mixed', t.flBoth]]} />
      {people && <NumberField label={t.flSeatsFor} value={f.seats} onChangeText={set('seats')} />}
      {parcels && <NumberField label={t.flMostKg} value={f.load} onChangeText={set('load')} />}
      {people && <Toggle label={t.flNeedSeats} sub={t.flNeedSeatsMore} value={has('seats')} onChange={flip('seats')} />}
      {parcels && costs && <Toggle label={t.flNeedCod} sub={t.flNeedCodMore} value={has('cod')} onChange={flip('cod')} />}
      <Toggle label={t.flKeepDraft} sub={t.flKeepDraftMore} value={f.status === 'draft'} onChange={(v) => set('status')(v ? 'draft' : 'active')} />
      {type.id && <Btn small kind="bad" icon="delete-outline" label={t.flRemoveType} onPress={onDelete} />}
    </FormSheet>
  );
}
