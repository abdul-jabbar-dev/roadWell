// The driver app begins here. drive.js defines the background task, so it is loaded first: Android may start the app only for that.
import './drive.js';
import { registerRootComponent } from 'expo';
import { createElement, useEffect } from 'react';
import { channels, planReminders } from './alerts.js';
import { driving, wake } from './drive.js';
import { begin } from './live.js';
import { report, signedIn } from '../common/api.js';
import { beginUpdate } from '../common/update.js';
import App from './App.jsx';

const before = global.ErrorUtils?.getGlobalHandler?.();
global.ErrorUtils?.setGlobalHandler?.((e, fatal) => { report(e?.message ?? 'Fault', fatal ? 'fatal' : '', e?.stack); before?.(e, fatal); });

function Root() {
  useEffect(() => { beginUpdate(() => driving().sharing); channels(); begin(); wake().catch(() => {}); if (signedIn()) planReminders(); }, []);
  return createElement(App);
}
registerRootComponent(Root);
