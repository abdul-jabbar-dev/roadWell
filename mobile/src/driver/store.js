// One small store for what several screens show. While the app is in the background nothing is drawn: the numbers are kept,
// and the screens hear of them once, when the driver comes back. A phone in a pocket does no work for the eyes.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

let awake = AppState.currentState !== 'background';
const all = new Set(); // functions that bring their screens up to date
AppState.addEventListener('change', (now) => {
  const was = awake;
  awake = now !== 'background';
  if (awake && !was) for (const tell of all) tell();
});
export const isAwake = () => awake;

export function createStore(first) {
  let state = first, shown = first;
  const listeners = new Set();
  const tell = () => { if (shown === state) return; shown = state; for (const l of [...listeners]) l(); };
  all.add(tell);
  return {
    get: () => state,
    set(patch) {
      if (Object.keys(patch).every((k) => Object.is(state[k], patch[k]))) return;
      state = { ...state, ...patch };
      if (awake) tell();
    },
    /** `pick` must give the same thing as long as nothing changed: a part of the state, no new object. */
    use: (pick) => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => (pick ? pick(shown) : shown)),
  };
}
