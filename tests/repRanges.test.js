const test = require('node:test');
const assert = require('node:assert/strict');
const { exercises } = require('../.tmp-test/data/exercises.js');
const {
  formatPrescription,
  getRepRangeCategory,
  getRepRangeOptions,
  isHighRepRange,
  parseCustomRange,
  rirForRange,
} = require('../.tmp-test/training/repRanges.js');
const { localizePrescription } = require('../.tmp-test/i18n/content.js');

const idOf = (name) => exercises.find((exercise) => exercise.name === name).id;
const ranges = (name) => getRepRangeOptions(idOf(name)).map((option) => option.targetReps);

test('exercises are grouped by how far their reps can safely go', () => {
  assert.equal(getRepRangeCategory(idOf('Barbell Squat')), 'freeCompound');
  assert.equal(getRepRangeCategory(idOf('Pull Up')), 'freeCompound');
  assert.equal(getRepRangeCategory(idOf('Leg Press')), 'machineCompound');
  assert.equal(getRepRangeCategory(idOf('Smith Machine Squat')), 'machineCompound');
  assert.equal(getRepRangeCategory(idOf('Seated Cable Row')), 'machineCompound');
  assert.equal(getRepRangeCategory(idOf('Lateral Raise')), 'isolation');
  assert.equal(getRepRangeCategory(idOf('Double Leg Drop (Abs)')), 'isolation');
  assert.equal(getRepRangeCategory(idOf('Cable Crunch')), 'isolation');
  assert.equal(getRepRangeCategory(idOf('Treadmill Run')), null);
  assert.equal(getRepRangeCategory('custom-1'), null);
});

test('each kind of exercise gets its own preset ranges, labelled with what they train', () => {
  assert.deepEqual(ranges('Barbell Squat'), ['4-6', '6-8', '8-12', '12-15', '15-20']);
  assert.deepEqual(ranges('Leg Press'), ['6-8', '8-12', '12-15', '15-20', '20-30']);
  assert.deepEqual(ranges('Lateral Raise'), ['8-12', '12-15', '15-20', '20-30', '30-40']);
  assert.deepEqual(ranges('Treadmill Run'), []);
  assert.equal(getRepRangeOptions('custom-1').length, 7);

  const squat = getRepRangeOptions(idOf('Barbell Squat'));
  assert.equal(squat.find((option) => option.targetReps === '4-6').goal, 'strength');
  assert.equal(squat.find((option) => option.targetReps === '8-12').goal, 'hypertrophy');

  // No free-weight compound is ever offered sets of 20 or more.
  for (const exercise of exercises) {
    if (getRepRangeCategory(exercise.id) !== 'freeCompound') continue;
    for (const option of getRepRangeOptions(exercise.id)) {
      assert.ok(!isHighRepRange(option.targetReps), `${exercise.name} offers ${option.targetReps}`);
    }
  }
});

test('a custom range needs whole numbers from 1 to 100, the minimum not above the maximum', () => {
  assert.equal(parseCustomRange('12', '15'), '12-15');
  assert.equal(parseCustomRange(' 10 ', '10'), '10');
  assert.equal(parseCustomRange('1', '100'), '1-100');
  assert.equal(parseCustomRange('15', '12'), null);
  assert.equal(parseCustomRange('0', '5'), null);
  assert.equal(parseCustomRange('5', '101'), null);
  assert.equal(parseCustomRange('8.5', '12'), null);
  assert.equal(parseCustomRange('', '12'), null);
});

test('long sets aim at 2 RIR at most, except in a deload', () => {
  assert.equal(rirForRange(3, false, '20-30'), 2);
  assert.equal(rirForRange(3, false, '30-40'), 2);
  assert.equal(rirForRange(1, false, '20-30'), 1);
  assert.equal(rirForRange(3, false, '15-20'), 3);
  assert.equal(rirForRange(3, false, '12-15'), 3);
  assert.equal(rirForRange(3, false, '18-25'), 2);
  assert.equal(rirForRange(3, false, '20'), 2);
  assert.equal(rirForRange(4, true, '20-30'), 4);
});

test('the stored prescription is the one screens know how to translate', () => {
  assert.equal(formatPrescription(3, '20-30', 2), '3 sets • 20-30 reps @ 2 RIR');
  assert.equal(localizePrescription(formatPrescription(1, '15-20', 4), 'es'), '1 serie • 15-20 reps @ 4 RIR');
  assert.equal(localizePrescription(formatPrescription(2, '10', 3), 'en'), '2 sets • 10 reps @ 3 RIR');
});
