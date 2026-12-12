const test = require('node:test');
const assert = require('node:assert/strict');
const { findUnlikelySet, isValidHoldSeconds, isValidLoggedSet } = require('../.tmp-test/training/setValidation.js');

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

test('isValidLoggedSet refuses what no set can hold: over 1000 kg or 300 reps', () => {
  assert.equal(isValidLoggedSet(1000, 300), true);
  assert.equal(isValidLoggedSet(1000.5, 8), false);
  assert.equal(isValidLoggedSet(150, 301), false);
  assert.equal(isValidHoldSeconds(600), true);
  assert.equal(isValidHoldSeconds(601), false);
  assert.equal(isValidHoldSeconds(0), false);
});

const earlier = (...sets) => sets.map(([weightKg, reps]) => ({ weightKg, reps }));

test('findUnlikelySet asks about a weight 50 % over the heaviest set today or last time', () => {
  const context = { earlier: earlier([15, 10], [12.5, 12]), targetReps: '8-12' };
  assert.deepEqual(findUnlikelySet({ weightKg: 150, reps: 10 }, context), { kind: 'weight', weightKg: 150, referenceKg: 15 });
  assert.equal(findUnlikelySet({ weightKg: 22.5, reps: 10 }, context), null);
  assert.equal(findUnlikelySet({ weightKg: 22.6, reps: 10 }, context).kind, 'weight');
  // Nothing to compare against: only the hard limits apply.
  assert.equal(findUnlikelySet({ weightKg: 150, reps: 10 }, { earlier: [], targetReps: '8-12' }), null);
});

test('findUnlikelySet asks about reps past twice the planned top or the most done', () => {
  assert.deepEqual(
    findUnlikelySet({ weightKg: 15, reps: 1000 }, { earlier: earlier([15, 10]), targetReps: '8-12' }),
    { kind: 'reps', reps: 1000, referenceReps: 12 }
  );
  assert.equal(findUnlikelySet({ weightKg: 0, reps: 24 }, { earlier: [], targetReps: '8-12' }), null);
  assert.equal(findUnlikelySet({ weightKg: 0, reps: 25 }, { earlier: [], targetReps: '8-12' }).kind, 'reps');
  // Someone who already does 30 push-ups is not asked about 40.
  assert.equal(findUnlikelySet({ weightKg: 0, reps: 40 }, { earlier: earlier([0, 30]), targetReps: '8-12' }), null);
  // A hold's reps are its contractions.
  assert.equal(findUnlikelySet({ weightKg: 40, reps: 30 }, { earlier: earlier([40, 1]), targetReps: '8-12', isHold: true }), null);
});

test('findUnlikelySet asks about an estimated 1RM 25 % over the best', () => {
  // Best 100 kg; 100 × 8 estimates 127 kg (Epley).
  const context = { earlier: earlier([90, 8]), targetReps: '6-10', bestEstimateKg: 100 };
  assert.deepEqual(findUnlikelySet({ weightKg: 100, reps: 8 }, context), { kind: 'record', estimateKg: 127, bestKg: 100 });
  assert.equal(findUnlikelySet({ weightKg: 95, reps: 8 }, context), null);
});
