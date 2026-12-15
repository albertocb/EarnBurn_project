const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks } = require('./helpers/sqlite');

installAppMocks();

const { exercises } = require('../.tmp-test/data/exercises.js');
const { getExerciseIcon } = require('../.tmp-test/data/exerciseIcons.js');
const { ES_EXERCISE_NAMES } = require('../.tmp-test/i18n/content.js');
const { getLoadKind } = require('../.tmp-test/training/bodyweight.js');
const { pickRecentPerformances } = require('../.tmp-test/training/lastPerformance.js');
const { getTargetReps } = require('../.tmp-test/training/progression.js');
const { PlanningService } = require('../.tmp-test/services/planningService.js');
const { AnalyticsService } = require('../.tmp-test/services/analyticsService.js');
const {
  MYO_PROTOCOL,
  describeMyoPrescription,
  describeMyoStage,
  formatMyoSet,
  getMyoActivationReps,
  getMyoBlock,
  getMyoHint,
  getMyoStage,
  getMyoTarget,
  isMyoRepsExercise,
  isMyoTopped,
  myoSetCount,
  myoTotal,
  straightSetsLeft,
} = require('../.tmp-test/training/myoReps.js');

const byName = (name) => exercises.find((exercise) => exercise.name === name);
const myo = (reps, minis, weight = 10) => ({ weight, reps, minis });
const P = MYO_PROTOCOL;

test('the sit-ups are a weighted core exercise with a Spanish name, a pictogram and alternatives', () => {
  const situps = byName('Shallow Decline Weighted Sit-Ups');
  assert.ok(situps);
  assert.equal(situps.group, 'Core');
  // The plate is extra load on the body, as on dips: the weight may stay empty.
  assert.equal(getLoadKind(situps.id), 'bodyweight');
  assert.deepEqual(situps.zones.primary, ['lowerBack', 'hipThigh']);
  assert.equal(ES_EXERCISE_NAMES[situps.name], 'Abdominales con peso en banco poco declinado');
  assert.ok(getExerciseIcon(situps.id));
  const alternatives = PlanningService.findAlternatives(exercises, situps).map((exercise) => exercise.name);
  assert.ok(alternatives.includes('Cable Crunch'), alternatives.join(', '));
});

test('MyoReps is offered on isolation work and machine or cable compounds, not on free-weight compounds', () => {
  for (const name of ['Shallow Decline Weighted Sit-Ups', 'Lateral Raise', 'Leg Press', 'Lat Pulldown', 'Cable Crunch']) {
    assert.ok(isMyoRepsExercise(byName(name)), name);
  }
  for (const name of [
    'Barbell Squat', 'Bench Press', 'Deadlift', 'Pull Up', 'Incline Dumbbell Press', // free-weight compounds
    'Cable Pull-Through', 'Smith Machine Split Squat', // hinge and lunge, even on a machine
    'Nordic Hamstring Curl', 'Reverse Nordic Curl', // slow lowerings
    'Isometric Knee Extension', 'Farmer Carry', 'Treadmill Run', // holds, carries, cardio
  ]) {
    assert.equal(isMyoRepsExercise(byName(name)), false, name);
  }
});

test('a MyoReps set takes the place of about two straight sets', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(myoSetCount), [1, 1, 2, 2, 3]);
  assert.equal(straightSetsLeft(4, 1), 2);
  assert.equal(straightSetsLeft(3, 2), 1);
});

test('MyoReps waits for weeks close to failure and stays out of deloads, ramps and discomfort', () => {
  const ok = { started: false, ramp: false, discomfort: false };
  assert.equal(getMyoBlock({ ...ok, rir: 2 }), null);
  assert.equal(getMyoBlock({ ...ok, rir: 0 }), null);
  assert.equal(getMyoBlock(ok), null, 'a week without a known RIR');
  assert.equal(getMyoBlock({ ...ok, rir: 3 }), 'rir');
  assert.equal(getMyoBlock({ ...ok, isDeload: true, rir: 4 }), 'deload');
  assert.equal(getMyoBlock({ ...ok, ramp: true }), 'ramp');
  assert.equal(getMyoBlock({ ...ok, discomfort: true }), 'discomfort');
  assert.equal(getMyoBlock({ ...ok, started: true }), 'started');
});

test('the total grows in steps of 5 from 40 to 50, and starts over once the set is topped', () => {
  assert.equal(myoTotal(myo(18, [6, 5, 5, 4, 3])), 41);
  assert.equal(getMyoTarget(P, undefined), 40);
  assert.equal(getMyoTarget(P, { weight: 10, reps: 12 }), 40, 'last time was a straight set');
  assert.equal(getMyoTarget(P, myo(18, [6, 5, 5, 4, 3])), 45, '41 done: next step up');
  assert.equal(getMyoTarget(P, myo(16, [5, 5, 4, 4, 2])), 40, '36 done: the 40 is tried again');
  assert.equal(getMyoTarget(P, myo(19, [6, 6, 5, 5, 4])), 50);
  assert.equal(getMyoTarget(P, myo(18, [7, 7, 6, 6, 6])), 50, '50 done with 18 in the activation: stays at 50');
  assert.equal(isMyoTopped(P, myo(20, [7, 7, 6, 5, 5])), true);
  assert.equal(getMyoTarget(P, myo(20, [7, 7, 6, 5, 5])), 40, 'topped: the weight goes up and the total starts over');
});

