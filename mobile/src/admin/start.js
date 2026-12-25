// The admin app begins here: the office in the pocket. It sends nothing of this phone; it only shows and changes.
import './words.js';
import { registerRootComponent } from 'expo';
import { createElement, useEffect } from 'react';
import { report } from '../common/api.js';
import { begin } from '../common/live.js';
import { beginUpdate } from '../common/update.js';
import './live.js';
import { inside } from './nav.jsx';
import App from './App.jsx';

const before = global.ErrorUtils?.getGlobalHandler?.();
global.ErrorUtils?.setGlobalHandler?.((e, fatal) => { report(e?.message ?? 'Fault', fatal ? 'fatal' : '', e?.stack); before?.(e, fatal); });

function Root() {
  useEffect(() => { beginUpdate(inside); begin(); }, []);
  return createElement(App);
}
registerRootComponent(Root);
