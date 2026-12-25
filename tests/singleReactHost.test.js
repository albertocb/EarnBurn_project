const test = require('node:test');
const assert = require('node:assert/strict');
const { createReactHostOnce } = require('../plugins/withSingleReactHost.js');

// The part of Expo's MainApplication.kt template that the plugin edits.
const TEMPLATE = `
  override val reactHost: ReactHost
    get() = ReactNativeHostWrapper.createReactHost(applicationContext, reactNativeHost)

  override fun onCreate() {
`;

test('the React host is created once, whichever thread asks first', () => {
  const kotlin = createReactHostOnce(TEMPLATE);
  assert.match(
    kotlin,
    /override val reactHost: ReactHost by lazy \{\s*\/\/.*\n\s*ReactNativeHostWrapper\.createReactHost\(applicationContext, reactNativeHost\)\s*\}/
  );
  assert.doesNotMatch(kotlin, /get\(\) =/);
  assert.match(kotlin, /override fun onCreate\(\) \{/);
});

test('applying the plugin twice changes nothing more', () => {
  const once = createReactHostOnce(TEMPLATE);
  assert.equal(createReactHostOnce(once), once);
});

test('a template the plugin does not recognise stops the build', () => {
  assert.throws(() => createReactHostOnce('class MainApplication'), /withSingleReactHost/);
});
