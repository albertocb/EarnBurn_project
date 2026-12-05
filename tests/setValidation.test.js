const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidLoggedSet } = require('../.tmp-test/training/setValidation.js');

test('isValidLoggedSet accepts bodyweight and loaded sets with whole reps', () => {
  assert.equal(isValidLoggedSet(0, 1), true);
  assert.equal(isValidLoggedSet(100.5, 8), true);
});

test('isValidLoggedSet rejects a set without a rep', () => {
  assert.equal(isValidLoggedSet(0, 0), false);
  assert.equal(isValidLoggedSet(100, 0), false);
});

test('isValidLoggedSet rejects negatives and fractional reps', () => {
  assert.equal(isValidLoggedSet(-1, 8), false);
  assert.equal(isValidLoggedSet(100, -1), false);
  assert.equal(isValidLoggedSet(100, 8.5), false);
  assert.equal(isValidLoggedSet(Number.NaN, 8), false);
  assert.equal(isValidLoggedSet(100, Number.NaN), false);
});
