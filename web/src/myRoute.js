import { useSyncExternalStore } from 'react';

// The route a rider follows. Kept on this device and shared by the map and the dashboard.
const KEY = 'routewell.myRoute';
const listeners = new Set();
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const read = () => Number(localStorage.getItem(KEY)) || null;
const write = (id) => {
  id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
};
export const followRoute = write;
export const useMyRoute = () => [useSyncExternalStore(subscribe, read), write];
