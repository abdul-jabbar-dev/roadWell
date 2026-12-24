// What the schedule has for this driver in the coming week. It becomes a trip half an hour before it leaves.
import { useState } from 'react';
import { useGet } from './useGet.js';
import { dayIn, timeIn, awayIn } from './driverWords.js';
import { numberIn } from './guestWords.js';

const FIRST = 2;
/** `busy`: there is a trip now, so only the one after it, in one line. */
export default function DriverNext({ t, lang, lines, busy }) {
  const { data } = useGet('/driver/next?days=7', 300_000);
  const [all, setAll] = useState(false);
  if (!data || (busy && !data.length)) return null;
  const name = (r) => lines.find((l) => l.id === r.routeId)?.name ?? r.name, [next, ...rest] = data;
  if (busy) return <p className="after-this">{t.afterThis}: <strong>{dayIn(t, lang, next.from)}, {timeIn(lang, next.from)}</strong> {name(next)}</p>;
  if (!next) return <section className="up-next"><h3>{t.upNext}</h3><p className="go-hint">{t.noNext}</p></section>;
  return (
    <section className="up-next">
      <h3>{t.upNext}</h3>
      <div className="next-one">
        <span>{dayIn(t, lang, next.from)}<em>{awayIn(t, lang, next.from - Date.now())}</em></span>
        <strong>{timeIn(lang, next.from)}</strong>
        <b>{name(next)}</b>{next.busName && <span>{next.busName}</span>}
      </div>
      {rest.length > 0 && <ol>{(all ? rest : rest.slice(0, FIRST)).map((r) => (
        <li key={r.from}><time><b>{timeIn(lang, r.from)}</b><small>{dayIn(t, lang, r.from)}</small></time><div><strong>{name(r)}</strong>{r.busName !== next.busName && <span>{r.busName}</span>}</div></li>
      ))}</ol>}
      {rest.length > FIRST && !all && <button className="go-button plain small" onClick={() => setAll(true)}>{t.seeAll} ({numberIn(lang, data.length)})</button>}
    </section>
  );
}
