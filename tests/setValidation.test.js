const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidLoggedSet } = require('../.tmp-test/training/setValidation.js');

test('isValidLoggedSet accepts zero and positive whole reps', () => {
  assert.equal(isValidLoggedSet(0, 0), true);
  assert.equal(isValidLoggedSet(100.5, 8), true);
});

test('isValidLoggedSet rejects negatives and fractional reps', () => {
  assert.equal(isValidLoggedSet(-1, 8), false);
  assert.equal(isValidLoggedSet(100, -1), false);
  assert.equal(isValidLoggedSet(100, 8.5), false);
  assert.equal(isValidLoggedSet(Number.NaN, 8), false);
});
