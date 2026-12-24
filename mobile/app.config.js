// Three apps from one project: the driver app, the rider app (EXPO_PUBLIC_APP=rider) and the admin app (EXPO_PUBLIC_APP=admin).
// ROUTEWELL_CHANNEL=development builds the app for testing: another name and colour, beside the real one on the same phone.
const dev = process.env.ROUTEWELL_CHANNEL === 'development';
const app = ['rider', 'admin'].includes(process.env.EXPO_PUBLIC_APP) ? process.env.EXPO_PUBLIC_APP : 'driver';
const rider = app === 'rider', admin = app === 'admin', { version, code } = require('./version.json')[app];
const { name, slug, own, colour } = {
  rider: { name: 'Routewell', slug: 'routewell', own: './assets/rider', colour: '#f5b31b' },
  driver: { name: 'Routewell Driver', slug: 'routewell-driver', own: './assets/driver', colour: '#5666b0' },
  admin: { name: 'Routewell Admin', slug: 'routewell-admin', own: './assets/admin', colour: '#1f7a6d' },
}[app];
// Plain http is only allowed in the app when it is built for a server on your own network.
const server = (process.env.EXPO_PUBLIC_SERVER_URL || 'https://routewell-7h8z.onrender.com').trim().replace(/\/+$/, ''), lanServer = server.startsWith('http://'); // the same as in src/common/api.js

export default {
  name: dev ? `${name} Dev` : name,
  slug,
  version, // raise both numbers in version.json for every release: phones only update to a higher one
  // New JavaScript, words and design come without a new APK (scripts/release.mjs), only to the APK they were made for.
  // The app asks for them itself, once, when the server is awake (src/common/update.js). By itself the library only looks when the app crashes.
  runtimeVersion: version,
  updates: { url: `${server}/api/app/${app}/js`, checkAutomatically: 'ON_ERROR_RECOVERY', fallbackToCacheTimeout: 0, ...(dev && { requestHeaders: { 'expo-channel-name': 'development' } }) },
  platforms: ['android'],
  orientation: 'portrait',
  icon: `${own}/icon.png`,
  userInterfaceStyle: 'automatic',
  android: {
    package: `app.routewell.${app}${dev ? '.dev' : ''}`,
    versionCode: code,
    allowBackup: false, // the login must not end up in cloud backups
    adaptiveIcon: { foregroundImage: `${own}/adaptive.png`, monochromeImage: `${own}/mono.png`, backgroundColor: dev ? '#e5484d' : colour },
    // "Time to leave" has to ring on the minute, also with the app closed (rider).
    // A new version comes from inside the app (src/common/update.js); Android asks the person before it is installed.
    permissions: ['android.permission.REQUEST_INSTALL_PACKAGES', ...(rider ? ['android.permission.SCHEDULE_EXACT_ALARM', 'android.permission.USE_EXACT_ALARM'] : [])],
    // A picture comes from the camera app or the photo picker, and neither needs these. A rider is only located while they look at the app.
    // The office never follows its own phone: the admin app only shows where others are, and asks for its place only to centre the map.
    blockedPermissions: ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'RECORD_AUDIO',
      ...(rider || admin ? ['ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION'] : [])].map((p) => `android.permission.${p}`),
  },
  plugins: [
    // The driver's location goes on in a foreground service with a notification, so "Allow only while using the app" is enough.
    ['expo-location', rider || admin ? {} : { isAndroidForegroundServiceEnabled: true, androidForegroundServiceIcon: `${own}/notification.png` }],
    ...(rider || admin ? [] : ['expo-task-manager']),
    // In the app from the start, so no text ever waits for its letters. Bangla and Hindi use the phone's own.
    ['expo-font', { fonts: ['Overpass-Regular', 'Overpass-SemiBold', 'Overpass-ExtraBold', 'rwicons'].map((f) => `./assets/common/${f}.ttf`) }],
    ['expo-notifications', { icon: `${own}/notification.png`, color: colour }],
    ['expo-image-picker', { microphonePermission: false }],
    './plugins/release.js',
    './plugins/bars.js',
    ['expo-secure-store', { configureAndroidBackup: false }],
    '@maplibre/maplibre-react-native',
    ['expo-build-properties', {
      // Phones only. Leaving out the emulator builds makes the app smaller and the build faster.
      android: {
        usesCleartextTraffic: lanServer, buildArchs: (process.env.ROUTEWELL_ABIS ?? 'arm64-v8a,armeabi-v7a').split(','),
        enableMinifyInReleaseBuilds: true, // R8: smaller and faster Java/Kotlin code
        enableShrinkResourcesInReleaseBuilds: true,
        // Native code is stored zipped in the APK: a much smaller download on slow or costly internet.
        // Android unpacks it once when installing.
        useLegacyPackaging: true,
      },
    }],
  ],
};
