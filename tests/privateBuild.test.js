const test = require('node:test');
const assert = require('node:assert/strict');
const { addPrivateBuild } = require('../plugins/withPrivateBuild.js');

test('maps the build paths away and leaves no development server address in a release', () => {
  const gradle = addPrivateBuild('android {}\n');
  assert.ok(gradle.startsWith('android {}\n'));
  assert.ok(gradle.includes('"-ffile-prefix-map=${rootDir.parentFile.absolutePath}=."'));
  assert.ok(gradle.includes("\"-ffile-prefix-map=${System.getProperty('user.home')}=home\""));
  assert.ok(gradle.includes("resValue 'string', 'react_native_dev_server_ip', 'localhost'"));
});

test('adds the block only once', () => {
  const once = addPrivateBuild('android {}\n');
  assert.equal(addPrivateBuild(once), once);
});
