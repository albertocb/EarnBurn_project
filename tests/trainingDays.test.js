const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_GYM_SCHEDULE } = require('../.tmp-test/training/gymReminders.js');
const { buildTrainingDays, estimateSessionKcal, restingKcalPerHour } = require('../.tmp-test/training/trainingDays.js');

const block = (id, overrides = {}) => ({
  id, name: id, weeks: 1, focus: 'Hypertrophy', progressionModel: 'Linear',
  splitStrategy: 'PPL', sessionsPerWeek: 3, volumeRamp: false, targetRir: 1, ...overrides,
});
// Two weeks each: one of work and the deload.
const macro = {
  id: 'macro', name: 'Plan', startDate: new Date(2026, 11, 7).toISOString(),
  mesocycles: [block('a'), block('b', { focus: 'HighRep' })],
};
// Wednesday 16 Dec 2026, 08:00 local time. Gym on Monday, Wednesday and Friday at 10:00.
const now = new Date(2026, 11, 16, 8, 0);
const iso = (day, hour = 13) => new Date(2026, 11, day, hour, 0).toISOString();
const session = (day, overrides = {}) => ({ date: iso(day), durationMin: 60, warmupMin: 10, mesocycleId: 'a', week: 1, dayIndex: 0, ...overrides });
const status = (day, overrides = {}) => ({ mesocycleId: 'a', week: '1', dayId: 'day-1', status: 'completed', completedAt: iso(day), ...overrides });

const athlete = { weight: 80, height: 180, age: 30, sex: 'male' };

function build(overrides = {}) {
  const rows = buildTrainingDays({
    now,
    schedule: { ...DEFAULT_GYM_SCHEDULE, enabled: true, sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15 },
    macrocycles: [macro],
    activeMacrocycleId: 'macro',
    statuses: [],
    sessions: [],
    athlete,
    warmupEffort: 'moderate',
    localizeName: (name) => `~${name}`,
    ...overrides,
  });
  return { rows, on: (key) => rows.find((row) => row.date === key) };
}

test('one row per day, from 7 days ago to 28 ahead', () => {
  const { rows } = build();
  assert.equal(rows.length, 36);
  assert.equal(rows[0].date, '2026-12-09');
  assert.equal(rows.at(-1).date, '2027-01-13');
  assert.equal(new Set(rows.map((row) => row.date)).size, 36);
});

test('gym days ahead take the sessions of the plan in order, across blocks', () => {
  const { on } = build({ statuses: [status(14)], sessions: [session(14)] });
  assert.deepEqual(on('2026-12-16'), {
    date: '2026-12-16', is_training_day: true, planned_start_time: '10:00', session_name: '~Pull A',
    block_focus: 'hypertrophy', is_deload: false, block_week: 1, season_week: 1,
    status: 'planned', estimated_duration_min: 60, estimated_kcal: 226,
  });
  assert.equal(on('2026-12-18').session_name, '~Legs A');
  const deload = on('2026-12-21');
  assert.deepEqual([deload.session_name, deload.is_deload, deload.block_week], ['~Push A', true, 2]);
  const nextBlock = on('2026-12-28');
  assert.deepEqual([nextBlock.block_focus, nextBlock.block_week, nextBlock.season_week], ['high_rep', 1, 3]);
});

test('past the end of the plan gym days are still training days, unnamed', () => {
  const last = build().on('2027-01-13');
  assert.deepEqual([last.is_training_day, last.status, last.session_name, last.block_focus], [true, 'planned', null, null]);
});

test('a trained day is what was logged, also off schedule', () => {
  const { on } = build({ statuses: [status(15)], sessions: [session(15, { durationMin: 75.4 })] });
  const row = on('2026-12-15');
  assert.deepEqual([row.is_training_day, row.status, row.session_name, row.planned_start_time], [true, 'completed', '~Push A', null]);
  assert.deepEqual([row.estimated_duration_min, row.estimated_kcal], [75, 277]);
});

test('today, once trained, does not take another session', () => {
  const { on } = build({ now: new Date(2026, 11, 16, 14, 0), statuses: [status(16)], sessions: [session(16)] });
  assert.equal(on('2026-12-16').status, 'completed');
  assert.equal(on('2026-12-18').session_name, '~Pull A');
});

test('an attempt finished on a later day stays partial', () => {
  const { on } = build({ statuses: [status(15)], sessions: [session(14), session(15)] });
  assert.equal(on('2026-12-14').status, 'partial');
  assert.equal(on('2026-12-15').status, 'completed');
});

test('a session outside the plan counts as completed, without a place in it', () => {
  const { on } = build({ sessions: [session(14, { mesocycleId: null, week: null, dayIndex: null })] });
  const row = on('2026-12-14');
  assert.deepEqual([row.status, row.session_name, row.block_week], ['completed', null, null]);
});

test('two sessions on one day add up, and the longest names it', () => {
  const { on } = build({ sessions: [session(14, { durationMin: 20 }), session(14, { durationMin: 50, dayIndex: 1 })] });
  assert.deepEqual([on('2026-12-14').estimated_duration_min, on('2026-12-14').session_name], [70, '~Pull A']);
});

