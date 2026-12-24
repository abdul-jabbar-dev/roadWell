const { withAppBuildGradle } = require('expo/config-plugins');

// Release APKs: one per kind of phone CPU, arm64-v8a (nearly every phone from the last years) and armeabi-v7a (old 32-bit
// phones). Each carries only its own native code, so it is about half the size of one APK for both. Debug builds stay one APK.
// The signing key comes from outside: ROUTEWELL_KEYSTORE (a file), ROUTEWELL_KEYSTORE_PASSWORD and ROUTEWELL_KEY_ALIAS.
const MARK = '// Release APKs per CPU (added by plugins/release.js)';
const BLOCK = `
${MARK}
android {
    splits {
        abi {
            enable gradle.startParameter.taskNames.any { it.toLowerCase().contains('release') }
            reset()
            include(*(System.getenv('ROUTEWELL_ABIS') ?: 'arm64-v8a,armeabi-v7a').split(','))
            universalApk false
        }
    }
    if (System.getenv('ROUTEWELL_KEYSTORE')) {
        signingConfigs {
            own {
                storeFile file(System.getenv('ROUTEWELL_KEYSTORE'))
                storePassword System.getenv('ROUTEWELL_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ROUTEWELL_KEY_ALIAS')
                keyPassword System.getenv('ROUTEWELL_KEYSTORE_PASSWORD')
            }
        }
        buildTypes { release { signingConfig signingConfigs.own } }
    }
}
`;
const add = (gradle) => (gradle.includes(MARK) ? gradle : gradle + BLOCK);

module.exports = (config) => withAppBuildGradle(config, (c) => { c.modResults.contents = add(c.modResults.contents); return c; });
module.exports.add = add;
