/** How much of a trip is driven, as a ring that fills. Dotted: ready, not started. Whole, with a tick: arrived. Empty: over before the last stop. `share`: 0 to 1, null when nobody knows. */
export default function Ring({ share, ready, arrived, over }) {
  const done = arrived ? 1 : ready ? 0 : share ?? 0;
  const label = arrived ? 'Arrived' : over ? 'Ended before the last stop' : ready ? 'Ready, not started' : share == null ? 'On the way' : `${Math.round(share * 100)}% of the way`;
  return (
    <svg className={`ring${ready ? ' ready' : ''}`} viewBox="0 0 36 36" width="34" height="34" role="img" aria-label={label}>
      <title>{label}</title>
      <circle cx="18" cy="18" r="15" />
      {done > 0 && <circle className="ring-done" cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${done * 100} 100`} transform="rotate(-90 18 18)" />}
      {arrived && <path d="M12 18.5l4 4 8-9" />}
    </svg>
  );
}
