// The rider app begins here.
import './words.js';
import { registerRootComponent } from 'expo';
import { createElement, useEffect } from 'react';
import { onSession, report, signedIn } from '../common/api.js';
import { begin, extend, lookAt } from '../common/live.js';
import { beginUpdate } from '../common/update.js';
import { beginAlerts, forgetAlerts } from './alerts.js';
import { find, forgetHere } from './here.js';
import { nav, NOTHING } from './live.js';
import { askAgain, forgetWaiting, rememberWaiting, riding, waited } from './waiting.js';
import { forgetWay } from './cross.js';
import App from './App.jsx';

const before = global.ErrorUtils?.getGlobalHandler?.();
global.ErrorUtils?.setGlobalHandler?.((e, fatal) => { report(e?.message ?? 'Fault', fatal ? 'fatal' : '', e?.stack); before?.(e, fatal); });

lookAt(NOTHING); // until it is known what is on the screen
extend({ connect(s) { s.on('waited', waited); s.on('ride', () => askAgain()); s.on('connect', () => askAgain(false)); } });
const inside = () => { find().catch(() => {}); rememberWaiting(); };
onSession((user) => { if (user) return inside(); forgetWaiting(); forgetWay(); forgetHere(); forgetAlerts(); nav.set({ tab: 'home', focus: null, picked: null, picking: false, peek: null }); return undefined; });
function Root() {
  useEffect(() => { beginUpdate(riding); begin(); beginAlerts(); if (signedIn()) inside(); }, []);
  return createElement(App);
}
registerRootComponent(Root);
