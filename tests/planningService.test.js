const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks } = require('./helpers/sqlite');

installAppMocks();

const { exercises } = require('../.tmp-test/data/exercises.js');
const { PlanningService } = require('../.tmp-test/services/planningService.js');
const { getRecommendedExerciseIds } = require('../.tmp-test/training/recommendedExercises.js');

const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
const SPLITS = ['Full Body', 'Upper/Lower', 'PPL'];
const SESSION_COUNTS = [3, 4, 5, 6, 7];

const baseMesocycle = {
  id: 'meso-1',
  name: 'Base',
  weeks: 4,
  focus: 'Hypertrophy',
  progressionModel: 'Linear',
  splitStrategy: 'PPL',
  sessionsPerWeek: 5,
  volumePreset: 'Hypertrophy',
  volumeRamp: true,
  targetRir: 2,
};

// A catalog without muscle data, as an older or third-party list would be.
const bareCatalog = [
  { id: 'sq', name: 'Squat', description: '', group: 'Lower', pattern: 'Squat' },
  { id: 'rdl', name: 'RDL', description: '', group: 'Lower', pattern: 'Hinge' },
  { id: 'bp', name: 'Bench', description: '', group: 'Upper', pattern: 'Push' },
  { id: 'ohp', name: 'OHP', description: '', group: 'Upper', pattern: 'Push' },
  { id: 'row', name: 'Row', description: '', group: 'Upper', pattern: 'Pull' },
  { id: 'pu', name: 'Pull Up', description: '', group: 'Upper', pattern: 'Pull' },
  { id: 'curl', name: 'Curl', description: '', group: 'Upper', pattern: 'Isolation' },
  { id: 'le', name: 'Leg Ext', description: '', group: 'Lower', pattern: 'Isolation' },
];

/** Every split and weekly frequency, with the app's recommended selection and with none. */
function everyPlan() {
  const plans = [];
  for (const splitStrategy of SPLITS) {
    for (const sessionsPerWeek of SESSION_COUNTS) {
      const recommended = getRecommendedExerciseIds({ splitStrategy, focus: 'Hypertrophy', sessionsPerWeek });
      for (const [selection, ids] of [['recommended', recommended], ['none', []]]) {
        const meso = { ...baseMesocycle, splitStrategy, sessionsPerWeek, exercises: ids };
        plans.push({
          label: `${splitStrategy} x${sessionsPerWeek}, selection: ${selection}`,
          meso,
          selection,
          plan: PlanningService.buildPersistedPlan(meso, exercises),
        });
      }
    }
  }
  return plans;
}

const primeMuscle = (exerciseId) => byId.get(exerciseId).primaryMuscles[0];

test('generateMicrocycles returns work weeks plus deload week', () => {
  const micros = PlanningService.generateMicrocycles(baseMesocycle);

  assert.equal(micros.length, 5);
  assert.equal(PlanningService.getCalendarWeekCount(4), 5);
  assert.equal(micros[0].isDeload, false);
  assert.equal(micros[4].isDeload, true);
  assert.equal(PlanningService.isDeloadWeekIndex(4, 4), true);
  assert.equal(PlanningService.isDeloadWeekIndex(4, 3), false);
});

test('applyDeloadToScheme reduces sets and targetRpe', () => {
  const result = PlanningService.applyDeloadToScheme({ numSets: 5, targetRpe: 8 });

  assert.equal(result.numSets, 2);
  assert.equal(result.targetRpe, 6);
});

test('buildPersistedPlan writes calendar weeks with deload schemes', () => {
  const plan = PlanningService.buildPersistedPlan(baseMesocycle, bareCatalog);

  assert.equal(plan.length, 5);
  assert.equal(plan[4].isDeload, true);
  assert.equal(plan[0].sessions.length, 5);
  assert.ok(plan[0].sessions[0].exercises.length > 0);

  const workSets = plan[0].sessions[0].exercises[0].numSets;
  const deloadSets = plan[4].sessions[0].exercises[0].numSets;
  assert.ok(deloadSets <= workSets);
  assert.ok(deloadSets >= 1);
  assert.match(plan[4].sessions[0].name, /Deload/);
});

