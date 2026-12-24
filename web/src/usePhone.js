import { useSyncExternalStore } from 'react';

const narrow = window.matchMedia('(max-width: 760px)');
const small = window.matchMedia('(max-width: 760px), (max-width: 1000px) and (max-height: 500px) and (pointer: coarse)'); // the same words as in styles.css
const watch = (query) => {
  const listen = (tell) => { query.addEventListener('change', tell); return () => query.removeEventListener('change', tell); };
  return () => useSyncExternalStore(listen, () => query.matches);
};

/** Whether this is a phone, held upright or sideways. */
export const usePhone = watch(small);
export const isPhone = () => small.matches;
/** Whether the screen is as narrow as an upright phone's. The driver's page has room for its map beside it when the phone is turned. */
export const useNarrow = watch(narrow);
