import { Fragment, useState } from 'react';
import { usePhone } from './usePhone.js';

const PAGE = 50;

/**
 * One table for every list: search, sort by a heading, and short rows on a phone.
 * columns: [{ key, label, value?(row) for sorting and search, cell?(row), className?, short?(row), wide? }]
 *   short: how a phone says it in the closed row; the full cell comes in the opened one. wide: a phone leaves it out there, because something else says it.
 * detail(row): more about a row, opened by clicking it. onRow(row): do this on a click instead.
 * filters: tools that make the list shorter; a phone keeps them behind one button. filtered: one of them is on.
 * first(row): a number; rows with a higher one stay on top, however the list is sorted.
 * phone: what a row says on a phone before it is pressed, see PhoneRow. rowLabel: the name of onRow on its button there, or a function of the row.
 */
export default function Table({ rows, columns, rowKey, search, empty = 'Nothing here yet.', detail, onRow, onHover, tools, filters, filtered, sort: firstSort, first, phone = {}, rowLabel }) {
  const small = usePhone();
  const [filtering, setFiltering] = useState(false);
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
  if (first) shown = shown.toSorted((a, b) => first(b) - first(a));
  const click = onRow ?? (detail && ((r) => setOpen(open === rowKey(r) ? null : rowKey(r))));
  const press = (r) => (e) => { if (click && !e.target.closest('a, button, input, select, label')) click(r); };

  return (
    <div className="table-box">
      {(search || tools || filters) && (
        <div className="table-bar">
          {search && <input type="search" placeholder={small ? 'Search' : search} aria-label={search} value={text} onChange={(e) => { setText(e.target.value); setLimit(PAGE); }} />}
          {small && filters && <button className={`ghost filter-button${filtered ? ' on' : ''}`} aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>Filter</button>}
          {tools}
          {filters && (small ? filtering && <div className="filter-row">{filters}</div> : filters)}
          {(!small || shown.length !== rows.length) && <span className="muted small">{shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`}</span>}
        </div>
      )}
      {small ? (
        <ul className="items">
          {shown.slice(0, limit).map((r) => { const k = rowKey(r); return <PhoneRow key={k} row={r} columns={columns} valueOf={valueOf} phone={phone} detail={detail} onRow={rowLabel && onRow} rowLabel={rowLabel} open={open === k} onToggle={() => setOpen(open === k ? null : k)} />; })}
        </ul>
      ) : <div className="scroll">
        <table className="grid">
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
                    {columns.map((c) => <td key={c.key} className={c.className}><div className="cb">{c.cell ? c.cell(r) : valueOf(c, r) ?? '—'}</div></td>)}
                    {detail && <td className="more"><button className="ghost small" aria-expanded={isOpen} onClick={() => click(r)}>{isOpen ? 'Hide' : 'Details'}</button></td>}
                  </tr>
                  {isOpen && detail && <tr className="detail"><td colSpan={columns.length + 1}>{detail(r)}</td></tr>}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>}
      {!shown.length && <p className="table-empty muted">{rows.length ? 'Nothing matches your search.' : empty}</p>}
      {shown.length > limit && <button className="ghost table-more" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</button>}
    </div>
  );
}

const blank = (x) => x == null || x === false || x === '' || x === '—';

/**
 * A row on a phone: what matters in two lines, and the rest when it is pressed.
 * phone: { title, end, line: [], pic, acts }. Each is the key of a column, or a function of the row. What a column says in full here is not told again below.
 * They stand in a button, so nothing in them can be pressed; `acts` are extra buttons for the opened row. Without a heading, a column is buttons too.
 */
function PhoneRow({ row, columns, valueOf, phone, detail, onRow, rowLabel, open, onToggle }) {
  const show = (c) => (c.cell ? c.cell(row) : valueOf(c, row));
  const named = columns.filter((c) => c.label), { title = named[0]?.key, end, line = named.filter((c) => ![title, end].includes(c.key)).slice(0, 2).map((c) => c.key), pic, acts } = phone;
  const part = (p) => { const c = columns.find((x) => x.key === p), x = typeof p === 'function' ? p(row) : c ? (c.short ? c.short(row) : show(c)) : null; return blank(x) ? null : x; };
  const told = [title, end, ...line], says = line.map(part).filter((x) => x != null), last = part(end);
  const facts = named.filter((c) => !c.wide && (c.short || !told.includes(c.key))).map((c) => [c, show(c)]).filter(([, x]) => !blank(x));
  const does = [acts?.(row), ...columns.filter((c) => !c.label).map(show)].filter((x) => !blank(x));
  const more = facts.length > 0 || does.length > 0 || detail || onRow;
  const head = <>
    {pic && <span className="item-pic">{pic(row)}</span>}
    <span className="item-text"><strong>{part(title) ?? '—'}</strong>{says.length > 0 && <small>{says.map((x, i) => <Fragment key={i}>{i > 0 && ' · '}{x}</Fragment>)}</small>}</span>
    {last != null && <span className="item-end">{last}</span>}
  </>;
  return (
    <li className={open ? 'open' : undefined}>
      {more ? <button type="button" className="item" aria-expanded={open} onClick={onToggle}>{head}<i className="chevron" aria-hidden="true" /></button> : <div className="item">{head}</div>}
      {open && more && (
        <div className="item-more">
          {facts.length > 0 && <dl>{facts.map(([c, x]) => <div key={c.key}><dt>{c.label}</dt><dd>{x}</dd></div>)}</dl>}
          {detail && <div className="item-detail">{detail(row)}</div>}
          {(does.length > 0 || onRow) && <div className="item-acts">{onRow && <button className="ghost small" onClick={() => onRow(row)}>{typeof rowLabel === 'function' ? rowLabel(row) : rowLabel}</button>}{does.map((x, i) => <Fragment key={i}>{x}</Fragment>)}</div>}
        </div>
      )}
    </li>
  );
}

/** Text in a table that saves when you leave the box or press Enter. */
export function Cell({ value: saved, label, save, ...rest }) {
  const [value, setValue] = useState(saved ?? '');
  const commit = () => { if (value.trim() !== (saved ?? '')) save(value.trim()); };
  return <input className="cell" aria-label={label} value={value} onChange={(e) => setValue(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} {...rest} />;
}