test('a catalog without muscle data still fills every session', () => {
  for (const splitStrategy of SPLITS) {
    const plan = PlanningService.buildPersistedPlan({ ...baseMesocycle, splitStrategy }, bareCatalog);
    for (const session of plan[0].sessions) {
      assert.ok(session.exercises.length >= 2, `${splitStrategy} ${session.name} is nearly empty`);
    }
  }
});

test('day names are unique within a week', () => {
  for (const { label, plan } of everyPlan()) {
    const names = plan[0].sessions.map((session) => session.name);
    assert.equal(new Set(names).size, names.length, `${label}: ${names.join(', ')}`);
  }

  const sevenDayPpl = PlanningService.getSplitTemplate({ splitStrategy: 'PPL', sessionsPerWeek: 7 });
  assert.deepEqual(sevenDayPpl.days.map((day) => day.name), [
    'Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B', 'Push C',
  ]);
  const fiveDayUpperLower = PlanningService.getSplitTemplate({ splitStrategy: 'Upper/Lower', sessionsPerWeek: 5 });
  assert.deepEqual(fiveDayUpperLower.days.map((day) => day.name), [
    'Upper A', 'Lower A', 'Upper B', 'Lower B', 'Upper C',
  ]);
});

test('no session lists the same exercise twice', () => {
  for (const { label, plan } of everyPlan()) {
    for (const week of plan) {
      for (const session of week.sessions) {
        const ids = session.exercises.map((exercise) => exercise.exerciseId);
        assert.equal(new Set(ids).size, ids.length, `${label}, ${session.name}`);
        assert.deepEqual(session.exercises.map((exercise) => exercise.order), ids.map((_, index) => index));
      }
    }
  }
});

test('every exercise belongs on the day it is planned for', () => {
  const PULLING = ['Biceps', 'Brachialis', 'Lats', 'Upper Back', 'Rear Delts', 'Traps'];
  const PRESSING = ['Chest', 'Upper Chest', 'Lower Chest', 'Triceps', 'Shoulders', 'Side Delts'];

  for (const { label, plan } of everyPlan()) {
    for (const session of plan[0].sessions) {
      for (const planned of session.exercises) {
        const exercise = byId.get(planned.exerciseId);
        const where = `${label}: ${exercise.name} on ${session.name}`;

        if (session.focus === 'Push') {
          assert.equal(exercise.group, 'Upper', where);
          assert.ok(!PULLING.includes(primeMuscle(exercise.id)), where);
        } else if (session.focus === 'Pull') {
          assert.equal(exercise.group, 'Upper', where);
          assert.ok(!PRESSING.includes(primeMuscle(exercise.id)), where);
        } else if (session.focus === 'Legs' || session.focus === 'Lower') {
          assert.ok(['Lower', 'Core'].includes(exercise.group), where);
        } else if (session.focus === 'Upper') {
          assert.equal(exercise.group, 'Upper', where);
        }
        assert.notEqual(exercise.group, 'Cardio', where);
      }
    }
  }
});

test('sessions are a full workout, led by compound lifts', () => {
  for (const { label, plan, selection } of everyPlan()) {
    for (const session of plan[0].sessions) {
      const where = `${label}, ${session.name}`;
      assert.ok(session.exercises.length >= 4, `${where} has ${session.exercises.length} exercises`);
      assert.ok(session.exercises.length <= 6, `${where} has ${session.exercises.length} exercises`);

      const first = byId.get(session.exercises[0].exerciseId);
      assert.ok(['Push', 'Pull', 'Squat', 'Hinge'].includes(first.pattern), `${where} opens with ${first.name}`);

      const totalSets = session.exercises.reduce((sum, exercise) => sum + exercise.numSets, 0);
      assert.ok(totalSets >= 10 && totalSets <= 24, `${where} has ${totalSets} sets (${selection})`);
    }
  }
});