test('gym days gone by with nothing logged are skipped, but not before the plan began', () => {
  const late = { ...macro, startDate: new Date(2026, 11, 12).toISOString() };
  const { on } = build({ macrocycles: [late] });
  assert.equal(on('2026-12-11').status, 'rest');
  assert.equal(on('2026-12-14').status, 'skipped');
  assert.equal(on('2026-12-15').status, 'rest');
});

test('hours after the start with nothing logged, today is skipped and its session moves on', () => {
  const { on } = build({ now: new Date(2026, 11, 16, 20, 0) });
  assert.equal(on('2026-12-16').status, 'skipped');
  assert.equal(on('2026-12-18').session_name, '~Push A');
});

test('today is skipped as soon as the athlete says so, unless they train after all', () => {
  const schedule = { ...DEFAULT_GYM_SCHEDULE, enabled: true, sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15, skippedDay: '2026-12-16' };
  const { on } = build({ schedule });
  assert.deepEqual([on('2026-12-16').is_training_day, on('2026-12-16').status], [true, 'skipped']);
  assert.equal(on('2026-12-18').session_name, '~Push A');
  const trained = build({ schedule, statuses: [status(16)], sessions: [session(16)] });
  assert.equal(trained.on('2026-12-16').status, 'completed');
});

test('days without a session stay in the week of the last one', () => {
  const { on } = build();
  // Friday 18 ends week 1 only after three sessions: 16, 18 and 21. The deload starts on 23.
  assert.equal(on('2026-12-22').is_deload, false);
  assert.equal(on('2026-12-24').is_deload, true);
  // Before any session, the week of the next one.
  assert.equal(on('2026-12-09').block_week, 1);
});

test('without a schedule the days ahead are unknown, so they are left out', () => {
  const { rows, on } = build({ schedule: { ...DEFAULT_GYM_SCHEDULE, enabled: false }, statuses: [status(14)], sessions: [session(14)] });
  assert.equal(rows.length, 7);
  assert.equal(rows.at(-1).date, '2026-12-15');
  assert.equal(on('2026-12-14').status, 'completed');
  assert.equal(on('2026-12-11').status, 'rest');
});

test('a planned session is expected to last as usual, ignoring clocks left running', () => {
  const sessions = [session(7, { durationMin: 50 }), session(9, { durationMin: 70 }), session(11, { durationMin: 900 }), session(14, { durationMin: 1 })];
  const { on } = build({ sessions });
  assert.equal(on('2026-12-16').estimated_duration_min, 60);
  assert.equal(on('2026-12-11').estimated_duration_min, 60);
});

test('no history or no weight gives no estimate rather than a made-up one', () => {
  assert.equal(build().on('2026-12-16').estimated_duration_min, null);
  assert.equal(build().on('2026-12-16').estimated_kcal, null);
  assert.equal(build({ athlete: null, sessions: [session(14)] }).on('2026-12-14').estimated_kcal, null);
});

test('energy: warm-up and lifting apart, minus what this athlete burns at rest', () => {
  // At rest: (800 + 1125 - 150 + 5) / 24 = 74.2 kcal/h. Spent: 80 x (5 x 10 + 3.5 x 50) / 60 = 300.
  assert.equal(Math.round(restingKcalPerHour(athlete) * 10) / 10, 74.2);
  assert.equal(estimateSessionKcal(60, 10, 'moderate', athlete), 226);
  assert.equal(estimateSessionKcal(60, 0, 'hard', athlete), 206);
  // The same body burns less at rest when female, so the session adds a little more.
  assert.equal(estimateSessionKcal(60, 10, 'moderate', { ...athlete, sex: 'female' }), 233);
  // Without the sex, rest is 1 kcal per kg and hour.
  assert.equal(estimateSessionKcal(60, 10, 'moderate', { ...athlete, sex: null }), 220);
  // A warm-up longer than the session is cut to it.
  assert.equal(estimateSessionKcal(10, 30, 'moderate', { ...athlete, sex: null }), 53);
  // The harder the warm-up, the more it adds.
  assert.equal(estimateSessionKcal(60, 10, 'light', athlete), 206);
  assert.equal(estimateSessionKcal(60, 10, 'hard', athlete), 259);
});

test('the warm-up counts as stored, and as the countdown of the app when it was not', () => {
  const kcal = (warmupMin) => build({ sessions: [session(14, { warmupMin })] }).on('2026-12-14').estimated_kcal;
  assert.equal(kcal(null), kcal(10));
  assert.equal(kcal(0), 206);
  // Days ahead expect the usual warm-up.
  assert.equal(build({ sessions: [session(14, { warmupMin: 0 })] }).on('2026-12-16').estimated_kcal, 206);
});

test('days off are rest, not planned or missed, and their sessions wait', () => {
  const schedule = {
    ...DEFAULT_GYM_SCHEDULE, enabled: true, sessionStart: 10 * 60, daysOff: ['2026-12-14', '2026-12-16', '2026-12-18'],
  };
  const { on } = build({ schedule });
  for (const key of schedule.daysOff) {
    assert.deepEqual([on(key).status, on(key).is_training_day, on(key).session_name], ['rest', false, null]);
  }
  assert.equal(on('2026-12-21').session_name, '~Push A');
  // Training anyway wins.
  assert.equal(build({ schedule, statuses: [status(16)], sessions: [session(16)] }).on('2026-12-16').status, 'completed');
});
