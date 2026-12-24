// Parts that the company pages share: the code to join, holidays and shifts, "you may not", and a toggle that saves itself.
import { useState } from 'react';
import { Share, View } from 'react-native';
import { Btn, Card, Empty, Head, Hint, Icon, Row, Rows, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { refreshAll, useGet } from '../live.js';
import { usePlace } from '../place.js';
import { Confirm, Loading, Screen, TextField, Toggle, useAct, DateField, TimeField } from '../kit.jsx';
import { dayKey, dayStartOf, isDay, minutesOf } from '../sums.js';
import { hhmm } from './company.sums.js';
import '../words/company.js';

/** Changes the organization, then every screen asks again (the name, the money pages and /me follow it). */
export async function patchOrg(body) {
  await api('/admin/org', { method: 'PATCH', body });
  await refreshAll().catch(() => {});
}
/** A fault that is one of our words: the kit shows it in the chosen language. */
export const keyed = (key) => Object.assign(new Error(key), { key });

/** A page this person may not open: it says so, and nothing else is asked of the server. */
export function NotHere({ title }) {
  const t = useWords();
  return <Screen title={title}><Card><Empty icon="lock-outline" title={t.notAllowed} more={t.coAskCompany} /></Card></Screen>;
}

/** On or off, saved at once. `save(on)` sends it; its fault shows under it. */
export function SavedToggle({ label, sub, value, save }) {
  const act = useAct();
  return <View style={{ gap: 6 }}><Toggle label={label} sub={sub} value={value} disabled={act.busy} onChange={(on) => act.run(() => save(on))} /><Trouble text={act.error} /></View>;
}

/** A code to join, which can be shared, and replaced when it is in the wrong hands. `onNew` makes a new one (throws on a fault). */
export function JoinCode({ code, who, onNew }) {
  const t = useWords(), [ask, setAsk] = useState(false);
  if (!code) return null;
  return (
    <Card>
      <Head>{t.coJoinCode}</Head>
      <Hint>{who}</Hint>
      <T size={30} w={800} selectable accessibilityLabel={`${t.coJoinCode}: ${code}`} style={{ letterSpacing: 2 }}>{code}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn small kind="plain" icon="share-variant" label={t.coShare} style={{ flex: 1 }} onPress={() => Share.share({ message: code }).catch(() => {})} />
        {onNew && <Btn small kind="plain" icon="refresh" label={t.coNewCode} style={{ flex: 1 }} onPress={() => setAsk(true)} />}
      </View>
      {ask && <Confirm title={t.coNewCodeSure} text={t.coNewCodeMore} label={t.coNewCode} kind="go" work={onNew} onClose={() => setAsk(false)} />}
    </Card>
  );
}

const WHAT = {
  holidays: { title: 'coHolidays', text: 'coHolidaysText', first: 'date', label: 'dateWord', none: 'coNoHoliday', example: 'coHolidayExample' },
  shifts: { title: 'coShifts', text: 'coShiftsText', first: 'starts', label: 'coStartsAt', none: 'coNoShift', example: 'coShiftExample' },
};
const NOON = 12 * 3_600_000;
/**
 * Holidays or shifts (of times of work or class) of one branch, or of the whole organization (`branch` null).
 * A branch also sees those of the whole organization, and changes only its own.
 */
export function Calendar({ kind, branch = null }) {
  const t = useWords(), w = WHAT[kind], place = usePlace(), got = useGet('/admin/planning'), act = useAct();
  const [first, setFirst] = useState(''), [name, setName] = useState(''), [ask, setAsk] = useState(null);
  const items = (got.data?.[kind] ?? []).filter((x) => x.branchId == null || x.branchId === branch);
  const edit = place.can('branch');
  const shown = (x) => (kind === 'holidays' ? t.date(dayStartOf(x.date) + NOON) : t.at(dayStartOf(dayKey()) + (minutesOf(x.starts) ?? 0) * 60_000));
  const add = () => act.run(async () => {
    const value = kind === 'holidays' ? first.trim() : hhmm(minutesOf(first));
    const fault = !name.trim() ? 'required' : kind === 'holidays' ? (!isDay(value) ? 'badDate' : value < dayKey() ? 'coPastDay' : '') : value == null ? 'badTime' : '';
    if (fault) throw keyed(fault);
    await api(`/admin/${kind}`, { method: 'POST', body: { [w.first]: value, name: name.trim(), branch_id: branch } });
    setFirst(''); setName(''); got.reload();
  });
  return (
    <View style={{ gap: 10 }}>
      <Head>{t[w.title]}</Head>
      <Hint>{t[w.text]}</Hint>
      <Loading got={got}>
        {items.length ? (
          <Rows>{items.map((x, i) => (
            <Row key={x.id} first={!i} title={x.name} sub={[shown(x), branch != null && x.branchId == null ? t.wholeOrg : null].filter(Boolean).join(' · ')}
              right={edit && x.branchId === branch ? <Btn small kind="quiet" icon="delete-outline" accessibilityLabel={`${t.remove}: ${x.name}`} onPress={() => setAsk(x)} /> : null} chevron={false} />
          ))}</Rows>
        ) : <Hint>{t[w.none]}</Hint>}
      </Loading>
      {edit && (
        <Card>
          <TextField label={t.name} value={name} onChangeText={setName} placeholder={t[w.example]} maxLength={60} />
          {kind === 'holidays' ? <DateField label={t[w.label]} value={first} onChangeText={setFirst} /> : <TimeField label={t[w.label]} value={first} onChangeText={setFirst} />}
          <Trouble text={act.error} />
          <Btn small icon="plus" label={t.add} busy={act.busy} onPress={add} />
        </Card>
      )}
      {ask && <Confirm title={`${t.remove}: ${ask.name}`} text={t.removeSure} label={t.remove} work={async () => { await api(`/admin/${kind}/${ask.id}`, { method: 'DELETE' }); got.reload(); }} onClose={() => setAsk(null)} />}
    </View>
  );
}
/** Holidays or shifts as a page of its own. */
export function CalendarPage({ kind, branch = null, title }) {
  const t = useWords();
  return <Screen title={title ?? t[WHAT[kind].title]}><Calendar kind={kind} branch={branch} /></Screen>;
}

/** A line that only tells something, with a small picture. */
export const Note = ({ icon = 'information-outline', children }) => (
  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><Icon name={icon} c="muted" /><Hint style={{ flex: 1 }}>{children}</Hint></View>
);
