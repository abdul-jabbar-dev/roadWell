// Pages inside a tab: one opens over the other, Back closes the top one. No library: a list of screens.
// A screen under the top one stays as it was (its scroll, its form), only hidden.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { onBackFirst, useShown } from '../common/Shell.jsx';

const Nav = createContext({ push() {}, back() {}, reset() {}, depth: 0 });
const Seen = createContext(true);
/** Is this page the one on the screen: its tab is open and no page lies over it? Hidden pages ask the server nothing. */
export function useSeen() { const top = useContext(Seen), tab = useShown(); return top && tab; }
/** `push(Screen, props)`: opens a page; it gets `props`. `back()`: closes the top one. `reset()`: back to the first page. */
export const useNav = () => useContext(Nav);
let open = 0;
/** Is a page open over the first one of a tab? A form may be half written there. */
export const inside = () => open > 0;

export function Stack({ root: Root, rootProps }) {
  const [list, setList] = useState([]), shown = useShown(), next = useRef(1);
  const push = useCallback((Screen, props = {}) => setList((l) => [...l, { key: next.current++, Screen, props }]), []);
  const back = useCallback(() => setList((l) => l.slice(0, -1)), []);
  const reset = useCallback(() => setList([]), []);
  const over = list.length > 0;
  useEffect(() => { if (!over) return undefined; open++; return () => { open--; }; }, [over]);
  const value = useMemo(() => ({ push, back, reset, depth: list.length }), [push, back, reset, list.length]);
  useEffect(() => (shown && list.length ? onBackFirst(() => { back(); return true; }) : undefined), [shown, list.length, back]);
  return (
    <Nav.Provider value={value}>
      <View style={{ flex: 1, display: list.length ? 'none' : 'flex' }}><Seen.Provider value={!list.length}><Root {...rootProps} /></Seen.Provider></View>
      {list.map(({ key, Screen, props }, i) => <View key={key} style={{ flex: 1, display: i === list.length - 1 ? 'flex' : 'none' }}><Seen.Provider value={i === list.length - 1}><Screen {...props} /></Seen.Provider></View>)}
    </Nav.Provider>
  );
}
