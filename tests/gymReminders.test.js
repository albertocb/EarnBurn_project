const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_GYM_SCHEDULE,
  formatClock,
  planReminders,
  reminderTimes,
  trainedOn,
  upcomingSessions,
} = require('../.tmp-test/training/gymReminders.js');

const schedule = { ...DEFAULT_GYM_SCHEDULE, enabled: true, weekdays: [1, 3, 5] };
// Monday 14 Dec 2026, 08:00 local time.
const monday = new Date(2026, 11, 14, 8, 0);
const at = (date) => `${date.getDate()} ${formatClock(date.getHours() * 60 + date.getMinutes())}`;

test('reminders count back from the session: 12:30 with 20 min to travel and 20 to get ready', () => {
  const times = reminderTimes(schedule);
  assert.equal(formatClock(times.leave), '12:10');
  assert.equal(formatClock(times.prepare), '11:50');
});

test('each gym day gets the next session of the plan, both reminders', () => {
  const reminders = planReminders({ schedule, now: monday, upcoming: ['Push A', 'Pull A', 'Legs A'], trainedToday: false, days: 7 });
  assert.deepEqual(
    reminders.map((r) => [r.kind, at(r.at), r.dayName]),
    [
      ['prepare', '14 11:50', 'Push A'],
      ['leave', '14 12:10', 'Push A'],
      ['prepare', '16 11:50', 'Pull A'],
      ['leave', '16 12:10', 'Pull A'],
      ['prepare', '18 11:50', 'Legs A'],
      ['leave', '18 12:10', 'Legs A'],
    ]
  );
  assert.equal(new Set(reminders.map((r) => r.id)).size, reminders.length);
});

test('past reminders are left out, but today keeps its session while the athlete may still go', () => {
  const noon = new Date(2026, 11, 14, 12, 0);
  const reminders = planReminders({ schedule, now: noon, upcoming: ['Push A', 'Pull A'], trainedToday: false, days: 3 });
  assert.deepEqual(reminders.map((r) => [r.kind, at(r.at), r.dayName]), [
    ['leave', '14 12:10', 'Push A'],
    ['prepare', '16 11:50', 'Pull A'],
    ['leave', '16 12:10', 'Pull A'],
  ]);
});

test('a day long past its start with nothing logged passes its session on', () => {
  const evening = new Date(2026, 11, 14, 20, 0);
  const reminders = planReminders({ schedule, now: evening, upcoming: ['Push A', 'Pull A'], trainedToday: false, days: 3 });
  assert.deepEqual(reminders.map((r) => r.dayName), ['Push A', 'Push A']);
});

test('a day already trained is skipped without taking a session', () => {
  const reminders = planReminders({ schedule, now: monday, upcoming: ['Pull A'], trainedToday: true, days: 3 });
  assert.deepEqual(reminders.map((r) => [at(r.at), r.dayName]), [['16 11:50', 'Pull A'], ['16 12:10', 'Pull A']]);
});

test('past the end of the plan the reminders still come, without a session name', () => {
  const reminders = planReminders({ schedule, now: monday, upcoming: [], trainedToday: false, days: 1 });
  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].dayName, null);
});

test('off, or with no days, nothing is scheduled', () => {
  assert.deepEqual(planReminders({ schedule: { ...schedule, enabled: false }, now: monday, upcoming: [], trainedToday: false }), []);
  assert.deepEqual(planReminders({ schedule: { ...schedule, weekdays: [] }, now: monday, upcoming: [], trainedToday: false }), []);
});

test('getting ready before midnight for an early session falls on the day before', () => {
  const early = { ...schedule, weekdays: [3], sessionStart: 0 * 60 + 30, travelMinutes: 20, prepMinutes: 30 };
  const reminders = planReminders({ schedule: early, now: monday, upcoming: ['Push A'], trainedToday: false, days: 3 });
  assert.deepEqual(reminders.map((r) => [r.kind, at(r.at)]), [['prepare', '15 23:40'], ['leave', '16 00:10']]);
});

test('upcoming sessions skip the days already logged, in plan order', () => {
  const macro = {
    id: 'macro', name: 'Plan', startDate: '2026-12-01',
    mesocycles: [{
      id: 'meso', name: 'Block', weeks: 1, focus: 'Hypertrophy', progressionModel: 'Linear',
      splitStrategy: 'Full Body', sessionsPerWeek: 3, volumePreset: 'Hypertrophy', volumeRamp: false, targetRir: 1,
    }],
  };
  const all = upcomingSessions(macro, []);
  assert.equal(all.length, 6); // 1 work week + the deload week, 3 days each
  const logged = [{ mesocycleId: 'meso', week: '1', dayId: 'day-1', completedAt: '2026-12-14T11:00:00.000Z' }];
  assert.deepEqual(upcomingSessions(macro, logged), all.slice(1));
  assert.deepEqual(upcomingSessions(undefined, logged), []);
});

test('trainedOn compares calendar days in local time', () => {
  const logged = [{ mesocycleId: 'm', week: '1', dayId: 'day-1', completedAt: new Date(2026, 11, 14, 13, 0).toISOString() }];
  assert.equal(trainedOn(monday, logged), true);
  assert.equal(trainedOn(new Date(2026, 11, 15, 8, 0), logged), false);
});
