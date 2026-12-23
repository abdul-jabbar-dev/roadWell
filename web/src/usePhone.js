import { useSyncExternalStore } from 'react';

const small = window.matchMedia('(max-width: 760px)'); // the same width as in styles.css
const listen = (tell) => { small.addEventListener('change', tell); return () => small.removeEventListener('change', tell); };

/** Whether the screen is as narrow as a phone's, also after it is turned. */
export const usePhone = () => useSyncExternalStore(listen, () => small.matches);
