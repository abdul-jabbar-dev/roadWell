import './tileGuard.js';
import React from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { SERVER } from './api.js';
import App from './App.jsx';

const sendWebLog = (message, detail) => {
  if (!message) return;
  fetch(`${SERVER}/api/logs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'web', level: 'error', message: String(message).slice(0, 500), detail: String(detail || '').slice(0, 2000), route: window.location.pathname }),
  }).catch(() => {});
};
window.addEventListener('error', (e) => sendWebLog(e.message, e.error?.stack || `${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => sendWebLog(e.reason?.message || String(e.reason), e.reason?.stack || ''));

createRoot(document.getElementById('root')).render(<App />);
