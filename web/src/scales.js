/** Fixed map scales. "web" is a Leaflet zoom level; a bigger number is closer. */
export const SCALES = {
  street: { label: 'Street', web: 17 },
  road: { label: 'Road', web: 16 },
  area: { label: 'Area', web: 14 },
  city: { label: 'City', web: 12 },
};
export const DEFAULT_SCALE = 'road';
const KEY = 'map-scale';
export function savedScale() {
  try { const key = localStorage.getItem(KEY); return SCALES[key] ? key : DEFAULT_SCALE; } catch { return DEFAULT_SCALE; }
}
export function saveScale(key) {
  try { localStorage.setItem(KEY, key); } catch { /* private window: keep it for this visit */ }
}