test('the A and B days of a split are not copies of each other', () => {
  const plan = PlanningService.buildPersistedPlan(
    { ...baseMesocycle, splitStrategy: 'PPL', sessionsPerWeek: 6, exercises: [] },
    exercises
  );
  const ids = (name) => plan[0].sessions.find((s) => s.name === name).exercises.map((e) => e.exerciseId).join(',');

  assert.notEqual(ids('Push A'), ids('Push B'));
  assert.notEqual(ids('Pull A'), ids('Pull B'));
  assert.notEqual(ids('Legs A'), ids('Legs B'));
});

test('accessories respect the selection, main lifts are always filled', () => {
  const benchOnly = { ...baseMesocycle, splitStrategy: 'PPL', sessionsPerWeek: 3, exercises: ['2'] };
  const [push, pull, legs] = PlanningService.buildPersistedPlan(benchOnly, exercises)[0].sessions;

  assert.equal(push.exercises[0].exerciseId, '2');
  for (const session of [push, pull, legs]) {
    assert.equal(session.exercises.length, 2, `${session.name} should hold just its two main lifts`);
    for (const planned of session.exercises) {
      assert.notEqual(byId.get(planned.exerciseId).pattern, 'Isolation');
    }
  }
});

test('RIR starts easy and reaches the target in the last work week', () => {
  for (const targetRir of [0, 1, 2, 3]) {
    for (const weeks of [4, 5, 6, 7, 8]) {
      const meso = { ...baseMesocycle, weeks, targetRir };
      const rirs = Array.from({ length: weeks }, (_, week) => PlanningService.getWeekScheme(meso, week).rir);
      const where = `target ${targetRir}, ${weeks} weeks: ${rirs.join(' ')}`;

      assert.equal(rirs[0], 3, where);
      assert.equal(rirs[weeks - 1], targetRir, where);
      for (let i = 1; i < weeks; i++) assert.ok(rirs[i] <= rirs[i - 1], where);

      const deload = PlanningService.getWeekScheme(meso, weeks);
      assert.deepEqual(deload, { isDeload: true, rir: 4, targetRpe: 6, mainRamp: 0, accessoryRamp: 0 });
    }
  }

  assert.deepEqual(
    [0, 1, 2, 3].map((week) => PlanningService.getWeekScheme({ ...baseMesocycle, targetRir: 0 }, week).rir),
    [3, 2, 1, 0]
  );
  // A mesocycle saved before the target existed falls back to the default.
  assert.equal(PlanningService.getWeekScheme({ weeks: 4, volumeRamp: false }, 3).rir, 2);
});

test('the prescription states the sets, reps and RIR of its week', () => {
  const plan = PlanningService.buildPersistedPlan({ ...baseMesocycle, targetRir: 1 }, exercises);

  plan.forEach((week, weekIndex) => {
    const scheme = PlanningService.getWeekScheme({ ...baseMesocycle, targetRir: 1 }, weekIndex);
    for (const session of week.sessions) {
      for (const exercise of session.exercises) {
        assert.equal(exercise.prescription, `${exercise.numSets} sets • ${exercise.targetReps} reps @ ${scheme.rir} RIR`);
        assert.equal(exercise.targetRpe, 10 - scheme.rir);
      }
    }
  });
});

