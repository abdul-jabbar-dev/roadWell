// Who changed what. Written for the people of the office, so no phone numbers, e-mail addresses or passwords.
import { all, get, run } from './db.js';

const KEEP_MS = 180 * 86_400_000;
/** items: [kind, id, name] of everything the line is about. Never fails: what was done is done, also without its line. */
export async function note(user, branchId, text, ...items) {
  try {
    const { id } = await get('INSERT INTO activity (org_id,branch_id,user_id,user_name,text,at) VALUES (?,?,?,?,?,?) RETURNING id', user.orgId, branchId ?? null, user.id ?? null, user.name ?? 'Schedule', text.slice(0, 1000), Date.now());
    const rows = [...new Map(items.filter((x) => x && x[1] != null).map((x) => [`${x[0]}${x[1]}`, x])).values()];
    if (rows.length) await run(`INSERT INTO activity_items (activity_id,kind,item_id,name) VALUES ${rows.map(() => '(?,?,?,?)').join(',')}`, ...rows.flatMap(([kind, item, name]) => [id, kind, item, String(name ?? '')]));
  } catch (e) { console.error('[activity]', e.message); }
}
export const forgetActivity = () => run('DELETE FROM activity WHERE at < ?', Date.now() - KEEP_MS);

const day = (ms) => new Date(ms - 1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); // ends at midnight: the day before is the last one
const SHOW = { yes: (v) => (v ? 'yes' : 'no'), day: (v) => day(v), text: (v) => String(v) };
const NAMES = new Set(['routes', 'users', 'transport_types', 'vendors', 'branches', 'buses']);
/**
 * 'Name: A → B. Usual route: none → Uttara', or '' when nothing is different.
 * labels: column -> 'Label', or ['Label', how], where how is a table to look the name up in, 'yes', 'day' or 'hidden'.
 */
export async function diff(before, after, labels) {
  const out = [];
  for (const [k, l] of Object.entries(labels)) {
    const [label, how = 'text'] = [l].flat(), a = before[k] ?? null, b = after[k] === undefined ? a : after[k];
    if (how === 'yes' ? !a === !b : (a ?? '') === (b ?? '')) continue;
    if (how === 'hidden') { out.push(`${label} changed`); continue; }
    const show = async (v) => (how === 'yes' ? SHOW.yes(v) : v == null || v === '' ? 'none' : NAMES.has(how) ? (await get(`SELECT name FROM ${how} WHERE id = ?`, v))?.name ?? 'deleted' : SHOW[how](v));
    out.push(`${label}: ${await show(a)} → ${await show(b)}`);
  }
  return out.join('. ');
}

/** Newest first. `about`: {kind, id}; `before`: the last id of the page before. */
export async function activity(orgId, [scope, ...args], { kind, id, before, limit = 50 }) {
  const rows = await all(`SELECT a.* FROM activity a WHERE a.org_id = ?${scope}${before ? ' AND a.id < ?' : ''}${kind ? ' AND EXISTS (SELECT 1 FROM activity_items i WHERE i.activity_id = a.id AND i.kind = ? AND i.item_id = ?)' : ''} ORDER BY a.id DESC LIMIT ?`,
    orgId, ...args, ...(before ? [before] : []), ...(kind ? [kind, id] : []), limit);
  const items = rows.length ? await all(`SELECT * FROM activity_items WHERE activity_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.id)) : [];
  return rows.map((r) => ({ id: r.id, at: r.at, by: r.user_name, branchId: r.branch_id ?? null, text: r.text, items: items.filter((i) => i.activity_id === r.id).map((i) => ({ kind: i.kind, id: i.item_id, name: i.name })) }));
}
