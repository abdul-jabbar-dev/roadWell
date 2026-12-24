// The list of goods in a parcel, counted three times: what was ordered (`qty`), what the driver found when loading (`loaded`),
// and what the receiver got (`received`). A count that differs stays open until the office has seen it.
// The questions of the browser are answered in transport.js and instant.js.
import { z } from 'zod';
import { all, get, run } from './db.js';
import { dropFiles } from './media.js';

export const UNITS = { piece: ['piece', 'pieces'], carton: ['carton', 'cartons'], sack: ['sack', 'sacks'], roll: ['roll', 'rolls'], dozen: ['dozen', 'dozen'], kg: ['kg', 'kg'] };
const MOST = 50; // lines
const round = (n) => Math.round(n * 10) / 10;
const many = z.number().max(100_000).transform(round);
/** `id`: a line that is there already. */
export const goodsField = z.array(z.object({ id: z.number().int().positive().optional(), name: z.string().trim().min(1).max(80), qty: many.refine((n) => n > 0, 'How many?'), unit: z.enum(Object.keys(UNITS)).default('piece') })).max(MOST);
/** Every line once, with the number that was counted. */
export const countField = z.array(z.object({ id: z.number().int().positive(), n: many.refine((n) => n >= 0) })).max(MOST);

/** The lines of these parcels: Map(parcel id -> lines). */
export async function goodsOf(ids) {
  const out = new Map(ids.map((id) => [id, []]));
  for (const i of ids.length ? await all(`SELECT * FROM parcel_items WHERE parcel_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ...ids) : []) out.get(i.parcel_id).push(i);
  return out;
}
export const goodsIn = async (id) => (await goodsOf([id])).get(id);
export const itemView = (i) => ({ id: i.id, name: i.name, qty: i.qty, unit: i.unit, loaded: i.loaded, received: i.received, photo: i.file_id ?? null });
/** '10 cartons Thread, 2 sacks Rice' */
export const listOf = (goods) => goods.map((g) => `${g.qty} ${UNITS[g.unit][g.qty === 1 ? 0 : 1]} ${g.name}`).join(', ');
/** What a parcel is called when only its list was written. */
export const titleOf = (goods) => { const t = goods.map((g) => g.name).join(', '); return t.length > 120 ? `${t.slice(0, 119)}…` : t; };

/** The list becomes this one. Lines that are named by their id keep their picture. False when an id is not of this parcel. */
export async function saveGoods(orgId, parcelId, list) {
  const old = await goodsIn(parcelId), kept = new Set(list.map((g) => g.id).filter(Boolean));
  if ([...kept].some((id) => !old.some((o) => o.id === id))) return false;
  const gone = old.filter((o) => !kept.has(o.id));
  for (const g of gone) await run('DELETE FROM parcel_items WHERE id = ?', g.id);
  for (const g of list) {
    if (g.id) await run('UPDATE parcel_items SET name = ?, qty = ?, unit = ? WHERE id = ?', g.name, g.qty, g.unit, g.id);
    else await run('INSERT INTO parcel_items (org_id,parcel_id,name,qty,unit) VALUES (?,?,?,?,?)', orgId, parcelId, g.name, g.qty, g.unit);
  }
  await dropFiles(gone.map((g) => g.file_id));
  return true;
}

const wanted = { loaded: (g) => g.qty, received: (g) => g.loaded ?? g.qty }; // each count is held against the one before
/** The lines with what was counted now, or null when it does not name every line once. `step`: 'loaded' or 'received'. */
export function counted(goods, list, step) {
  const by = new Map((list ?? []).map((c) => [c.id, c.n]));
  if (by.size !== goods.length || list.length !== goods.length || !goods.every((g) => by.has(g.id))) return null;
  return goods.map((g) => ({ ...g, [step]: by.get(g.id) }));
}
/** 'Thread 8 of 10 cartons, Rice 3 of 2 sacks', or '' when all is as it should be. */
export const offIn = (goods, step) => goods.filter((g) => g[step] != null && g[step] !== wanted[step](g)).map((g) => `${g.name} ${g[step]} of ${wanted[step](g)} ${UNITS[g.unit][wanted[step](g) === 1 ? 0 : 1]}`).join(', ');
export async function writeCount(goods, step) {
  for (const g of goods) await run(`UPDATE parcel_items SET ${step} = ? WHERE id = ?`, g[step], g.id);
}
/** Off its trip: whoever drives it next counts for themselves. */
export async function forgetCount(p) {
  if (p.loaded_at == null) return;
  await run('UPDATE parcel_items SET loaded = NULL, received = NULL WHERE parcel_id = ?', p.id);
  await run("UPDATE parcels SET loaded_at = NULL, load_note = '', load_file = NULL, differs = 0 WHERE id = ?", p.id);
  await dropFiles([p.load_file]);
}

/** The name and type of a picture that belongs to this parcel, or undefined. */
export async function pictureIn(p, fileId) {
  const its = [p.load_file, p.got_file].includes(fileId) || (await get('SELECT 1 AS x FROM parcel_items WHERE parcel_id = ? AND file_id = ?', p.id, fileId));
  return its ? get('SELECT name, type, size FROM files WHERE id = ?', fileId) : undefined;
}
export const picturesOf = async (p) => [p.load_file, p.got_file, ...(await goodsIn(p.id)).map((g) => g.file_id)];
const KEEP_MS = 90 * 86_400_000;
/** Pictures are not kept longer after the delivery than a complaint needs, because storage is limited. */
export async function forgetOldPictures() {
  const before = Date.now() - KEEP_MS;
  const old = await all(`SELECT f.id FROM files f WHERE f.kind = 'goods' AND f.created_at < ? AND NOT EXISTS (SELECT 1 FROM parcels p LEFT JOIN parcel_items i ON i.parcel_id = p.id
    WHERE p.org_id = f.org_id AND (p.status <> 'delivered' OR p.done_at > ?) AND (i.file_id = f.id OR p.load_file = f.id OR p.got_file = f.id)) LIMIT 5000`, before, before);
  await dropFiles(old.map((f) => f.id));
}
