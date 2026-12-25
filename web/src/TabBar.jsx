import Icon from './icons.jsx';

/** The few pages a role opens all day, one press away: under the thumb on a phone, in the top bar on a wider screen. `pages`: [id, icon, label]. */
export default function TabBar({ pages, current, go, className = '', children }) {
  return (
    <nav className={`tabbar ${className}`} aria-label="Main pages">
      {pages.map(([id, icon, label]) => <button key={id} aria-current={current === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={icon} size={20} /><span>{label}</span></button>)}
      {children}
    </nav>
  );
}
