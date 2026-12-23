// Everybody downloads only the pages of their own role.
export const FIRST = { admin: () => import('./AdminApp.jsx'), driver: () => import('./Driver.jsx'), rider: () => import('./RiderMap.jsx') };
