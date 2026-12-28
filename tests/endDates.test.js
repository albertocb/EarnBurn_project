const test = require('node:test');
const assert = require('node:assert/strict');

const { estimateEndDates } = require('../.tmp-test/training/endDates.js');
const { toLocalDayKey } = require('../.tmp-test/utils/date.js');

// Full Body, 3 sessions a week: 1 work week + deload = 6 sessions.
function block(id, overrides = {}) {
  return { id, weeks: 1, splitStrategy: 'Full Body', sessionsPerWeek: 3, ...overrides };
}

// Monday, Wednesday and Friday at 10:00.
const schedule = {
  enabled: true, daysChosen: true, weekdays: [1, 3, 5], sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15, skippedDay: null, daysOff: [],
};
const off = { ...schedule, enabled: false, daysChosen: false };

/** Monday 4 January 2027, before the session. */
const monday = new Date(2027, 0, 4, 9, 0);

function day(mesocycleId, week, n, completedAt = new Date(2026, 11, 1), status = 'completed') {
  return { mesocycleId, week: String(week), dayId: `day-${n}`, status, completedAt: completedAt.toISOString() };
}

const keys = (estimate) => Object.fromEntries(
  Object.entries(estimate.blocks).map(([id, date]) => [id, toLocalDayKey(date)])
);

test('each block ends on the gym day of its last session, one block after another', () => {
  const estimate = estimateEndDates({ mesocycles: [block('a'), block('b')] }, [], schedule, monday);
  // a: 4, 6, 8, 11, 13, 15 January; b: the six gym days after those.
  assert.deepEqual(keys(estimate), { a: '2027-01-15', b: '2027-01-29' });
  assert.equal(toLocalDayKey(estimate.season), '2027-01-29');
  assert.equal(estimate.fromSchedule, true);
});

test('missing a session moves every date later', () => {
  const macro = { mesocycles: [block('a'), block('b')] };
  // Tuesday: Monday went by with nothing logged.
  const estimate = estimateEndDates(macro, [], schedule, new Date(2027, 0, 5, 9, 0));
  assert.deepEqual(keys(estimate), { a: '2027-01-18', b: '2027-02-01' });
});

test('today does not count once trained, given up or too late', () => {
  const macro = { mesocycles: [block('a')] };
  const trained = [day('a', 1, 1, new Date(2027, 0, 4, 8, 0))];
  // Five left, from Wednesday.
  assert.deepEqual(keys(estimateEndDates(macro, trained, schedule, monday)), { a: '2027-01-15' });
  const skipped = { ...schedule, skippedDay: '2027-01-04' };
  assert.deepEqual(keys(estimateEndDates(macro, [], skipped, monday)), { a: '2027-01-18' });
  const evening = new Date(2027, 0, 4, 20, 0);
  assert.deepEqual(keys(estimateEndDates(macro, [], schedule, evening)), { a: '2027-01-18' });
});

test('only completed days count as done, and finished blocks have no date', () => {
  const macro = { mesocycles: [block('a'), block('b')] };
  const all = [1, 2].flatMap((week) => [1, 2, 3].map((n) => day('a', week, n)));
  const estimate = estimateEndDates(macro, [...all, day('b', 1, 1, undefined, 'partial')], schedule, monday);
  assert.deepEqual(keys(estimate), { b: '2027-01-15' });

  const finished = estimateEndDates({ mesocycles: [block('a')] }, all, schedule, monday);
  assert.deepEqual(finished.blocks, {});
  assert.equal(finished.season, null);
});

test('without a schedule, sessions are spread over the week', () => {
  const macro = { mesocycles: [block('a'), block('b')] };
  const estimate = estimateEndDates(macro, [], off, monday);
  // Two weeks each, the first one starting today.
  assert.deepEqual(keys(estimate), { a: '2027-01-17', b: '2027-01-31' });
  assert.equal(estimate.fromSchedule, false);
  assert.equal(estimateEndDates(macro, [], { ...schedule, weekdays: [] }, monday).fromSchedule, false);
});

test('chosen gym days count with the reminders off', () => {
  const macro = { mesocycles: [block('a'), block('b')] };
  const quiet = { ...schedule, enabled: false };
  // The evening: without reminders the start time does not take today away.
  const estimate = estimateEndDates(macro, [], quiet, new Date(2027, 0, 4, 20, 0));
  assert.deepEqual(keys(estimate), { a: '2027-01-15', b: '2027-01-29' });
  assert.equal(estimate.fromSchedule, true);
});

test('days off move the dates later, with and without a schedule', () => {
  const macro = { mesocycles: [block('a')] };
  // Away from Wednesday 6 to Tuesday 12: two gym days less.
  const daysOff = ['06', '07', '08', '09', '10', '11', '12'].map((d) => `2027-01-${d}`);
  assert.deepEqual(keys(estimateEndDates(macro, [], { ...schedule, daysOff }, monday)), { a: '2027-01-22' });
  // Days without gym change nothing.
  assert.deepEqual(keys(estimateEndDates(macro, [], { ...schedule, daysOff: ['2027-01-05'] }, monday)), { a: '2027-01-15' });
  // Spread over the week: a week later.
  assert.deepEqual(keys(estimateEndDates(macro, [], { ...off, daysOff }, monday)), { a: '2027-01-24' });
});

test('today as a day off does not count, and training on it anyway does', () => {
  const macro = { mesocycles: [block('a')] };
  const daysOff = ['2027-01-04'];
  const trained = [day('a', 1, 1, new Date(2027, 0, 4, 8, 0))];
  assert.deepEqual(keys(estimateEndDates(macro, [], { ...schedule, daysOff }, monday)), { a: '2027-01-18' });
  assert.deepEqual(keys(estimateEndDates(macro, trained, { ...schedule, daysOff }, monday)), { a: '2027-01-15' });
  assert.deepEqual(
    keys(estimateEndDates(macro, trained, { ...off, daysOff }, monday)),
    keys(estimateEndDates(macro, trained, off, monday))
  );
});
