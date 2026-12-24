// The rider app begins here.
import './words.js';
import { registerRootComponent } from 'expo';
import { createElement, useEffect } from 'react';
import { onSession, report, signedIn } from '../common/api.js';
import { begin, extend } from '../common/live.js';
import { beginAlerts, forgetAlerts } from './alerts.js';
import { find, forgetHere } from './here.js';
import { nav } from './live.js';
import { forgetWaiting, rememberWaiting, waited } from './waiting.js';
import App from './App.jsx';

const before = global.ErrorUtils?.getGlobalHandler?.();
global.ErrorUtils?.setGlobalHandler?.((e, fatal) => { report(e?.message ?? 'Fault', fatal ? 'fatal' : '', e?.stack); before?.(e, fatal); });

extend({ connect(s) { s.on('waited', waited); } });
const inside = () => { find().catch(() => {}); rememberWaiting(); };
onSession((user) => { if (user) return inside(); forgetWaiting(); forgetHere(); forgetAlerts(); nav.set({ tab: 'home', focus: null, picked: null, picking: false }); return undefined; });
function Root() {
  useEffect(() => { begin(); beginAlerts(); if (signedIn()) inside(); }, []);
  return createElement(App);
}
registerRootComponent(Root);
