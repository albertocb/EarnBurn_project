const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signs release builds with EarnBurn's own key instead of the debug key that
 * Expo's template uses. Android only installs an update over the app when it
 * is signed with the same key as the installed version, so every release must
 * use this one.
 *
 * The key is never in the repository. Gradle reads where it is from these
 * properties, usually kept in ~/.gradle/gradle.properties:
 *
 *   EARNBURN_UPLOAD_STORE_FILE=/home/you/.android-keys/earnburn-release.jks
 *   EARNBURN_UPLOAD_KEY_ALIAS=earnburn
 *   EARNBURN_UPLOAD_STORE_PASSWORD=...
 *   EARNBURN_UPLOAD_KEY_PASSWORD=...
 *
 * Without them a release build comes out unsigned, which no phone installs,
 * rather than quietly signed with the debug key.
 */

const MARKER = '// EarnBurn release signing';

const RELEASE_SIGNING_CONFIG = `
        ${MARKER}: see plugins/withReleaseSigning.js
        if (project.hasProperty('EARNBURN_UPLOAD_STORE_FILE')) {
            release {
                storeFile file(EARNBURN_UPLOAD_STORE_FILE.replaceFirst('^~', System.getProperty('user.home')))
                storePassword EARNBURN_UPLOAD_STORE_PASSWORD
                keyAlias EARNBURN_UPLOAD_KEY_ALIAS
                keyPassword EARNBURN_UPLOAD_KEY_PASSWORD
            }
        }`;

function addReleaseSigning(gradle) {
    if (gradle.includes(MARKER)) return gradle;

    // The release build type signs with the debug key in Expo's template.
    const releaseBuildType = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!releaseBuildType.test(gradle)) {
        throw new Error('withReleaseSigning: the release build type in app/build.gradle no longer looks as expected.');
    }
    let result = gradle.replace(releaseBuildType, "$1signingConfig signingConfigs.findByName('release')");

    // Declare the release key next to the debug one.
    const debugSigningConfig = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
    if (!debugSigningConfig.test(result)) {
        throw new Error('withReleaseSigning: the signingConfigs block in app/build.gradle no longer looks as expected.');
    }
    result = result.replace(debugSigningConfig, `$1${RELEASE_SIGNING_CONFIG}`);
    return result;
}

const withReleaseSigning = (config) =>
    withAppBuildGradle(config, (gradleConfig) => {
        gradleConfig.modResults.contents = addReleaseSigning(gradleConfig.modResults.contents);
        return gradleConfig;
    });

module.exports = withReleaseSigning;
module.exports.addReleaseSigning = addReleaseSigning;
