const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks } = require('./helpers/sqlite');

installAppMocks();

const { exercises } = require('../.tmp-test/data/exercises.js');
const {
  compareHolds,
  describeHoldComparison,
  describeHoldEffort,
  describeHoldPrescription,
  formatHoldSet,
  formatHoldTarget,
  getHoldHint,
  getHoldPhase,
  getHoldResult,
  getNewHoldHint,
  holdSets,
  suggestHoldSeconds,
} = require('../.tmp-test/training/holds.js');
const { scaleSet } = require('../.tmp-test/training/loadRamp.js');
const { getRepRangeOptions } = require('../.tmp-test/training/repRanges.js');
const { PlanningService } = require('../.tmp-test/services/planningService.js');
const { AnalyticsService } = require('../.tmp-test/services/analyticsService.js');

const byName = (name) => exercises.find((exercise) => exercise.name === name);
const knee = byName('Isometric Knee Extension').hold;
const calf = byName('Isometric Calf Raise').hold;
const hang = byName('Dead Hang').hold;

test('the catalog holds follow the studied protocols, and the grip ones say they are extrapolated', () => {
  // docs/tendon-load.md, sections 5 and 6.
  assert.deepEqual(
    { sets: knee.sets, contractions: knee.contractions, seconds: knee.seconds, rest: knee.restSeconds, effort: knee.effort },
    { sets: 4, contractions: 1, seconds: 20, rest: 60, effort: 'hold40' }
  );
  assert.deepEqual(
    { sets: calf.sets, contractions: calf.contractions, seconds: calf.seconds, pause: calf.pauseSeconds, effort: calf.effort },
    { sets: 5, contractions: 4, seconds: 3, pause: 3, effort: 'nearMax' }
  );
  assert.equal(knee.evidence, 'studied');
  assert.equal(calf.evidence, 'studied');

  const holds = exercises.filter((exercise) => exercise.hold);
  assert.deepEqual(holds.map((exercise) => exercise.name).sort(), [
    'Dead Hang', 'Deadlift Top Hold', 'Farmer Carry', 'Isometric Calf Raise', 'Isometric Knee Extension',
  ]);
  for (const { name, hold } of holds) {
    assert.ok(hold.contractions >= 1 && hold.seconds >= 1 && hold.sets >= 1, name);
    assert.equal(hold.pauseSeconds > 0, hold.contractions > 1, `${name}: a pause only between contractions`);
    if (hold.maxSeconds !== undefined) {
      assert.ok(hold.maxSeconds > hold.seconds, `${name}: empty range`);
      assert.equal(hold.effort, 'grip', name);
      assert.equal(hold.evidence, 'extrapolated', `${name}: no study of its own`);
    }
  }
});

test('a deload halves the sets of a hold and keeps its seconds', () => {
  assert.equal(holdSets(knee), 4);
  assert.equal(holdSets(knee, true), 2);
  assert.equal(holdSets(calf, true), 2);
  assert.equal(holdSets(hang, true), 1);
  assert.equal(describeHoldPrescription(knee, 2, 'en'), '2 sets • 20 s hold');
});

test('prescriptions and targets read in both languages', () => {
  assert.equal(describeHoldPrescription(knee, 4, 'en'), '4 sets • 20 s hold');
  assert.equal(describeHoldPrescription(knee, 4, 'es'), '4 series • sostén de 20 s');
  assert.equal(describeHoldPrescription(calf, 5, 'en'), '5 sets • 4 × 3 s, 3 s apart');
  assert.equal(describeHoldPrescription(calf, 5, 'es'), '5 series • 4 × 3 s, con 3 s de pausa');
  assert.equal(describeHoldPrescription(hang, 3, 'es'), '3 series • sostén de 20 a 40 s');
  assert.equal(formatHoldTarget(knee), '20 s');
  assert.equal(formatHoldTarget(calf), '4 × 3 s');
  assert.equal(formatHoldTarget(hang), '20–40 s');
  assert.equal(formatHoldSet({ reps: 1, seconds: 20 }), '× 20 s');
  assert.equal(formatHoldSet({ reps: 4, seconds: 3 }), '× 4 × 3 s');
  assert.match(describeHoldEffort(knee, 'en'), /hold for about 40 s/);
  assert.match(describeHoldEffort(calf, 'es'), /RPE 9–10/);
  assert.match(describeHoldEffort(hang, 'es'), /hasta 40 s.*vuelve a 20 s/);
});

