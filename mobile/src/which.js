import { Paths } from 'expo-file-system';

/** The folder Android gives an app carries its package name. The driver app is app.routewell.driver and has its own code in src/driver. */
export const isRider = Paths.document.uri.includes('bd.unibus.student');
