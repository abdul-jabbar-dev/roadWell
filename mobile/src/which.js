import { Paths } from 'expo-file-system';

/** Two apps are built from this project. The folder Android gives an app carries its package name, so the same
 *  code (and one Metro server) works for both: bd.unibus.driver and bd.unibus.student. */
export const isRider = Paths.document.uri.includes('bd.unibus.student');