test('the countdown gets ready, then holds, with pauses between contractions', () => {
  assert.deepEqual(getHoldPhase(knee, 0), { kind: 'ready', remainingMs: 3000 });
  assert.deepEqual(getHoldPhase(knee, 3500), { kind: 'hold', contraction: 0, elapsedMs: 500, remainingMs: 19_500 });
  assert.deepEqual(getHoldPhase(knee, 23_000), { kind: 'done' });

  // 4 × 3 s with 3 s between: holds at 3–6, 9–12, 15–18 and 21–24 s.
  assert.equal(getHoldPhase(calf, 5_000).kind, 'hold');
  assert.deepEqual(getHoldPhase(calf, 7_000), { kind: 'pause', contraction: 0, remainingMs: 2000 });
  assert.deepEqual(getHoldPhase(calf, 22_000), { kind: 'hold', contraction: 3, elapsedMs: 1000, remainingMs: 2000 });
  assert.deepEqual(getHoldPhase(calf, 24_000), { kind: 'done' });

  // A grip hold runs up to the top of its range.
  assert.equal(getHoldPhase(hang, 42_900).kind, 'hold');
  assert.equal(getHoldPhase(hang, 43_000).kind, 'done');
});

test('a set stopped early keeps what was held', () => {
  assert.equal(getHoldResult(knee, getHoldPhase(knee, 2000)), null, 'stopped while getting ready');
  assert.equal(getHoldResult(knee, getHoldPhase(knee, 3600)), null, 'not even a second held');
  assert.deepEqual(getHoldResult(knee, getHoldPhase(knee, 15_400)), { seconds: 12, contractions: 1 });
  assert.deepEqual(getHoldResult(knee, { kind: 'done' }), { seconds: 20, contractions: 1 });

  // Of several contractions, only the whole ones count.
  assert.equal(getHoldResult(calf, getHoldPhase(calf, 4000)), null);
  assert.deepEqual(getHoldResult(calf, getHoldPhase(calf, 13_000)), { seconds: 3, contractions: 2 });
  assert.deepEqual(getHoldResult(calf, getHoldPhase(calf, 16_000)), { seconds: 3, contractions: 2 });
  assert.deepEqual(getHoldResult(calf, { kind: 'done' }), { seconds: 3, contractions: 4 });

  assert.deepEqual(getHoldResult(hang, getHoldPhase(hang, 30_000)), { seconds: 27, contractions: 1 });
  assert.deepEqual(getHoldResult(hang, { kind: 'done' }), { seconds: 40, contractions: 1 });
});

test('a fixed hold keeps its time and adds weight; a grip hold adds seconds first', () => {
  const held = (seconds, count = 3) => Array.from({ length: count }, () => ({ weight: 40, reps: 1, seconds }));

  assert.equal(getHoldHint(knee, []), null, 'nothing to compare against');
  assert.match(getHoldHint(knee, held(20, 4)), /same 20 s.*RPE 7 or less/);
  assert.match(getHoldHint(knee, held(20, 4), true, 'weight', 'es'), /^Descarga: la mitad de series/);
  assert.match(getHoldHint(calf, [{ weight: 0, reps: 4, seconds: 3 }]), /Against the pins.*all 4 contractions/);

  assert.match(getHoldHint(hang, [...held(40, 2), { weight: 0, reps: 1, seconds: 31 }]), /add seconds until every set reaches 40 s/);
  assert.match(getHoldHint(hang, held(40), false, 'bodyweight'), /with a belt today and start again from 20 s/);
  assert.match(getHoldHint(byName('Farmer Carry').hold, held(40)), /add weight today and start again from 20 s/);

  assert.equal(
    getNewHoldHint('new', 0, 2, 'es'),
    'Ejercicio nuevo: los tendones tardan más que los músculos en acostumbrarse. Hoy quédate 2 puntos de RPE por debajo del esfuerzo indicado.'
  );
  assert.match(getNewHoldHint('variant', 0, 1), /1 point of RPE below/);
});

test('the seconds offered: always the fixed time, or last time to beat until the top of the range', () => {
  assert.equal(suggestHoldSeconds(knee), 20);
  assert.equal(suggestHoldSeconds(knee, 14), 20);
  assert.equal(suggestHoldSeconds(hang), 20);
  assert.equal(suggestHoldSeconds(hang, 32), 32);
  assert.equal(suggestHoldSeconds(hang, 40), 20, 'the weight goes up instead');
});

