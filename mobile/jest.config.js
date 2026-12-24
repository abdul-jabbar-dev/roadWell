// Tests of the screens (npm run test:ui). The sums are tested with `npm test` (node --test), without React Native.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/ui/**/*.spec.jsx'],
  setupFiles: ['<rootDir>/ui/setup.js'],
  transformIgnorePatterns: ['node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@maplibre/.*|socket\\.io-client|engine\\.io-client|@socket\\.io/.*))'],
};
