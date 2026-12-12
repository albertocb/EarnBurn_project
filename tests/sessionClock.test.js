const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RING_LAP_MS,
  formatHms,
  formatMinSec,
  getRestProgress,
  getRingSegments,
} = require('../.tmp-test/training/sessionClock.js');
const { isSkipReason, summarizeSession } = require('../.tmp-test/training/sessionSummary.js');

const MIN = 60_000;

test('the ring is one hour: the warm-up first, then lifting', () => {
  assert.deepEqual(getRingSegments(6 * MIN, 10 * MIN), { warmupEnd: 0.1, workEnd: 0.1, overtime: 0 });
  assert.deepEqual(getRingSegments(30 * MIN, 10 * MIN), { warmupEnd: 10 / 60, workEnd: 0.5, overtime: 0 });
  // A warm-up ended early takes only the time it lasted.
  assert.deepEqual(getRingSegments(30 * MIN, 4 * MIN), { warmupEnd: 4 / 60, workEnd: 0.5, overtime: 0 });
});

test('past the hour the ring is full and a second lap starts', () => {
  assert.deepEqual(getRingSegments(72 * MIN, 10 * MIN), { warmupEnd: 10 / 60, workEnd: 1, overtime: 0.2 });
  assert.equal(getRingSegments(3 * RING_LAP_MS, 10 * MIN).overtime, 1);
  assert.deepEqual(getRingSegments(-5, 10 * MIN), { warmupEnd: 0, workEnd: 0, overtime: 0 });
});

test('a rest counts up and is reached at its goal, without stopping there', () => {
  const rest = { startedAtMs: 1_000_000, goalMs: 120_000 };
  assert.deepEqual(getRestProgress(rest, 1_000_000 + 72_000), { elapsedMs: 72_000, progress: 0.6, reached: false });
  assert.deepEqual(getRestProgress(rest, 1_000_000 + 120_000), { elapsedMs: 120_000, progress: 1, reached: true });
  assert.deepEqual(getRestProgress(rest, 1_000_000 + 154_000), { elapsedMs: 154_000, progress: 1, reached: true });
  // A clock that moved back never shows a negative rest.
  assert.equal(getRestProgress(rest, 999_000).elapsedMs, 0);
});

test('clock texts', () => {
  assert.equal(formatHms(0), '00:00:00');
  assert.equal(formatHms(38 * MIN + 12_999), '00:38:12');
  assert.equal(formatHms(72 * MIN + 40_000), '01:12:40');
  assert.equal(formatMinSec(72_000), '1:12');
  assert.equal(formatMinSec(120_000), '2:00');
  assert.equal(formatMinSec(12 * MIN + 5_000), '12:05');
});

test('a day is complete when every exercise was done or marked as not done', () => {
  const exercises = [
    { key: 'a' },
    { key: 'b', skipReason: 'time' },
    { key: 'c' },
  ];
  assert.deepEqual(summarizeSession(exercises, new Set(['a', 'c'])), {
    totalExercises: 3,
    completedExercises: 2,
    skippedExercises: 1,
    untouchedKeys: [],
    isCompleted: true,
  });

  const partial = summarizeSession(exercises, new Set(['a']));
  assert.equal(partial.isCompleted, false);
  assert.deepEqual(partial.untouchedKeys, ['c']);
});

test('an exercise swapped after some sets counts once', () => {
  const exercises = [
    { key: 'p1', plannedExerciseId: 'p1' },
    { key: 'p1~leg-press', plannedExerciseId: 'p1' },
    { key: 'p2', plannedExerciseId: 'p2' },
  ];
  const summary = summarizeSession(exercises, new Set(['p1', 'p2']));
  assert.equal(summary.totalExercises, 2);
  assert.equal(summary.completedExercises, 2);
  assert.equal(summary.isCompleted, true);
});

test('an exercise cut short with some sets done counts as done and as skipped', () => {
  const summary = summarizeSession([{ key: 'a', skipReason: 'unwell' }], new Set(['a']));
  assert.equal(summary.completedExercises, 1);
  assert.equal(summary.skippedExercises, 1);
  assert.equal(summary.isCompleted, true);
});

test('only the known reasons are reasons', () => {
  assert.ok(['time', 'equipment', 'unwell', 'other'].every(isSkipReason));
  assert.equal(isSkipReason('bored'), false);
  assert.equal(isSkipReason(undefined), false);
});
