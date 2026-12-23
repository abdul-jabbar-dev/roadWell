/** Pages of one screen, side by side. */
export default function Tabs({ tabs, at, onChange, label }) {
  return <nav className="tabs no-print" aria-label={label}>{tabs.map(([id, text]) => <button key={id} aria-current={at === id ? 'page' : undefined} onClick={() => onChange(id)}>{text}</button>)}</nav>;
}
