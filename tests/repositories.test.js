const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks, migrate } = require('./helpers/sqlite');

installAppMocks();

const { db } = require('../.tmp-test/db/client.js');
const { resetDatabase } = require('../.tmp-test/db/reset.js');
const { exercises } = require('../.tmp-test/data/exercises.js');
const { athleteRepository } = require('../.tmp-test/repositories/athleteRepository.js');
const { programRepository } = require('../.tmp-test/repositories/programRepository.js');
const { workoutDayStatusRepository } = require('../.tmp-test/repositories/workoutDayStatusRepository.js');
const { workoutRepository } = require('../.tmp-test/repositories/workoutRepository.js');
const { PlanningService } = require('../.tmp-test/services/planningService.js');
const { rirForRange } = require('../.tmp-test/training/repRanges.js');

const raw = db.$client.raw;
const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

const PLAN_TABLES = ['mesocycles', 'microcycles', 'planned_sessions', 'planned_exercises', 'planned_set_schemes'];

function mesocycle(id, overrides = {}) {
  return {
    id,
    name: `Block ${id}`,
    weeks: 4,
    focus: 'Hypertrophy',
    progressionModel: 'Double Progression',
    splitStrategy: 'PPL',
    sessionsPerWeek: 6,
    volumeRamp: true,
    targetRir: 1,
    exercises: [],
    ...overrides,
  };
}

async function seedMesocycle(id, overrides) {
  const meso = mesocycle(id, overrides);
  await programRepository.addMesocycle('macro', meso, PlanningService.buildPersistedPlan(meso, exercises));
  return meso;
}

function workout(id, overrides = {}) {
  return {
    session: { id, date: '2026-02-02T18:00:00.000Z', durationMs: 3_600_000, durationSeconds: 3600 },
    sets: [
      { id: `${id}-0-0`, exerciseName: 'Bench Press', setOrder: 0, weight: 80, reps: 8, isWarmup: false },
      { id: `${id}-0-1`, exerciseName: 'Bench Press', setOrder: 1, weight: 80, reps: 7, isWarmup: false },
    ],
    ...overrides,
  };
}

function dayStatus(overrides = {}) {
  return {
    mesocycleId: 'a',
    week: '1',
    dayId: 'day-1',
    status: 'completed',
    totalExercises: 5,
    completedExercises: 5,
    skippedExercises: 0,
    completedAt: '2026-02-02T19:00:00.000Z',
    ...overrides,
  };
}

test.before(async () => {
  await migrate(db);
});

test.beforeEach(async () => {
  await resetDatabase();
  await programRepository.createMacrocycle({ id: 'macro', name: 'Plan', startDate: '2026-01-01T00:00:00.000Z', mesocycles: [] });
});

