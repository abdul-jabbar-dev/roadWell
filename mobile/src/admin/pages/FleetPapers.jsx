// What ends: papers of vehicles and drivers, services, and driver access. What ended or ends soon comes first, with what can be
// done at once: block or allow trips, call the driver, thirty days more. As web/src/Fleet.jsx Compliance.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Btn, Choice, Hint, Pill, Row, Sheet, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { dial } from '../../common/trips.jsx';
import { useGet } from '../live.js';
import { useNav } from '../nav.jsx';
import { usePlace } from '../place.js';
import { List, Loading, Screen, SearchBox, Stats, useAct, useSearch } from '../kit.jsx';
import { DAY, endCounts, thirtyMore } from './fleet.sums.js';
import { EndPill } from './FleetData.jsx';
import FleetBus from './FleetBus.jsx';
import PersonPage from './PersonPage.jsx';
import '../words/fleet.js';

const TITLE = { Service: 'flService', 'Driver access': 'flAccess' }; // the server's own titles of these two

export default function FleetPapers() {
  const t = useWords(), place = usePlace(), nav = useNav(), got = useGet('/admin/compliance'), [all, setAll] = useState(false), [open, setOpen] = useState(null), act = useAct();
  const items = useMemo(() => (Array.isArray(got.data) ? got.data : []).filter((x) => place.inPlace(x.branchId ?? null)), [got.data, place.id]); // eslint-disable-line
  const now = Date.now(), c = endCounts(items, now);
  const [q, setQ, shown] = useSearch(all ? items : items.filter((x) => x.until <= now + 30 * DAY), (x) => [x.title, x.name]);
  const run = (path, body) => act.run(async () => { await api(path, { method: 'PATCH', body }); setOpen(null); got.reload(); });
  const title = (x) => (TITLE[x.title] ? t[TITLE[x.title]] : x.title);
  return (
    <Screen title={t.flCompliance} refresh={got.reload}>
      <Hint>{t.flComplianceSub}</Hint>
      <Loading got={got}>
        <Stats items={[[t.flEnded, t.n(c.ended)], [t.flWithin7, t.n(c.week)], [t.flLonger, t.n(c.later)]]} />
        <Choice value={all} onChange={setAll} options={[[false, t.flWithin30], [true, t.all]]} />
        {items.length > 8 && <SearchBox value={q} onChange={setQ} label={t.flFindPaper} />}
        <List items={shown} max={60} empty={all ? t.nothingYet : t.flNothingEnds} row={(x, first) => (
          <Row key={x.key} first={first} title={title(x)} sub={[x.name, `${t.flLastDayIs} ${t.date(x.until - 1)}`, x.blocked && t.flBlocked].filter(Boolean).join(' · ')} right={<EndPill until={x.until} />} onPress={() => { act.setError(''); setOpen(x); }} />
        )} />
      </Loading>
      <Hint size={14}>{t.flComplianceHow}</Hint>
      {open && (
        <Sheet title={title(open)} lead={`${open.name} · ${t.flLastDayIs} ${t.date(open.until - 1)}`} busy={act.busy} onClose={() => setOpen(null)}>
          <View style={{ flexDirection: 'row' }}><EndPill until={open.until} />{open.blocked ? <Pill tone="done">{t.flBlocked}</Pill> : null}</View>
          {'blocked' in open && (open.blocked || open.until <= now + 7 * DAY) && <Btn kind={open.blocked ? 'go' : 'stop'} label={open.blocked ? t.flAllowTrips : t.flBlockTrips} busy={act.busy} onPress={() => run(`/admin/buses/${open.id}`, { blocked: !open.blocked })} />}
          {open.kind === 'access' && <Btn kind="plain" icon="plus" label={t.flThirtyMore} busy={act.busy} onPress={() => run(`/admin/users/${open.id}`, { access_until: thirtyMore(open.until) })} />}
          {open.phone ? <Btn kind="plain" icon="phone" label={`${t.call} ${open.phone}`} onPress={() => dial(open.phone)} /> : null}
          {(open.kind === 'bus' || open.kind === 'service') && <Btn kind="plain" icon="bus-side" label={t.flOpenBus} onPress={() => { setOpen(null); nav.push(FleetBus, { id: open.id }); }} />}
          {(open.kind === 'person' || open.kind === 'access') && place.can('people') && <Btn kind="plain" icon="account" label={t.flOpenPerson} onPress={() => { setOpen(null); nav.push(PersonPage, { id: open.id }); }} />}
          <Trouble text={act.error} />
        </Sheet>
      )}
    </Screen>
  );
}
