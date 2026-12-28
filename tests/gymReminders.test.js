const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_GYM_SCHEDULE,
  formatClock,
  planReminders,
  reminderTimes,
  todaySession,
  trainedOn,
  upcomingSessions,
} = require('../.tmp-test/training/gymReminders.js');

const schedule = { ...DEFAULT_GYM_SCHEDULE, enabled: true, weekdays: [1, 3, 5], sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15 };
// Monday 14 Dec 2026, 08:00 local time.
const monday = new Date(2026, 11, 14, 8, 0);
const at = (date) => `${date.getDate()} ${formatClock(date.getHours() * 60 + date.getMinutes())}`;

test('reminders count back from the session: 10:00 with 15 min to travel and 15 to get ready', () => {
  const times = reminderTimes(schedule);
  assert.equal(formatClock(times.leave), '09:45');
  assert.equal(formatClock(times.prepare), '09:30');
});

test('each gym day gets the next session of the plan, both reminders', () => {
  const reminders = planReminders({ schedule, now: monday, upcoming: ['Push A', 'Pull A', 'Legs A'], trainedToday: false, days: 7 });
  assert.deepEqual(
    reminders.map((r) => [r.kind, at(r.at), r.dayName]),
    [
      ['prepare', '14 09:30', 'Push A'],
      ['leave', '14 09:45', 'Push A'],
      ['prepare', '16 09:30', 'Pull A'],
      ['leave', '16 09:45', 'Pull A'],
      ['prepare', '18 09:30', 'Legs A'],
      ['leave', '18 09:45', 'Legs A'],
    ]
  );
  assert.equal(new Set(reminders.map((r) => r.id)).size, reminders.length);
});

test('past reminders are left out, but today keeps its session while the athlete may still go', () => {
  const noon = new Date(2026, 11, 14, 9, 35);
  const reminders = planReminders({ schedule, now: noon, upcoming: ['Push A', 'Pull A'], trainedToday: false, days: 3 });
  assert.deepEqual(reminders.map((r) => [r.kind, at(r.at), r.dayName]), [
    ['leave', '14 09:45', 'Push A'],
    ['prepare', '16 09:30', 'Pull A'],
    ['leave', '16 09:45', 'Pull A'],
  ]);
});

test('a day long past its start with nothing logged passes its session on', () => {
  const evening = new Date(2026, 11, 14, 20, 0);
  const reminders = planReminders({ schedule, now: evening, upcoming: ['Push A', 'Pull A'], trainedToday: false, days: 3 });
  assert.deepEqual(reminders.map((r) => r.dayName), ['Push A', 'Push A']);
});

test('a day already trained is skipped without taking a session', () => {
  const reminders = planReminders({ schedule, now: monday, upcoming: ['Pull A'], trainedToday: true, days: 3 });
  assert.deepEqual(reminders.map((r) => [at(r.at), r.dayName]), [['16 09:30', 'Pull A'], ['16 09:45', 'Pull A']]);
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
      splitStrategy: 'Full Body', sessionsPerWeek: 3, volumeRamp: false, targetRir: 1,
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

test('a day marked as skipped has no reminders and passes its session on at once', () => {
  const skipped = { ...schedule, skippedDay: '2026-12-14' };
  const input = { now: monday, upcoming: ['Push A', 'Pull A'], trainedToday: false, days: 3 };
  assert.deepEqual(
    planReminders({ ...input, schedule: skipped }).map((r) => [at(r.at), r.dayName]),
    [['16 09:30', 'Push A'], ['16 09:45', 'Push A']]
  );
  // Undone, the reminders are the ones of any gym day.
  assert.deepEqual(planReminders({ ...input, schedule: { ...skipped, skippedDay: null } }), planReminders({ ...input, schedule }));
  // The mark expires with its day.
  const wednesday = new Date(2026, 11, 16, 8, 0);
  assert.equal(planReminders({ ...input, schedule: skipped, now: wednesday, days: 1 }).length, 2);
});

test('today can be skipped until it is trained or it is too late to go', () => {
  const input = { schedule, now: monday, upcoming: ['Push A', 'Pull A'], trainedToday: false };
  assert.deepEqual(todaySession(input), { dayName: 'Push A', skipped: false, nextGymDay: new Date(2026, 11, 16) });
  assert.equal(todaySession({ ...input, schedule: { ...schedule, skippedDay: '2026-12-14' } }).skipped, true);
  assert.equal(todaySession({ ...input, upcoming: [] }).dayName, null);
  assert.equal(todaySession({ ...input, trainedToday: true }), null);
  assert.equal(todaySession({ ...input, now: new Date(2026, 11, 14, 13, 1) }), null);
  assert.equal(todaySession({ ...input, now: new Date(2026, 11, 15, 8, 0) }), null);
  assert.equal(todaySession({ ...input, schedule: { ...schedule, enabled: false } }), null);
});

test('a skipped session moves to the next gym day, a week later when there is only one', () => {
  const next = (weekdays, now) => todaySession({ schedule: { ...schedule, weekdays }, now, upcoming: [], trainedToday: false }).nextGymDay;
  assert.deepEqual(next([1, 5], new Date(2026, 11, 18, 8, 0)), new Date(2026, 11, 21));
  assert.deepEqual(next([1], monday), new Date(2026, 11, 21));
});

test('without a chosen start time nothing is scheduled and today is not given up', () => {
  const unset = { ...schedule, sessionStart: 0 };
  assert.deepEqual(planReminders({ schedule: unset, now: monday, upcoming: ['Push A'], trainedToday: false }), []);
  assert.equal(todaySession({ schedule: unset, now: new Date(2026, 11, 14, 23, 0), upcoming: ['Push A'], trainedToday: false }).skipped, false);
});

test('a day off has no reminders and its session waits for the next gym day', () => {
  const away = { ...schedule, daysOff: ['2026-12-14', '2026-12-16'] };
  const input = { now: monday, upcoming: ['Push A', 'Pull A'], trainedToday: false };
  assert.deepEqual(
    planReminders({ ...input, schedule: away, days: 8 }).map((r) => [at(r.at), r.dayName]),
    [['18 09:30', 'Push A'], ['18 09:45', 'Push A'], ['21 09:30', 'Pull A'], ['21 09:45', 'Pull A']]
  );
  assert.equal(todaySession({ ...input, schedule: away }), null);
  // Skipping today passes over the days off that follow.
  const next = todaySession({ ...input, schedule: { ...schedule, daysOff: ['2026-12-16', '2026-12-18'] } }).nextGymDay;
  assert.deepEqual(next, new Date(2026, 11, 21));
});
