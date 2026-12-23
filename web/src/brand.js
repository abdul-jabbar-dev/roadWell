import { createContext, useContext } from 'react';

export const PRODUCT = 'Routewell';
export const MOTTO = 'No hardware. No hassle. Low cost.';

/** The organization of the person who is logged in: { id, name, base: { name, lat, lng } }. */
export const OrgContext = createContext(null);
export const useOrg = () => useContext(OrgContext);

/** The public pages are light; whoever is logged in works on a dark screen. Riders and drivers get amber buttons. */
export const wear = (role) => {
  document.documentElement.dataset.theme = role ? 'app' : '';
  document.documentElement.dataset.role = role ?? '';
};
