// Line icons, one style for the whole app.
const PATHS = {
  today: 'M3 11l9-8 9 8M5 9.5V20h14V9.5M10 20v-6h4v6',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  trips: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  schedules: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  routes: 'M6 19a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18 10a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8.5 16.5H15a3 3 0 003-3V10M6 14V8a3 3 0 013-3h2',
  transport: 'M4 6h16v11H4zM4 12h16M7 17v2M17 17v2M7.5 14.5h.01M16.5 14.5h.01',
  parcels: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9M8 5.300l8 4.500',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.500 2.400 6.500 6M16 4.500a3.500 3.500 0 010 6.300M18 14.500c2.100.8 3.500 2.800 3.500 5.500',
  reports: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  settings: 'M12 15.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M5.300 18.700l2.100-2.100M16.600 7.400l2.100-2.100',
  branches: 'M4 21V4h9v17M13 9h7v12M2.500 21h19M7 8h3M7 12h3M7 16h3M16.500 13h.01M16.500 17h.01',
  billing: 'M3 6h18v13H3zM3 10h18M7 15h3',
  logout: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5',
  place: 'M12 21s7-6.300 7-11.500a7 7 0 10-14 0C5 14.700 12 21 12 21zM12 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  check: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12.500l2.700 2.700L16 9.500',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5.500l3.500 2',
  alert: 'M12 4L2.500 20h19zM12 10v4.500M12 17.300h.01',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3',
  menu: 'M4 7h16M4 12h16M4 17h16',
  up: 'M12 20V5M6 11l6-6 6 6',
};
export default function Icon({ name, size = 18 }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
/** The R of the logo, for a dark bar. */
export const Mark = ({ size = 26 }) => <svg width={size} height={size} viewBox="130 70 270 384" aria-hidden="true"><path d="M170 412V112H264a70 70 0 0 1 0 140H170M264 252H278a80 80 0 0 1 0 160H170" fill="none" stroke="currentColor" strokeWidth="72" strokeLinecap="round" strokeLinejoin="round" /></svg>;
