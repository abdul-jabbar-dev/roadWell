// Who changed what, newest first: of everything (a report), or about one thing (under a parcel). Kept for half a year.
import { useCallback, useEffect, useState } from 'react';
import { Btn, Card, Empty, Hint, Row, T, Trouble, useWords } from '../../common/ui.jsx';
import { api } from '../../common/api.js';
import { troubleOf } from '../../common/words.js';
import { useLive } from '../live.js';
import { usePlace } from '../place.js';
import { Screen } from '../kit.jsx';
import { queryOf } from '../sums.js';
import '../words/ops.js';

const PAGE = 50;
/** `kind`, `id`: only the changes about this thing. */
export function ChangeList({ kind, id }) {
  const t = useWords(), place = usePlace(), version = useLive((s) => s.version), cargo = useLive((s) => s.cargo);
  const [rows, setRows] = useState(null), [more, setMore] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const branch = !kind && place.branch ? place.branch.id : undefined;
  const ask = useCallback((before) => api(`/admin/activity${queryOf({ kind, id, branch, before })}`), [kind, id, branch]);
  useEffect(() => {
    let mine = true;
    ask().then((l) => { if (mine) { setRows(Array.isArray(l) ? l : []); setMore(l?.length === PAGE); setError(''); } }, (e) => mine && setError(troubleOf(e)));
    return () => { mine = false; };
  }, [ask, version, cargo]);
  const older = async () => {
    setBusy(true);
    try { const l = await ask(rows.at(-1).id); setRows([...rows, ...l]); setMore(l.length === PAGE); } catch (e) { setError(troubleOf(e)); }
    setBusy(false);
  };
  if (!rows) return error ? <Trouble text={error} /> : <Hint>{t.loading}</Hint>;
  if (!rows.length) return <Card><Empty icon="history" title={t.opNoChanges} more={t.opKeptHalfYear} /></Card>;
  return (
    <>
      <Trouble text={error} />
      <Card style={{ padding: 0, gap: 0 }}>
        {rows.map((r, i) => {
          const about = (r.items ?? []).filter((x) => x.kind !== kind || x.id !== id).map((x) => x.name).filter(Boolean);
          return <Row key={r.id} first={!i} chevron={false} title={r.text} sub={[`${t.dayOf(r.at)} ${t.at(r.at)}`, r.by, about.join(', ')].filter(Boolean).join(' · ')} />;
        })}
      </Card>
      {more && <Btn small kind="plain" label={t.opOlder} busy={busy} onPress={older} />}
    </>
  );
}

export default function Changes() {
  const t = useWords(), [turn, setTurn] = useState(0);
  return (
    <Screen title={t.opChanges} refresh={() => setTurn((n) => n + 1)}>
      <T c="muted">{t.opChangesLead}</T>
      <ChangeList key={turn} />
    </Screen>
  );
}
