const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Keeps the computer that builds the app out of the APK, which is public.
 *
 * - The native libraries carry the full path of their source files, with the
 *   user name in it. The compiler is told to write other prefixes instead.
 * - React Native's Gradle plugin stores the computer's local network address
 *   as the development server. A release build has none.
 */

const MARKER = '// EarnBurn private build';

const BLOCK = `
${MARKER}: see plugins/withPrivateBuild.js
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                def prefixes = [
                    "-ffile-prefix-map=\${rootDir.parentFile.absolutePath}=.",
                    "-ffile-prefix-map=\${System.getProperty('user.home')}=home",
                ]
                cFlags(*prefixes)
                cppFlags(*prefixes)
            }
        }
    }
    buildTypes {
        release {
            resValue 'string', 'react_native_dev_server_ip', 'localhost'
        }
    }
}
`;

function addPrivateBuild(gradle) {
    return gradle.includes(MARKER) ? gradle : gradle + BLOCK;
}

const withPrivateBuild = (config) =>
    withAppBuildGradle(config, (gradleConfig) => {
        gradleConfig.modResults.contents = addPrivateBuild(gradleConfig.modResults.contents);
        return gradleConfig;
    });

module.exports = withPrivateBuild;
module.exports.addPrivateBuild = addPrivateBuild;
