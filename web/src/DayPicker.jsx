export const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
export const shiftDay = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return dayOf(d); };
/** A thing that is valid until this day counts to its end, so the next midnight is stored; and back. */
export const endOfDay = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + 1).getTime(); };
export const lastDayOf = (until) => (until == null ? '' : dayOf(until - 1));
export const dayTitle = (day) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Choose a day: step, tap one of the days around it, or use the calendar. `max`: the last day allowed. */
export default function DayPicker({ day, onChange, max }) {
  const today = dayOf(Date.now());
  const last = max ?? shiftDay(today, 1);
  const end = [last, shiftDay(day, 3)].sort()[0];
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(end, i - 6));
  const name = (d) => (d === today ? 'Today' : d === shiftDay(today, 1) ? 'Tomorrow' : d === shiftDay(today, -1) ? 'Yesterday' : new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' }));
  return (
    <div className="days no-print" role="group" aria-label="Day">
      <button className="ghost" aria-label="Day before" onClick={() => onChange(shiftDay(day, -1))}>‹</button>
      <div className="day-strip">
        {days.map((d) => (
          <button key={d} className={d === day ? 'day on' : 'day'} aria-pressed={d === day} onClick={() => onChange(d)}>
            <span>{name(d)}</span><strong>{new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</strong>
          </button>
        ))}
      </div>
      <button className="ghost" aria-label="Day after" disabled={day >= last} onClick={() => onChange(shiftDay(day, 1))}>›</button>
      <input type="date" aria-label="Choose a date" value={day} max={last} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </div>
  );
}
