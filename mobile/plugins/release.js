const { withAppBuildGradle } = require('expo/config-plugins');

// Release APKs, one per kind of phone CPU: arm64-v8a (nearly every phone from the last years) and armeabi-v7a (old
// 32-bit phones). Each carries only its own native code, so it is about half the size of one APK for both.
// Debug builds (npm run android) stay one APK, so installing on a test phone works as before.
const MARK = '// Release APKs per CPU (added by plugins/release.js)';
const BLOCK = `
${MARK}
android {
    splits {
        abi {
            enable gradle.startParameter.taskNames.any { it.toLowerCase().contains('release') }
            reset()
            include 'arm64-v8a', 'armeabi-v7a'
            universalApk false
        }
    }
}
`;
const add = (gradle) => (gradle.includes(MARK) ? gradle : gradle + BLOCK);

module.exports = (config) => withAppBuildGradle(config, (c) => { c.modResults.contents = add(c.modResults.contents); return c; });
module.exports.add = add;
