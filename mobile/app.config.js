// Plain http is only allowed in the app when it is built for a server on your own network.
const lanServer = (process.env.EXPO_PUBLIC_SERVER_URL ?? '').startsWith('http://');

export default {
  name: 'Routewell Driver',
  slug: 'routewell-driver',
  version: '1.0.0',
  platforms: ['android'],
  orientation: 'portrait',
  icon: './assets/driver/icon.png',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'app.routewell.driver',
    versionCode: 1,
    allowBackup: false, // the login must not end up in cloud backups
    adaptiveIcon: { foregroundImage: './assets/driver/adaptive.png', monochromeImage: './assets/driver/mono.png', backgroundColor: '#5666b0' },
    // The picture of a receipt comes from the camera app or the photo picker, and neither needs these.
    blockedPermissions: ['SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'RECORD_AUDIO'].map((p) => `android.permission.${p}`),
  },
  plugins: [
    // A foreground service with a notification, so "Allow only while using the app" is enough.
    ['expo-location', { isAndroidForegroundServiceEnabled: true, androidForegroundServiceIcon: './assets/driver/notification.png' }],
    'expo-task-manager',
    // In the app from the start, so no text ever waits for its letters. Bangla and Hindi use the phone's own.
    ['expo-font', { fonts: ['Overpass-Regular', 'Overpass-SemiBold', 'Overpass-ExtraBold', 'rwicons'].map((f) => `./assets/driver/${f}.ttf`) }],
    ['expo-notifications', { icon: './assets/driver/notification.png', color: '#5666b0' }],
    ['expo-image-picker', { microphonePermission: false }],
    './plugins/student.js',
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
