const test = require('node:test');
const assert = require('node:assert/strict');
const { addReleaseSigning } = require('../plugins/withReleaseSigning.js');

// The part of Expo's android/app/build.gradle template that the plugin edits.
const TEMPLATE = `
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
`;

test('release builds are signed with the EarnBurn key, debug builds keep the debug key', () => {
  const gradle = addReleaseSigning(TEMPLATE);

  assert.match(gradle, /if \(project\.hasProperty\('EARNBURN_UPLOAD_STORE_FILE'\)\) \{\s*release \{/);
  for (const property of ['STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD']) {
    assert.ok(gradle.includes(`EARNBURN_UPLOAD_${property}`), property);
  }

  const buildTypes = gradle.slice(gradle.indexOf('buildTypes'));
  const debugType = buildTypes.slice(0, buildTypes.indexOf('release {'));
  const releaseType = buildTypes.slice(buildTypes.indexOf('release {'));
  assert.match(debugType, /signingConfig signingConfigs\.debug/);
  assert.match(releaseType, /signingConfig signingConfigs\.findByName\('release'\)/);
  assert.doesNotMatch(releaseType, /signingConfigs\.debug/);
});

test('applying the plugin twice changes nothing more', () => {
  const once = addReleaseSigning(TEMPLATE);
  assert.equal(addReleaseSigning(once), once);
});

test('a template the plugin does not recognise stops the build instead of signing with the debug key', () => {
  assert.throws(() => addReleaseSigning('android { }'), /withReleaseSigning/);
});
