const { withAppBuildGradle } = require('expo/config-plugins');

// One Android project, two apps. `./gradlew assembleRelease -PunibusApp=student` builds the student app:
// its own package, name, icon and permissions. Without the option it is the driver app.
const MARK = '// Student app (added by plugins/student.js)';
const BLOCK = `
${MARK}
if (findProperty('unibusApp') == 'student') {
    android {
        defaultConfig { applicationId 'bd.unibus.student' }
        sourceSets {
            debug.res.srcDirs += '../../student/res'
            release.res.srcDirs += '../../student/res'
            release.manifest.srcFile '../../student/AndroidManifest.xml'
        }
    }
}
`;
const add = (gradle) => (gradle.includes(MARK) ? gradle : gradle + BLOCK);

module.exports = (config) => withAppBuildGradle(config, (c) => { c.modResults.contents = add(c.modResults.contents); return c; });
module.exports.add = add;
