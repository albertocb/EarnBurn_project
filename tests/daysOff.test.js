const test = require('node:test');
const assert = require('node:assert/strict');
const {
  addDaysOff, daysBetween, monthWeeks, removeDaysOff, toggleDayOff, upcomingRanges, withoutOldDays,
} = require('../.tmp-test/training/daysOff.js');
const { toLocalDayKey } = require('../.tmp-test/utils/date.js');

test('a tap marks a day and another one clears it, kept in order', () => {
  const marked = toggleDayOff(['2027-01-08'], '2027-01-05');
  assert.deepEqual(marked, ['2027-01-05', '2027-01-08']);
  assert.deepEqual(toggleDayOff(marked, '2027-01-08'), ['2027-01-05']);
});

test('a range has both ends, in either order, across months, leap days and clock changes', () => {
  assert.deepEqual(daysBetween('2027-02-02', '2027-01-30'), ['2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02']);
  assert.equal(daysBetween('2028-02-28', '2028-03-01').length, 3);
  assert.equal(daysBetween('2027-01-01', '2027-12-31').length, 365);
  assert.deepEqual(daysBetween('2027-01-05', '2027-01-05'), ['2027-01-05']);
});

test('a range over days already marked does not repeat them', () => {
  assert.deepEqual(addDaysOff(['2027-01-06', '2027-01-20'], '2027-01-05', '2027-01-07'),
    ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-20']);
});

test('days in a row are listed together, from today on', () => {
  const days = ['2027-01-03', '2027-01-04', '2027-01-05', '2027-01-31', '2027-02-01', '2027-02-10'];
  const ranges = upcomingRanges(days, new Date(2027, 0, 4, 22, 0));
  assert.deepEqual(ranges, [
    { start: '2027-01-04', end: '2027-01-05', days: 2 },
    { start: '2027-01-31', end: '2027-02-01', days: 2 },
    { start: '2027-02-10', end: '2027-02-10', days: 1 },
  ]);
  assert.deepEqual(removeDaysOff(days, ranges[1]), ['2027-01-03', '2027-01-04', '2027-01-05', '2027-02-10']);
});

test('days older than last month are dropped', () => {
  assert.deepEqual(withoutOldDays(['2026-11-30', '2026-12-01', '2027-01-20'], new Date(2027, 0, 4)), ['2026-12-01', '2027-01-20']);
});

test('a month is laid out from Monday, in whole weeks', () => {
  const weeks = monthWeeks(2027, 0); // 1 January 2027 is a Friday.
  assert.deepEqual(weeks[0].map((day) => day && day.getDate()), [null, null, null, null, 1, 2, 3]);
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(toLocalDayKey(weeks.flat().filter(Boolean).at(-1)), '2027-01-31');
});