test('the client turns foreign keys on', () => {
  assert.equal(raw.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
});

test('addMesocycle stores the block and its whole plan', async () => {
  const meso = await seedMesocycle('a');

  const [macro] = await programRepository.getAllMacrocycles();
  assert.equal(macro.mesocycles.length, 1);
  assert.deepEqual(macro.mesocycles[0], { ...meso, splitId: undefined });

  assert.equal(count('microcycles'), 5);
  assert.equal(count('planned_sessions'), 30);
  assert.equal(count('planned_exercises'), count('planned_set_schemes'));

  const week = await programRepository.getMicrocyclePlan('a', 0);
  assert.equal(week.isDeload, false);
  assert.deepEqual(week.sessions.map((s) => s.name), ['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']);
  assert.deepEqual(week.sessions.map((s) => s.dayId), ['day-1', 'day-2', 'day-3', 'day-4', 'day-5', 'day-6']);

  for (const session of week.sessions) {
    assert.ok(session.exercises.length >= 4, `${session.name} has only ${session.exercises.length} exercises`);
    assert.deepEqual(session.exercises.map((e) => e.order), session.exercises.map((_, i) => i));
    for (const exercise of session.exercises) {
      assert.ok(exercise.numSets >= 2);
      assert.match(exercise.prescription, /sets • .* reps @ 3 RIR/);
      assert.equal(exercise.targetRpe, 7);
    }
  }

  const deload = await programRepository.getMicrocyclePlan('a', 4);
  assert.equal(deload.isDeload, true);
  assert.equal(await programRepository.getMicrocyclePlan('a', 5), null);
});

test('addMesocycle writes nothing when part of the plan cannot be stored', async () => {
  const meso = mesocycle('a');
  const plan = PlanningService.buildPersistedPlan(meso, exercises);
  // Two sessions on the same day collide on the planned session id.
  plan[2].sessions[1].dayOfWeek = plan[2].sessions[0].dayOfWeek;

  await assert.rejects(programRepository.addMesocycle('macro', meso, plan));
  for (const table of PLAN_TABLES) assert.equal(count(table), 0, `${table} kept rows from a failed insert`);
});

test('mesocycles keep their order after one in the middle is deleted', async () => {
  await seedMesocycle('a');
  await seedMesocycle('b');
  await seedMesocycle('c');
  await programRepository.deleteMesocycle('b');
  await seedMesocycle('d');

  const [macro] = await programRepository.getAllMacrocycles();
  assert.deepEqual(macro.mesocycles.map((m) => m.id), ['a', 'c', 'd']);

  const orders = raw.prepare('SELECT "order" FROM mesocycles ORDER BY "order"').all().map((r) => r.order);
  assert.equal(new Set(orders).size, 3);
});

test('deleting a macrocycle removes its plan and day statuses, not the training log', async () => {
  await seedMesocycle('a');
  await workoutRepository.saveWorkout(workout('s1', { dayStatus: dayStatus() }));

  await programRepository.deleteMacrocycle('macro');

  for (const table of ['macrocycles', ...PLAN_TABLES, 'workout_day_status']) {
    assert.equal(count(table), 0, `${table} was not emptied`);
  }
  assert.equal(count('workout_sessions'), 1);
  assert.equal(count('set_entries'), 2);
});

test('swapPlannedExercise changes one exercise of one week', async () => {
  await seedMesocycle('a');
  const before = await programRepository.getMicrocyclePlan('a', 0);
  const target = before.sessions[0].exercises[0];

  await programRepository.swapPlannedExercise(target.plannedExerciseId, { exerciseId: '55', name: 'Dips' });

  const after = await programRepository.getMicrocyclePlan('a', 0);
  assert.equal(after.sessions[0].exercises[0].exerciseId, '55');
  assert.equal(after.sessions[0].exercises[0].name, 'Dips');
  assert.equal(after.sessions[0].exercises[0].originalExerciseId, target.exerciseId);

  const nextWeek = await programRepository.getMicrocyclePlan('a', 1);
  assert.equal(nextWeek.sessions[0].exercises[0].exerciseId, target.exerciseId);
});

test('setRepRange changes one slot from a week to the end of the block, deload included', async () => {
  const meso = await seedMesocycle('reps');
  const targetReps = '20-30';
  const rirForWeek = (week, isDeload) => rirForRange(PlanningService.getWeekScheme(meso, week).rir, isDeload, targetReps);
  const first = (await programRepository.getMicrocyclePlan('reps', 0)).sessions[0];
  const slot = first.exercises[0];

  const changed = await programRepository.setRepRange({
    mesocycleId: 'reps', dayOfWeek: first.dayOfWeek, order: slot.order, fromWeek: 1, targetReps, rirForWeek,
  });
  assert.equal(changed, 4, 'weeks 2 to 4 and the deload');

  const weekOne = (await programRepository.getMicrocyclePlan('reps', 0)).sessions[0].exercises[0];
  assert.equal(weekOne.targetReps, slot.targetReps, 'weeks before the change keep their range');

  for (let week = 1; week <= 4; week++) {
    const plan = await programRepository.getMicrocyclePlan('reps', week);
    const [changedSlot, neighbour] = plan.sessions[0].exercises;
    const scheme = PlanningService.getWeekScheme(meso, week);
    const rir = scheme.isDeload ? scheme.rir : Math.min(scheme.rir, 2);
    assert.equal(changedSlot.targetReps, '20-30');
    assert.equal(changedSlot.prescription, `${changedSlot.numSets} sets • 20-30 reps @ ${rir} RIR`);
    assert.equal(changedSlot.targetRpe, 10 - rir);
    assert.notEqual(neighbour.targetReps, '20-30', 'other exercises of the day keep their range');
    assert.notEqual(plan.sessions[1].exercises[0].targetReps, '20-30', 'other days keep their range');
  }
});

test('setRepRange can change a single week', async () => {
  const meso = await seedMesocycle('one-week');
  const day = (await programRepository.getMicrocyclePlan('one-week', 0)).sessions[2];
  const order = day.exercises[1].order;
  const before = (await programRepository.getMicrocyclePlan('one-week', 3)).sessions[2].exercises[1];

  const changed = await programRepository.setRepRange({
    mesocycleId: 'one-week', dayOfWeek: day.dayOfWeek, order, fromWeek: 2, toWeek: 2, targetReps: '12-15',
    rirForWeek: (week, isDeload) => rirForRange(PlanningService.getWeekScheme(meso, week).rir, isDeload, '12-15'),
  });

  assert.equal(changed, 1);
  assert.equal((await programRepository.getMicrocyclePlan('one-week', 2)).sessions[2].exercises[1].targetReps, '12-15');
  assert.deepEqual((await programRepository.getMicrocyclePlan('one-week', 3)).sessions[2].exercises[1], before);
});

test('saveWorkout stores session, sets and day status together', async () => {
  await seedMesocycle('a');
  await workoutRepository.saveWorkout(workout('s1', { dayStatus: dayStatus() }));

  assert.deepEqual(await workoutRepository.getTrainingLog(), [
    { exerciseName: 'Bench Press', weight: 80, reps: 8, holdSeconds: null, setKind: null, date: '2026-02-02T18:00:00.000Z' },
    { exerciseName: 'Bench Press', weight: 80, reps: 7, holdSeconds: null, setKind: null, date: '2026-02-02T18:00:00.000Z' },
  ]);
  assert.deepEqual(await workoutDayStatusRepository.getStatusesForWeek('a', '1'), { 'day-1': dayStatus() });
});

test('saveWorkout keeps the exercises marked as not done, and how many there were', async () => {
  await seedMesocycle('a');
  await workoutRepository.saveWorkout(workout('s1', {
    skipped: [
      { id: 's1-skip-0', exerciseName: 'Lateral Raise', reason: 'time' },
      { id: 's1-skip-1', exerciseName: 'Leg Press', reason: 'equipment' },
    ],
    dayStatus: dayStatus({ completedExercises: 3, skippedExercises: 2 }),
  }));

  const rows = raw.prepare('SELECT workout_session_id, exercise_name, reason FROM skipped_exercises ORDER BY id').all();
  assert.deepEqual(rows.map((row) => ({ ...row })), [
    { workout_session_id: 's1', exercise_name: 'Lateral Raise', reason: 'time' },
    { workout_session_id: 's1', exercise_name: 'Leg Press', reason: 'equipment' },
  ]);
  assert.equal((await workoutDayStatusRepository.getStatusesForWeek('a', '1'))['day-1'].skippedExercises, 2);
  // Not doing an exercise is not a performance: last time's numbers stay the ones to beat.
  assert.deepEqual(Object.keys(await workoutRepository.getRecentPerformance(['Lateral Raise', 'Leg Press'], 1)), []);
});

test('saveWorkout stores nothing when a set cannot be written', async () => {
  await seedMesocycle('a');
  const broken = workout('s1', { dayStatus: dayStatus() });
  broken.sets[1].id = broken.sets[0].id;

  await assert.rejects(workoutRepository.saveWorkout(broken));

  assert.equal(count('workout_sessions'), 0);
  assert.equal(count('set_entries'), 0);
  assert.equal(count('workout_day_status'), 0);
});

test('a day status is tracked per mesocycle', async () => {
  await seedMesocycle('a');
  await seedMesocycle('b');
  await workoutRepository.saveWorkout(workout('s1', { dayStatus: dayStatus({ mesocycleId: 'a' }) }));

  assert.deepEqual(Object.keys(await workoutDayStatusRepository.getStatusesForWeek('a', '1')), ['day-1']);
  assert.deepEqual(await workoutDayStatusRepository.getStatusesForWeek('b', '1'), {});
  assert.equal((await workoutDayStatusRepository.getAllStatuses()).length, 1);
});

test('re-logging a day can complete it but never un-complete it', async () => {
  await seedMesocycle('a');
  const partial = dayStatus({ status: 'partial', completedExercises: 2 });

  await workoutRepository.saveWorkout(workout('s1', { dayStatus: partial }));
  assert.equal((await workoutDayStatusRepository.getStatusesForWeek('a', '1'))['day-1'].status, 'partial');

  await workoutRepository.saveWorkout(workout('s2', { dayStatus: dayStatus() }));
  assert.equal((await workoutDayStatusRepository.getStatusesForWeek('a', '1'))['day-1'].status, 'completed');

  await workoutRepository.saveWorkout(workout('s3', { dayStatus: partial }));
  const final = (await workoutDayStatusRepository.getStatusesForWeek('a', '1'))['day-1'];
  assert.equal(final.status, 'completed');
  assert.equal(final.completedExercises, 5);
  assert.equal(count('workout_sessions'), 3);
});

test('getRecentPerformance returns the latest sessions per exercise, newest first', async () => {
  await workoutRepository.saveWorkout(workout('old'));
  await workoutRepository.saveWorkout({
    session: { id: 'new', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      { id: 'new-0-1', exerciseName: 'Bench Press', setOrder: 1, weight: 82.5, reps: 6, isWarmup: false },
      { id: 'new-0-0', exerciseName: 'Bench Press', setOrder: 0, weight: 82.5, reps: 8, isWarmup: false },
      { id: 'new-w', exerciseName: 'Bench Press', setOrder: 2, weight: 40, reps: 10, isWarmup: true },
      { id: 'new-1-0', exerciseName: 'Pull Up', setOrder: 0, weight: 0, reps: 9, isWarmup: false },
    ],
  });

  const newest = { date: '2026-02-09T18:00:00.000Z', sets: [{ weight: 82.5, reps: 8 }, { weight: 82.5, reps: 6 }] };
  const older = { date: '2026-02-02T18:00:00.000Z', sets: [{ weight: 80, reps: 8 }, { weight: 80, reps: 7 }] };
  const pullUp = { date: '2026-02-09T18:00:00.000Z', sets: [{ weight: 0, reps: 9 }] };

  const names = ['Bench Press', 'Pull Up', 'Deadlift'];
  assert.deepEqual(await workoutRepository.getRecentPerformance(names, 1), { 'Bench Press': [newest], 'Pull Up': [pullUp] });
  assert.deepEqual(await workoutRepository.getRecentPerformance(names, 3), { 'Bench Press': [newest, older], 'Pull Up': [pullUp] });
  assert.deepEqual(await workoutRepository.getRecentPerformance([], 3), {});
});

test('getBestEstimatedMaxes keeps the best estimated 1RM per exercise, without warm-ups or holds', async () => {
  await workoutRepository.saveWorkout({
    session: { id: 'a', date: '2026-02-02T18:00:00.000Z' },
    sets: [
      { id: 'a-0', exerciseName: 'Bench Press', setOrder: 0, weight: 80, reps: 8, isWarmup: false },
      { id: 'a-w', exerciseName: 'Bench Press', setOrder: 1, weight: 120, reps: 5, isWarmup: true },
      { id: 'a-h', exerciseName: 'Isometric Knee Extension', setOrder: 0, weight: 60, reps: 1, holdSeconds: 30, isWarmup: false },
    ],
  });
  await workoutRepository.saveWorkout({
    session: { id: 'b', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      { id: 'b-0', exerciseName: 'Bench Press', setOrder: 0, weight: 90, reps: 3, isWarmup: false },
      { id: 'b-1', exerciseName: 'Bench Press', setOrder: 1, weight: 100, reps: 1, isWarmup: false },
    ],
  });

  // 80 × 8 estimates 101 kg (Epley), over 90 × 3 (99) and a single at 100.
  const names = ['Bench Press', 'Isometric Knee Extension', 'Deadlift'];
  assert.deepEqual(await workoutRepository.getBestEstimatedMaxes(names), { 'Bench Press': 101 });
  assert.deepEqual(await workoutRepository.getBestEstimatedMaxes([]), {});
});

test('a MyoReps set is stored part by part and read back as one set per activation', async () => {
  const name = 'Shallow Decline Weighted Sit-Ups';
  const part = (order, reps, setKind) =>
    ({ id: `m-${order}`, exerciseName: name, setOrder: order, weight: 10, reps, isWarmup: false, setKind });
  await workoutRepository.saveWorkout({
    session: { id: 'm', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      part(0, 18, 'myo-activation'), part(1, 6, 'myo-mini'), part(2, 5, 'myo-mini'), part(3, 5, 'myo-mini'),
      part(4, 4, 'myo-mini'), part(5, 3, 'myo-mini'),
      part(6, 15, 'myo-activation'), part(7, 4, 'myo-mini'),
    ],
  });

  assert.deepEqual(await workoutRepository.getRecentPerformance([name], 1), {
    [name]: [{ date: '2026-02-09T18:00:00.000Z', sets: [{ weight: 10, reps: 18, minis: [6, 5, 5, 4, 3] }, { weight: 10, reps: 15, minis: [4] }] }],
  });
  // Every part is a lifted set for the log; mini-sets never make a record.
  const log = await workoutRepository.getTrainingLog();
  assert.equal(log.length, 8);
  assert.deepEqual(log.slice(0, 2).map((set) => set.setKind), ['myo-activation', 'myo-mini']);
});

test('getBestEstimatedMaxes leaves mini-sets out', async () => {
  await workoutRepository.saveWorkout({
    session: { id: 'm', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      { id: 'm-0', exerciseName: 'Leg Extension', setOrder: 0, weight: 50, reps: 15, isWarmup: false, setKind: 'myo-activation' },
      // A typo that would otherwise estimate 1350 kg.
      { id: 'm-1', exerciseName: 'Leg Extension', setOrder: 1, weight: 900, reps: 15, isWarmup: false, setKind: 'myo-mini' },
    ],
  });

  // 50 × 15 estimates 75 kg (Epley).
  assert.deepEqual(await workoutRepository.getBestEstimatedMaxes(['Leg Extension']), { 'Leg Extension': 75 });
});

test('getLoggedExercisesSince lists each exercise once per session, from a date on, without warm-ups', async () => {
  await workoutRepository.saveWorkout(workout('old'));
  await workoutRepository.saveWorkout({
    session: { id: 'new', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      { id: 'new-0-0', exerciseName: 'Bench Press', setOrder: 0, weight: 82.5, reps: 8, isWarmup: false },
      { id: 'new-0-1', exerciseName: 'Bench Press', setOrder: 1, weight: 82.5, reps: 6, isWarmup: false },
      { id: 'new-w', exerciseName: 'Lateral Raise', setOrder: 0, weight: 5, reps: 15, isWarmup: true },
    ],
  });

  assert.deepEqual(await workoutRepository.getLoggedExercisesSince('2026-02-05T00:00:00.000Z'), [
    { exerciseName: 'Bench Press', date: '2026-02-09T18:00:00.000Z' },
  ]);
  assert.equal((await workoutRepository.getLoggedExercisesSince('2026-01-01T00:00:00.000Z')).length, 2);
});

test('getSetsSince lists working sets with their session, oldest first and in order', async () => {
  await workoutRepository.saveWorkout(workout('old'));
  await workoutRepository.saveWorkout({
    session: { id: 'new', date: '2026-02-09T18:00:00.000Z' },
    sets: [
      { id: 'new-0-1', exerciseName: 'Bench Press', setOrder: 1, weight: 82.5, reps: 6, isWarmup: false },
      { id: 'new-0-0', exerciseName: 'Bench Press', setOrder: 0, weight: 82.5, reps: 8, isWarmup: false },
      { id: 'new-w', exerciseName: 'Lateral Raise', setOrder: 0, weight: 5, reps: 15, isWarmup: true },
    ],
  });

  assert.deepEqual(await workoutRepository.getSetsSince('2026-02-05T00:00:00.000Z'), [
    { sessionId: 'new', date: '2026-02-09T18:00:00.000Z', exerciseName: 'Bench Press', setOrder: 0, weight: 82.5, reps: 8, holdSeconds: null, setKind: null },
    { sessionId: 'new', date: '2026-02-09T18:00:00.000Z', exerciseName: 'Bench Press', setOrder: 1, weight: 82.5, reps: 6, holdSeconds: null, setKind: null },
  ]);
  const all = await workoutRepository.getSetsSince('2026-01-01T00:00:00.000Z');
  assert.equal(all[0].sessionId, 'old');
});

test('discomfort is saved with its session, and a later session answers how it was the next morning', async () => {
  await workoutRepository.saveWorkout(workout('s1', {
    discomfort: [
      {
        id: 'r1', kind: 'exercise', exerciseName: 'Bench Press', region: 'elbow', side: 'left', spot: 'inside',
        intensity: 'moderate', score: 5, easedWithWarmup: true, note: 'Only at the bottom',
      },
      { id: 'r2', kind: 'morning', region: 'knee', side: 'right', trend: 'same' },
    ],
  }));
  await workoutRepository.saveWorkout({
    session: { id: 's2', date: '2026-02-05T18:00:00.000Z' },
    sets: [],
    followUps: [{ reportId: 'r1', nextMorning: 'fine' }],
    discomfort: [{ id: 'r3', kind: 'spot', region: 'lowerBack' }],
  });

  const reports = await workoutRepository.getDiscomfortSince('2026-02-01T00:00:00.000Z');
  assert.deepEqual(reports.map((report) => report.id), ['r3', 'r1', 'r2']);
  assert.deepEqual(reports[1], {
    id: 'r1', sessionId: 's1', date: '2026-02-02T18:00:00.000Z', kind: 'exercise', exerciseName: 'Bench Press',
    region: 'elbow', side: 'left', spot: 'inside', intensity: 'moderate', score: 5, easedWithWarmup: true,
    trend: undefined, nextMorning: 'fine', note: 'Only at the bottom',
  });
  assert.deepEqual(reports[0], {
    id: 'r3', sessionId: 's2', date: '2026-02-05T18:00:00.000Z', kind: 'spot', exerciseName: undefined,
    region: 'lowerBack', side: undefined, spot: undefined, intensity: undefined, score: undefined, easedWithWarmup: undefined,
    trend: undefined, nextMorning: undefined, note: undefined,
  });
  assert.deepEqual((await workoutRepository.getDiscomfortSince('2026-02-04T00:00:00.000Z')).map((report) => report.id), ['r3']);
  // The history has every report, however old, read the same way.
  assert.deepEqual(await workoutRepository.getDiscomfortHistory(), reports);

  await resetDatabase();
  assert.equal(count('discomfort_reports'), 0);
});

test('the profile is a single row that later saves update', async () => {
  assert.equal(await athleteRepository.getProfile(), null);

  const profile = { name: 'Alba', age: 30, height: 170, weight: 64.5, bodyFat: 20, units: 'metric', sex: 'female' };
  await athleteRepository.updateProfile(profile);
  await athleteRepository.updateProfile({ ...profile, weight: 63.8, units: 'imperial' });

  assert.equal(count('athlete_profile'), 1);
  assert.deepEqual(await athleteRepository.getProfile(), { ...profile, weight: 63.8, units: 'imperial' });
});

test('body metrics keep one entry per day', async () => {
  raw.exec(`INSERT INTO body_metrics (date, weight, body_fat) VALUES ('2026-02-03T08:15:00.000Z', 70, 18)`);

  await athleteRepository.saveMetricForDay({ date: '2026-02-02', weight: 71, bodyFat: 18 });
  await athleteRepository.saveMetricForDay({ date: '2026-02-03', weight: 70.4, bodyFat: 17.5 });
  await athleteRepository.saveMetricForDay({ date: '2026-02-03', weight: 70.2, bodyFat: 17.5 });

  assert.deepEqual(await athleteRepository.getHistory(), [
    { date: '2026-02-03', weight: 70.2, bodyFat: 17.5 },
    { date: '2026-02-02', weight: 71, bodyFat: 18 },
  ]);
});

test('resetDatabase empties every table', async () => {
  await seedMesocycle('a');
  await workoutRepository.saveWorkout(workout('s1', {
    skipped: [{ id: 's1-skip-0', exerciseName: 'Leg Press', reason: 'unwell' }],
    dayStatus: dayStatus(),
  }));
  await athleteRepository.updateProfile({ name: 'Alba', age: 30, height: 170, weight: 64, bodyFat: 20, units: 'metric', sex: 'female' });
  await athleteRepository.saveMetricForDay({ date: '2026-02-03', weight: 64, bodyFat: 20 });

  await resetDatabase();

  const tables = ['macrocycles', ...PLAN_TABLES, 'workout_day_status', 'workout_sessions', 'set_entries', 'skipped_exercises', 'athlete_profile', 'body_metrics'];
  for (const table of tables) assert.equal(count(table), 0, `${table} was not emptied`);
});

test('a hold is saved with the seconds of each contraction and read back with them', async () => {
  await workoutRepository.saveWorkout(workout('s1', {
    sets: [
      { id: 's1-0-0', exerciseName: 'Isometric Calf Raise', setOrder: 0, weight: 0, reps: 4, holdSeconds: 3, isWarmup: false },
      { id: 's1-0-1', exerciseName: 'Isometric Calf Raise', setOrder: 1, weight: 0, reps: 2, holdSeconds: 3, isWarmup: false },
      { id: 's1-1-0', exerciseName: 'Leg Press', setOrder: 0, weight: 120, reps: 10, isWarmup: false },
    ],
  }));

  const recent = await workoutRepository.getRecentPerformance(['Isometric Calf Raise', 'Leg Press'], 1);
  assert.deepEqual(recent['Isometric Calf Raise'][0].sets, [
    { weight: 0, reps: 4, seconds: 3 },
    { weight: 0, reps: 2, seconds: 3 },
  ]);
  assert.deepEqual(recent['Leg Press'][0].sets, [{ weight: 120, reps: 10 }], 'a set of reps has no seconds');
  assert.deepEqual(
    (await workoutRepository.getTrainingLog()).map((entry) => entry.holdSeconds).sort(),
    [3, 3, null]
  );
});

test('addMesocycles writes chained blocks in order after the ones already there, each with its plan', async () => {
  await seedMesocycle('a');
  const blocks = [mesocycle('b'), mesocycle('c', { focus: 'HighRep', weeks: 3 })]
    .map((meso) => ({ meso, plan: PlanningService.buildPersistedPlan(meso, exercises) }));
  await programRepository.addMesocycles('macro', blocks);

  const [macro] = await programRepository.getAllMacrocycles();
  assert.deepEqual(macro.mesocycles.map((m) => m.id), ['a', 'b', 'c']);
  assert.equal(macro.mesocycles[2].focus, 'HighRep');
  assert.ok(await programRepository.getMicrocyclePlan('c', 3));
  assert.equal(await programRepository.getMicrocyclePlan('c', 4), null);
});

test('addMesocycles writes no block when one of them cannot be stored', async () => {
  const good = mesocycle('b');
  const bad = mesocycle('c');
  const badPlan = PlanningService.buildPersistedPlan(bad, exercises);
  badPlan[1].sessions[1].dayOfWeek = badPlan[1].sessions[0].dayOfWeek;

  await assert.rejects(programRepository.addMesocycles('macro', [
    { meso: good, plan: PlanningService.buildPersistedPlan(good, exercises) },
    { meso: bad, plan: badPlan },
  ]));
  for (const table of PLAN_TABLES) assert.equal(count(table), 0, `${table} kept rows from a failed insert`);
});

test('sessions come with their place in the plan, and stay when their block is deleted', async () => {
  await resetDatabase();
  await programRepository.createMacrocycle({ id: 'macro', name: 'Plan', startDate: '2026-01-01', mesocycles: [] });
  await seedMesocycle('a');
  const inPlan = workout('w1');
  inPlan.session.plannedSessionId = 'a-week-1-d2';
  inPlan.session.warmupMs = 540_000;
  await workoutRepository.saveWorkout(inPlan);
  await workoutRepository.saveWorkout(workout('w2', { session: { id: 'w2', date: '2026-02-03T18:00:00.000Z', durationSeconds: 1800 } }));

  assert.deepEqual(await workoutRepository.getSessionsSince('2026-02-01'), [
    { date: '2026-02-02T18:00:00.000Z', durationMin: 60, warmupMin: 9, mesocycleId: 'a', week: 2, dayIndex: 2 },
    { date: '2026-02-03T18:00:00.000Z', durationMin: 30, warmupMin: null, mesocycleId: null, week: null, dayIndex: null },
  ]);
  assert.equal((await workoutRepository.getSessionsSince('2026-02-03')).length, 1);

  await programRepository.deleteMesocycle('a');
  const [first] = await workoutRepository.getSessionsSince('2026-02-01');
  assert.deepEqual([first.mesocycleId, first.week, first.durationMin], [null, null, 60]);
});
