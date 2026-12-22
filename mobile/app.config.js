// Plain http is only allowed in the app when it is built for a server on your own network.
const lanServer = (process.env.EXPO_PUBLIC_SERVER_URL ?? '').startsWith('http://');

export default {
  name: 'MIU Driver',
  slug: 'unibus-driver',
  version: '1.0.0',
  platforms: ['android'],
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  android: {
    package: 'bd.unibus.driver',
    versionCode: 1,
    allowBackup: false, // the login must not end up in cloud backups
    adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#e3f3e7' },
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
  },
  plugins: [
    // A foreground service with a notification, so "Allow only while using the app" is enough.
    ['expo-location', { isAndroidForegroundServiceEnabled: true, androidForegroundServiceIcon: './assets/notification.png' }],
    'expo-task-manager',
    './plugins/student.js',
    './plugins/release.js',
    ['expo-secure-store', { configureAndroidBackup: false }],
    '@maplibre/maplibre-react-native',
    ['expo-build-properties', {
      // Phones only. Leaving out the emulator builds makes the app smaller and the build faster.
      android: {
        usesCleartextTraffic: lanServer, buildArchs: ['arm64-v8a', 'armeabi-v7a'],
        enableMinifyInReleaseBuilds: true, // R8: smaller and faster Java/Kotlin code
        // Native code is stored zipped in the APK: a much smaller download on slow or costly internet.
        // Android unpacks it once when installing.
        useLegacyPackaging: true,
      },
    }],
  ],
};
