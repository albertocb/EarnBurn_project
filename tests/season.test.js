const test = require('node:test');
const assert = require('node:assert/strict');

const {
  CHAIN_IDS, CHAINS, blockName, chainPhases, chainedBlocks, isBlockDone, isBlockWaiting,
  phasesCalendarWeeks, seasonProgress, weeksDone,
} = require('../.tmp-test/training/season.js');

// Full Body, 3 sessions a week: 4 work weeks + deload = 5 calendar weeks.
function block(id, overrides = {}) {
  return {
    id,
    name: `Block ${id}`,
    weeks: 4,
    focus: 'Hypertrophy',
    progressionModel: 'Double Progression',
    splitStrategy: 'Full Body',
    sessionsPerWeek: 3,
    volumeRamp: true,
    targetRir: 2,
    exercises: ['1', '2'],
    ...overrides,
  };
}

/** Every day of the given 1-based weeks of a block, completed. */
function done(mesocycleId, weeks, days = 3, status = 'completed') {
  return weeks.flatMap((week) => Array.from({ length: days }, (_, day) => ({
    mesocycleId, week: String(week), dayId: `d${day}`, status,
  })));
}

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test('every chain starts with the new block, and hypertrophy chains come before strength', () => {
  assert.deepEqual(CHAIN_IDS, ['none', 'alternate', 'repeat', 'strength']);
  assert.deepEqual(CHAINS.none, []);
  assert.deepEqual(CHAINS.alternate.map((p) => p.focus), ['HighRep', 'Hypertrophy']);

  const phases = chainPhases({ focus: 'Hypertrophy', weeks: 5 }, 'alternate');
  assert.deepEqual(phases.map((p) => [p.focus, p.weeks]), [['Hypertrophy', 5], ['HighRep', 4], ['Hypertrophy', 5]]);
  // 6 + 5 + 6 calendar weeks.
  assert.equal(phasesCalendarWeeks(phases), 17);
});

test('chained blocks copy the first block and change only the focus, length, name and id', () => {
  let n = 0;
  const first = block('first', { weeks: 6 });
  const blocks = chainedBlocks(first, 'alternate', () => `id-${n++}`);

  assert.equal(blocks.length, 3);
  assert.equal(blocks[0], first);
  assert.deepEqual(blocks.map((b) => b.id), ['first', 'id-0', 'id-1']);
  assert.deepEqual(blocks.map((b) => b.focus), ['Hypertrophy', 'HighRep', 'Hypertrophy']);
  assert.deepEqual(blocks.map((b) => b.weeks), [6, 4, 5]);
  assert.equal(blocks[1].name, 'High-Rep Block (Full Body)');
  for (const later of blocks.slice(1)) {
    for (const key of ['splitStrategy', 'sessionsPerWeek', 'progressionModel', 'volumeRamp', 'targetRir', 'exercises']) {
      assert.deepEqual(later[key], first[key], key);
    }
  }
  assert.deepEqual(chainedBlocks(first, 'none', () => 'x'), [first]);
  assert.equal(blockName('Strength', 'PPL'), 'Strength Block (PPL)');
});

test('a week counts as done once every one of its days is completed', () => {
  const meso = block('a');
  const statuses = [
    ...done('a', [1, 2]),
    ...done('a', [3], 2),
    ...done('a', [4], 3, 'partial'),
    ...done('b', [4]),
  ];
  assert.equal(weeksDone(meso, statuses), 2);
  assert.equal(isBlockDone(meso, statuses), false);
  // The deload week counts too.
  assert.equal(isBlockDone(meso, done('a', range(1, 4))), false);
  assert.equal(isBlockDone(meso, done('a', range(1, 5))), true);
});

test('a block waits for the one before it, unless it was already started', () => {
  const blocks = [block('a'), block('b'), block('c')];

  assert.equal(isBlockWaiting(blocks, 0, []), false);
  assert.equal(isBlockWaiting(blocks, 1, []), true);
  assert.equal(isBlockWaiting(blocks, 2, []), true);

  const firstDone = done('a', range(1, 5));
  assert.equal(isBlockWaiting(blocks, 1, firstDone), false);
  assert.equal(isBlockWaiting(blocks, 2, firstDone), true);

  // Trained side by side before blocks were chained: never locked again.
  const sideBySide = done('b', [1], 1);
  assert.equal(isBlockWaiting(blocks, 1, sideBySide), false);
});

test('season progress counts calendar weeks across blocks', () => {
  const macro = { mesocycles: [block('a'), block('b', { weeks: 5 })] };

  const start = seasonProgress(macro, []);
  assert.equal(start.totalWeeks, 11);
  assert.equal(start.currentWeek, 1);
  assert.equal(start.currentIndex, 0);
  assert.deepEqual(start.phases.map((p) => p.state), ['current', 'upcoming']);

  const midFirst = seasonProgress(macro, done('a', [1, 2]));
  assert.equal(midFirst.currentWeek, 3);

  const secondStarted = seasonProgress(macro, [...done('a', range(1, 5)), ...done('b', [1])]);
  assert.equal(secondStarted.currentIndex, 1);
  assert.equal(secondStarted.currentWeek, 7);
  assert.deepEqual(secondStarted.phases.map((p) => p.state), ['done', 'current']);
  assert.deepEqual(secondStarted.phases.map((p) => p.doneWeeks), [5, 1]);

  const finished = seasonProgress(macro, [...done('a', range(1, 5)), ...done('b', range(1, 6))]);
  assert.equal(finished.currentIndex, -1);
  assert.equal(finished.currentWeek, 11);
  assert.deepEqual(finished.phases.map((p) => p.state), ['done', 'done']);
});
