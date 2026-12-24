/** Which of the three apps this is. The build writes it in (see app.config.js): driver unless it says rider or admin. */
export const APP = process.env.EXPO_PUBLIC_APP === 'rider' ? 'rider' : process.env.EXPO_PUBLIC_APP === 'admin' ? 'admin' : 'driver';
export const RIDER = APP === 'rider';
export const ADMIN = APP === 'admin';
/** The role on the server that this app is for. */
export const ROLE = RIDER ? 'rider' : ADMIN ? 'admin' : 'driver';
