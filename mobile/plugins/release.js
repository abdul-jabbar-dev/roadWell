const { withAppBuildGradle } = require('expo/config-plugins');

// Release APKs: one file for every phone, so that nobody has to choose, and a release is one upload per app.
// The signing key comes from outside: ROUTEWELL_KEYSTORE (a file), ROUTEWELL_KEYSTORE_PASSWORD and ROUTEWELL_KEY_ALIAS.
const MARK = '// The signing key of releases (added by plugins/release.js)';
const BLOCK = `
${MARK}
android {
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