test('the activation asks for one more rep up to 20, and keeps its reps when the weight goes up', () => {
  assert.equal(getMyoActivationReps(P, undefined), null);
  assert.equal(getMyoActivationReps(P, { weight: 10, reps: 12 }), null, 'a straight set says nothing about the activation');
  assert.equal(getMyoActivationReps(P, myo(17, [5, 5])), 18);
  assert.equal(getMyoActivationReps(P, myo(20, [5, 5])), 20);
  assert.equal(getMyoActivationReps(P, myo(20, [7, 7, 6, 5, 5])), 20);
});

test('a set ends at its total, under 3 reps in a mini-set, after 8 mini-sets, or by hand', () => {
  assert.deepEqual(getMyoStage(P, 40, null, []), { kind: 'activation' });
  assert.deepEqual(getMyoStage(P, 40, 18, []), { kind: 'mini', total: 18, next: 1 });
  assert.deepEqual(getMyoStage(P, 40, 18, [6, 5, 5]), { kind: 'mini', total: 34, next: 4 });
  assert.deepEqual(getMyoStage(P, 40, 18, [6, 5, 5, 4, 3]), { kind: 'done', total: 41, reason: 'target' });
  assert.deepEqual(getMyoStage(P, 40, 15, [5, 4, 2]), { kind: 'done', total: 26, reason: 'short' });
  assert.deepEqual(getMyoStage(P, 50, 15, [4, 4, 4, 4, 4, 3, 3, 3]), { kind: 'done', total: 44, reason: 'limit' });
  assert.deepEqual(getMyoStage(P, 40, 18, [6, 5], true), { kind: 'done', total: 29, reason: 'stopped' });
  // Reaching the total wins over a short last mini-set: the goal was met.
  assert.deepEqual(getMyoStage(P, 40, 18, [6, 5, 5, 4, 2]).reason, 'target');
});

test('mini-sets fold into their activation when history is read', () => {
  const row = (setOrder, reps, setKind) =>
    ({ exerciseName: 'Leg Extension', sessionId: 's', date: '2026-02-02T18:00:00.000Z', setOrder, weight: 50, reps, setKind });
  const rows = [row(3, 4, 'myo-mini'), row(0, 12, null), row(1, 16, 'myo-activation'), row(2, 5, 'myo-mini'), row(4, 15, 'myo-activation')];

  assert.deepEqual(pickRecentPerformances(rows, 1)['Leg Extension'][0].sets, [
    { weight: 50, reps: 12 },
    { weight: 50, reps: 16, minis: [5, 4] },
    { weight: 50, reps: 15, minis: [] },
  ]);
});

test('straight-set progression after a MyoReps session sees one set per activation', () => {
  const previous = [myo(18, [6, 5, 5, 4, 3]), myo(15, [4, 4])];
  // Set 2 compares with the second activation, not with a mini-set.
  assert.equal(getTargetReps('Double Progression', '15-20', previous, 1), 16);
});

test('records leave mini-sets out', () => {
  const set = (reps, setKind, weight = 50) => ({ exerciseName: 'Leg Extension', weight, reps, date: '2026-02-02', setKind });
  const prs = AnalyticsService.getPRs([set(15, 'myo-activation'), set(15, 'myo-mini', 90)]);
  assert.deepEqual(prs.map((pr) => pr.weight), [75]);
});

test('texts: prescription, previous set, stage and hints', () => {
  assert.equal(describeMyoPrescription(P, 2, 40, 'en'), '2 MyoReps sets • 15–20 + mini-sets to 40');
  assert.equal(describeMyoPrescription(P, 1, 45, 'es'), '1 serie MyoReps • 15–20 + miniseries hasta 45');
  assert.equal(formatMyoSet(myo(18, [6, 5, 5, 4, 3])), '× 18+23');
  assert.equal(formatMyoSet(myo(18, [])), '× 18');

  assert.equal(describeMyoStage(P, { kind: 'activation' }, 40, 'en'), null);
  assert.equal(describeMyoStage(P, getMyoStage(P, 40, 18, [6]), 40, 'en'), '24 of 40 reps · mini-set 2 next');
  assert.equal(describeMyoStage(P, getMyoStage(P, 40, 18, [6, 5, 5, 4, 3]), 40, 'es'), '41 de 40 repeticiones: objetivo cumplido.');
  assert.match(describeMyoStage(P, getMyoStage(P, 40, 15, [5, 2]), 40, 'en'), /under 3/);

  assert.match(getMyoHint(P, [], 'weight', 'en'), /^First time as MyoReps: .* 15–20 times/);
  assert.match(getMyoHint(P, [{ weight: 10, reps: 12 }], 'bodyweight', 'en'), /extra weight/);
  assert.equal(
    getMyoHint(P, [myo(18, [6, 5, 5, 4, 3])], 'bodyweight', 'en'),
    'Beat last time: a rep more in the activation, up to 20, and 45 reps in all.'
  );
  assert.match(getMyoHint(P, [myo(20, [7, 7, 6, 5, 5])], 'bodyweight', 'es'), /hoy añade peso extra y vuelve a 40/);
  // One set short of the top keeps the weight.
  assert.match(getMyoHint(P, [myo(20, [7, 7, 6, 5, 5]), myo(17, [5, 5])], 'weight', 'en'), /^Beat last time/);
});
