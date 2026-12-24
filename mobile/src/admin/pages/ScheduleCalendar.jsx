// Holidays and shifts, of the chosen branch or of the whole organization (Calendar.jsx on the web). Changing needs "branch".
// On a holiday no schedule makes a trip; a shift says when work or classes start.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Card, Empty, Hint, Row, Rows, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { plainDigits } from '../../common/words.js';
import { useGet } from '../live.js';
import { Confirm, DateField, FormSheet, Loading, Screen, TextField, TimeField, faultOf } from '../kit.jsx';
import { usePlace } from '../place.js';
import { clockOf, dayStartOf, minutesOf } from '../sums.js';
import '../words/routes.js';

const WHAT = {
  holidays: { title: 'rtHolidays', text: 'rtHolidaysMore', first: 'date', none: 'rtNoHolidays', example: 'rtHolidayHint', kind: 'date' },
  shifts: { title: 'rtShifts', text: 'rtShiftsMore', first: 'starts', none: 'rtNoShifts', example: 'rtShiftHint', kind: 'time' },
};

export default function ScheduleCalendar({ kind = 'holidays' }) {
  const t = useWords(), place = usePlace(), w = WHAT[kind] ?? WHAT.holidays, got = useGet('/admin/planning');
  const branch = place.branch?.id ?? (place.company ? null : place.home), [add, setAdd] = useState(false), [drop, setDrop] = useState(null);
  const items = useMemo(() => (Array.isArray(got.data?.[kind]) ? got.data[kind] : []).filter((x) => x.branchId == null || x.branchId === branch), [got.data, kind, branch]);
  const shown = (x) => (kind === 'holidays' ? t.date(dayStartOf(x.date) + 12 * 3_600_000) : x.starts);
  const edit = place.can('branch');
  return (
    <Screen title={t[w.title]} refresh={got.reload}>
      <Hint>{t[w.text]}</Hint>
      {edit && <View><Btn small icon="plus" label={t.add} onPress={() => setAdd(true)} /></View>}
      <Loading got={got}>
        {!items.length ? <Card><Empty icon="calendar-clock" title={t[w.none]} /></Card> : (
          <Rows>{items.map((x, i) => { const mine = edit && x.branchId === branch; return <Row key={x.id} first={!i} title={x.name} sub={`${shown(x)}${branch && x.branchId == null ? ` · ${t.wholeOrg}` : ''}`} right={mine ? t.remove : undefined} chevron={false} onPress={mine ? () => setDrop(x) : undefined} />; })}</Rows>
        )}
      </Loading>
      {add && <AddOne kind={kind} w={w} branch={branch} onClose={() => setAdd(false)} onDone={got.reload} />}
      {drop && <Confirm title={`${t.remove}: ${drop.name}?`} text={t.removeSure} label={t.remove} work={() => api(`/admin/${kind}/${drop.id}`, { method: 'DELETE' })} onClose={() => setDrop(null)} onDone={got.reload} />}
    </Screen>
  );
}

function AddOne({ kind, w, branch, onClose, onDone }) {
  const t = useWords(), [name, setName] = useState(''), [first, setFirst] = useState('');
  const Field = w.kind === 'date' ? DateField : TimeField;
  const value = () => (w.kind === 'time' ? clockOf(minutesOf(first)) : plainDigits(first.trim()));
  return (
    <FormSheet title={t[w.title]} label={t.add} onClose={onClose} onDone={onDone} fault={() => faultOf([['text', name, true], [w.kind, first, true]])}
      save={() => api(`/admin/${kind}`, { method: 'POST', body: { [w.first]: value(), name: name.trim(), branch_id: branch } })}>
      <TextField label={t.name} value={name} onChangeText={setName} maxLength={60} placeholder={t[w.example]} />
      <Field label={w.kind === 'date' ? t.dateWord : t.rtStartsAt} value={first} onChangeText={setFirst} />
    </FormSheet>
  );
}
