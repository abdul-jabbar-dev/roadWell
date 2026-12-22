import * as SecureStore from 'expo-secure-store';

/** Fixed map scales, in the order the button goes through them. A bigger zoom is closer. */
export const SCALES = {
  road: { label: 'Road', zoom: 16.5 },
  area: { label: 'Area', zoom: 14.5 },
  city: { label: 'City', zoom: 12.5 },
  street: { label: 'Street', zoom: 17.5 },
};
const KEY = 'map-scale';
export function savedScale() {
  try { const key = SecureStore.getItem(KEY); return SCALES[key] ? key : 'road'; } catch { return 'road'; }
}
export const saveScale = (key) => SecureStore.setItem(KEY, key);
