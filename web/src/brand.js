import { createContext, useContext } from 'react';

export const PRODUCT = 'Routewell';
export const MOTTO = 'No hardware. No hassle. Low cost.';

/** The organization of the person who is logged in: { id, name, base: { name, lat, lng } }. */
export const OrgContext = createContext(null);
export const useOrg = () => useContext(OrgContext);

/** Riders see yellow colours, everyone else green. */
export const wear = (role) => { document.documentElement.dataset.theme = role === 'rider' ? 'rider' : 'driver'; };
