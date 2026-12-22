import { getLang, dayPart, digits, t } from './i18n.js';

export const fmtTime = (ms) => {
  const d = new Date(ms), h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  return getLang() === 'bn' ? digits(`${dayPart(h)} ${h % 12 || 12}:${m}`) : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};
export const fmtEta = (s) => (s == null ? '—' : s < 60 ? t('now') : s < 3600 ? t('{m} min', { m: Math.round(s / 60) }) : t('{h} h {m} min', { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) }));
export const fmtDelay = (s) => {
  if (s == null) return null;
  const m = Math.round(s / 60);
  return Math.abs(m) < 2 ? t('On time') : m > 0 ? t('{m} min late', { m }) : t('{m} min early', { m: -m });
};
export const kmh = (speed) => Math.round((speed ?? 0) * 3.6);
export const ago = (ms) => (ms < 60_000 ? t('just now') : ms < 3_600_000 ? t('{n} min ago', { n: Math.floor(ms / 60_000) }) : t('{n} h ago', { n: Math.floor(ms / 3_600_000) }));
export const fmtMetres = (m) => (m == null ? '—' : getLang() === 'bn' ? digits(m < 1000 ? `${Math.round(m / 10) * 10} মি.` : `${(m / 1000).toFixed(1)} কিমি`) : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
