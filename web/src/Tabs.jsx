import { useEffect, useRef } from 'react';

/** For a row that is wider than a phone: brings the open one into sight, without moving the page. */
export function useOpenInSight(at) {
  const ref = useRef(null);
  useEffect(() => {
    const row = ref.current, one = row?.querySelector('[aria-current]');
    if (one) row.scrollLeft += one.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - one.offsetWidth) / 2;
  }, [at]);
  return ref;
}

/** Pages of one screen, side by side. */
export default function Tabs({ tabs, at, onChange, label }) {
  const ref = useOpenInSight(at);
  return <nav ref={ref} className="tabs no-print" aria-label={label}>{tabs.map(([id, text]) => <button key={id} aria-current={at === id ? 'page' : undefined} onClick={() => onChange(id)}>{text}</button>)}</nav>;
}