test('volume ramp adds sets through the block; without it every work week matches', () => {
  const setsPerWeek = (meso) => PlanningService.buildPersistedPlan(meso, exercises)
    .map((week) => week.sessions[0].exercises.reduce((sum, exercise) => sum + exercise.numSets, 0));

  for (const weeks of [4, 6, 8]) {
    const ramped = setsPerWeek({ ...baseMesocycle, weeks, volumeRamp: true });
    const work = ramped.slice(0, weeks);
    for (let i = 1; i < weeks; i++) assert.ok(work[i] >= work[i - 1], `ramp dips: ${work.join(' ')}`);
    assert.ok(work[weeks - 1] > work[0], `ramp is flat: ${work.join(' ')}`);
    assert.ok(ramped[weeks] < work[0], `deload is not lighter: ${ramped.join(' ')}`);

    const flat = setsPerWeek({ ...baseMesocycle, weeks, volumeRamp: false });
    assert.equal(new Set(flat.slice(0, weeks)).size, 1, `flat plan varies: ${flat.join(' ')}`);
    assert.equal(flat[0], work[0]);
  }
});

test('sets per exercise stay within sane bounds for every configuration', () => {
  for (const volumePreset of ['Hypertrophy', 'Strength']) {
    for (const splitStrategy of SPLITS) {
      for (const sessionsPerWeek of SESSION_COUNTS) {
        const meso = { ...baseMesocycle, weeks: 8, volumePreset, splitStrategy, sessionsPerWeek, exercises: [] };
        for (const week of PlanningService.buildPersistedPlan(meso, exercises)) {
          for (const session of week.sessions) {
            for (const exercise of session.exercises) {
              const where = `${volumePreset} ${splitStrategy} x${sessionsPerWeek} ${session.name} ${exercise.name}`;
              assert.ok(exercise.numSets >= 1 && exercise.numSets <= 6, `${where}: ${exercise.numSets} sets`);
              if (!week.isDeload) assert.ok(exercise.numSets >= 2, `${where}: ${exercise.numSets} sets`);
            }
          }
        }
      }
    }
  }
});

test('strength blocks use low reps on main lifts only', () => {
  const meso = { ...baseMesocycle, volumePreset: 'Strength', splitStrategy: 'Upper/Lower', sessionsPerWeek: 4, exercises: [] };
  const [upper] = PlanningService.buildPersistedPlan(meso, exercises)[0].sessions;

  assert.equal(upper.exercises[0].targetReps, '4-6');
  const last = upper.exercises[upper.exercises.length - 1];
  assert.equal(byId.get(last.exerciseId).pattern, 'Isolation');
  assert.equal(last.targetReps, '8-12');
});

test('findAlternatives only offers exercises for the same muscles', () => {
  const names = (id, limit) => PlanningService.findAlternatives(exercises, byId.get(id), limit).map((e) => e.name);

  const forCurl = PlanningService.findAlternatives(exercises, byId.get('15'));
  assert.ok(forCurl.length > 0);
  for (const alternative of forCurl) {
    assert.ok(alternative.primaryMuscles.includes('Biceps'), `${alternative.name} offered for Bicep Curl`);
  }

  const forBench = PlanningService.findAlternatives(exercises, byId.get('2'));
  assert.equal(forBench.length, 4);
  for (const alternative of forBench) {
    assert.notEqual(alternative.id, '2');
    assert.equal(alternative.pattern, 'Push');
  }
  // Closest match first: another chest-led press before a triceps-led one.
  assert.equal(forBench[0].name, 'Incline Dumbbell Press');

  // Holds of the same muscle are offered too: a swap is how they come into a plan.
  assert.deepEqual(names('17'), ['Smith Machine Calf Raise', 'Isometric Calf Raise']);
  assert.deepEqual(names('11'), ['Reverse Nordic Curl', 'Isometric Knee Extension', 'Barbell Squat', 'Leg Press']);
  assert.equal(names('2', 2).length, 2);
});

test('findAlternatives falls back to pattern when muscles are unknown', () => {
  const alternatives = PlanningService.findAlternatives(bareCatalog, bareCatalog[2]);
  assert.deepEqual(alternatives.map((exercise) => exercise.id), ['ohp']);
});