test('today against last time: "+2.5 kg" or "+0 kg", and seconds on a grip hold', () => {
  const last = [{ weight: 40, reps: 1, seconds: 20 }, { weight: 40, reps: 1, seconds: 20 }];
  const more = compareHolds([{ weight: 42.5, reps: 1, seconds: 20 }], last);
  assert.deepEqual(more, { weightKg: 2.5, seconds: 0 });
  assert.equal(describeHoldComparison(more, knee, 'metric'), 'Compared with last time: +2.5 kg');
  assert.equal(describeHoldComparison(compareHolds(last, last), knee, 'metric', 'es'), 'Respecto a la última vez: +0 kg');
  assert.equal(
    describeHoldComparison(compareHolds([{ weight: 37.5, reps: 1, seconds: 20 }], last), knee, 'metric'),
    'Compared with last time: −2.5 kg'
  );
  assert.equal(
    describeHoldComparison(compareHolds([{ weight: 0, reps: 1, seconds: 35 }], [{ weight: 0, reps: 1, seconds: 30 }]), hang, 'metric'),
    'Compared with last time: +0 kg, +5 s'
  );
  assert.equal(compareHolds([], last), null);
});

test('coming back from a break lowers the weight of a hold and keeps its seconds', () => {
  const reference = { date: '2026-01-01T10:00:00.000Z', sets: [{ weight: 50, reps: 1, seconds: 20 }] };
  assert.deepEqual(scaleSet(reference, 0, 0.8, 'weight', 'metric'), { weight: 40, reps: 1, seconds: 20 });

  // A bodyweight hang drops extra load first, then seconds.
  const hangs = (weight) => ({ date: reference.date, sets: [{ weight, reps: 1, seconds: 40 }] });
  assert.deepEqual(scaleSet(hangs(10), 0, 0.8, 'bodyweight', 'metric'), { weight: 0, reps: 1, seconds: 40 });
  assert.deepEqual(scaleSet(hangs(0), 0, 0.7, 'bodyweight', 'metric'), { weight: 0, reps: 1, seconds: 28 });
});

test('holds never take a slot of reps, can be swapped in, and have no rep ranges', () => {
  const ids = exercises.map((exercise) => exercise.id);
  const repIds = exercises.filter((exercise) => !exercise.hold).map((exercise) => exercise.id);
  const repsOnly = (plan) => plan.map((week) => week.sessions.map((session) =>
    session.exercises.filter((planned) => !byName(planned.name).hold).map((planned) => planned.exerciseId)));
  for (const splitStrategy of ['Full Body', 'Upper/Lower', 'PPL']) {
    const meso = { weeks: 4, splitStrategy, sessionsPerWeek: 4, volumePreset: 'Hypertrophy', volumeRamp: false };
    // Choosing the holds adds them; the exercises counted in reps stay the same.
    assert.deepEqual(
      repsOnly(PlanningService.buildPersistedPlan({ ...meso, exercises: ids }, exercises)),
      repsOnly(PlanningService.buildPersistedPlan({ ...meso, exercises: repIds }, exercises)),
      splitStrategy
    );
  }

  const swaps = (name) => PlanningService.findAlternatives(exercises, byName(name)).map((exercise) => exercise.name);
  assert.ok(swaps('Leg Extension').includes('Isometric Knee Extension'));
  assert.ok(swaps('Calf Raise').includes('Isometric Calf Raise'));
  assert.deepEqual(getRepRangeOptions(byName('Isometric Knee Extension').id), []);
});

test('records and tonnage leave holds out', () => {
  const sets = [
    { exerciseName: 'Isometric Knee Extension', weight: 60, reps: 1, holdSeconds: 20, date: '2026-02-02T18:00:00.000Z' },
    { exerciseName: 'Leg Extension', weight: 50, reps: 10, holdSeconds: null, date: '2026-02-02T18:00:00.000Z' },
  ];
  assert.deepEqual(AnalyticsService.getPRs(sets).map((pr) => pr.exerciseName), ['Leg Extension']);
  assert.deepEqual(AnalyticsService.getWeeklyVolume(sets).map((week) => week.volume), [500]);
});
