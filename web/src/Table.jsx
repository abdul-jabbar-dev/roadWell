import { Fragment, useState } from 'react';

const PAGE = 50;

/**
 * One table for every list: search, sort by a heading, and cards on a phone.
 * columns: [{ key, label, value?(row) for sorting and search, cell?(row), className? }]
 * detail(row): more about a row, opened by clicking it. onRow(row): do this on a click instead.
 */
export default function Table({ rows, columns, rowKey, search, empty = 'Nothing here yet.', detail, onRow, onHover, tools, sort: firstSort }) {
  const [text, setText] = useState('');
  const [sort, setSort] = useState(firstSort ?? null); // { key, down }
  const [open, setOpen] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const valueOf = (c, r) => (c.value ? c.value(r) : r[c.key]);

  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let shown = !words.length ? rows : rows.filter((r) => {
    const all = columns.map((c) => valueOf(c, r) ?? '').join(' ').toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const by = sort && columns.find((c) => c.key === sort.key);
  if (by) {
    shown = [...shown].sort((a, b) => {
      const x = valueOf(by, a), y = valueOf(by, b);
      if (x == null || y == null) return (x == null) - (y == null); // blanks last
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * (sort.down ? -1 : 1);
    });
  }
  const click = onRow ?? (detail && ((r) => setOpen(open === rowKey(r) ? null : rowKey(r))));
  const press = (r) => (e) => { if (click && !e.target.closest('a, button, input, select, label')) click(r); };

  return (
    <div className="table-box">
      {(search || tools) && (
        <div className="table-bar">
          {search && <input type="search" placeholder={search} aria-label={search} value={text} onChange={(e) => { setText(e.target.value); setLimit(PAGE); }} />}
          {tools}
          <span className="muted small">{shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`}</span>
        </div>
      )}
      <div className="scroll">
        <table className="stack grid">
          <thead><tr>
            {columns.map((c) => (
              <th key={c.key} aria-sort={sort?.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}>
                {c.label && c.sortable !== false
                  ? <button className="sort" onClick={() => setSort({ key: c.key, down: sort?.key === c.key && !sort.down })}>{c.label}<i>{sort?.key === c.key ? (sort.down ? '▼' : '▲') : '↕'}</i></button>
                  : c.label}
              </th>
            ))}
            {detail && <th aria-label="Details" />}
          </tr></thead>
          <tbody>
            {shown.slice(0, limit).map((r) => {
              const k = rowKey(r), isOpen = open === k;
              return (
                <Fragment key={k}>
                  <tr className={`${click ? 'clickable' : ''}${isOpen ? ' open' : ''}`} onClick={press(r)} onMouseEnter={onHover && (() => onHover(r))} onMouseLeave={onHover && (() => onHover(null))}>
                    {columns.map((c) => <td key={c.key} data-label={c.label} className={c.className}><div className="cb">{c.cell ? c.cell(r) : valueOf(c, r) ?? '—'}</div></td>)}
                    {detail && <td className="more"><button className="ghost small" aria-expanded={isOpen} onClick={() => click(r)}>{isOpen ? 'Hide' : 'Details'}</button></td>}
                  </tr>
                  {isOpen && detail && <tr className="detail"><td colSpan={columns.length + 1}>{detail(r)}</td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="table-empty muted">{rows.length ? 'Nothing matches your search.' : empty}</p>}
      {shown.length > limit && <button className="ghost table-more" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</button>}
    </div>
  );
}

/** Text in a table that saves when you leave the box or press Enter. */
export function Cell({ value: saved, label, save, ...rest }) {
  const [value, setValue] = useState(saved ?? '');
  const commit = () => { if (value.trim() !== (saved ?? '')) save(value.trim()); };
  return <input className="cell" aria-label={label} value={value} onChange={(e) => setValue(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} {...rest} />;
}
