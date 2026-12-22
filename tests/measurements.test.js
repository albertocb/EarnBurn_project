const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks, migrate } = require('./helpers/sqlite');

installAppMocks();

const { db } = require('../.tmp-test/db/client.js');
const { resetDatabase } = require('../.tmp-test/db/reset.js');
const { exercises } = require('../.tmp-test/data/exercises.js');
const { measurementRepository } = require('../.tmp-test/repositories/measurementRepository.js');
const {
  changeSinceBlock,
  changeSinceFirst,
  currentBlockStart,
  daysBetween,
  findSite,
  lastMeasuredDay,
  MEASUREMENT_SITES,
  pointsOf,
  sideDifference,
} = require('../.tmp-test/training/measurements.js');
const { averageWeeklySets, weeklySets } = require('../.tmp-test/training/muscleSets.js');
const { blockEndDays, measurementDue, nextReminderAt } = require('../.tmp-test/training/measurementReminder.js');
const { getCalendarWeekCount, getSplitTemplate } = require('../.tmp-test/services/planningService.js');
const { toLocalDayKey } = require('../.tmp-test/utils/date.js');

const noon = (day) => new Date(`${day}T12:00:00`).toISOString();
const point = (date, value) => ({ date, value });

test('a day keeps one value per place: saving again replaces it, null removes it, the rest stay', async () => {
  await migrate(db);
  await measurementRepository.saveDay('2026-12-01', { armLeft: 37.5, armRight: 38, waist: 84 });
  await measurementRepository.saveDay('2026-11-01', { waist: 85 });
  await measurementRepository.saveDay('2026-12-01', { armLeft: 37, waist: null });
  assert.deepEqual(await measurementRepository.getAll(), [
    { date: '2026-11-01', place: 'waist', valueCm: 85 },
    { date: '2026-12-01', place: 'armLeft', valueCm: 37 },
    { date: '2026-12-01', place: 'armRight', valueCm: 38 },
  ]);

  await resetDatabase();
  assert.deepEqual(await measurementRepository.getAll(), []);
});

test('every place belongs to one site, and paired ones have both sides', () => {
  const places = MEASUREMENT_SITES.flatMap((site) => site.places.map(({ place }) => place));
  assert.equal(new Set(places).size, places.length);
  assert.equal(places.length, 13);
  for (const site of MEASUREMENT_SITES) {
    assert.deepEqual(site.places.map(({ side }) => side), site.places.length === 1 ? [null] : ['left', 'right']);
  }
});

test('the change of the block starts at the measurement closest to its first day', () => {
  const points = [point('2026-09-01', 36), point('2026-10-30', 37), point('2026-11-30', 37.5), point('2026-12-20', 38.3)];
  const change = changeSinceBlock(points, '2026-11-03');
  assert.equal(change.from.date, '2026-10-30');
  assert.equal(change.delta, 1.3);
  assert.equal(change.withinError, false);
  // Measured a few days into the block: closer than the one before it.
  assert.equal(changeSinceBlock(points, '2026-11-28').from.date, '2026-11-30');
  assert.equal(changeSinceFirst(points).delta, 2.3);
});

test('no change without a block, a measurement inside it, or an earlier one', () => {
  const points = [point('2026-10-01', 36), point('2026-11-01', 37)];
  assert.equal(changeSinceBlock(points, null), null);
  assert.equal(changeSinceBlock(points, '2026-11-02'), null);
  assert.equal(changeSinceBlock(points.slice(1), '2026-10-15'), null);
  assert.equal(changeSinceBlock([], '2026-10-15'), null);
  assert.equal(changeSinceFirst(points.slice(1)), null);
});

test('up to 1 cm, either way, may be only the tape', () => {
  const change = (to) => changeSinceFirst([point('2026-10-01', 36), point('2026-11-01', to)]);
  assert.equal(change(37).withinError, true);
  assert.equal(change(35).withinError, true);
  assert.equal(change(37.1).withinError, false);
  // 36.1 - 36 is 0.10000000000000142 in binary.
  assert.equal(change(36.1).delta, 0.1);
});

test('sides are compared on the newest day with both', () => {
  const entries = [
    { date: '2026-11-01', place: 'armLeft', valueCm: 37 },
    { date: '2026-11-01', place: 'armRight', valueCm: 37.6 },
    { date: '2026-12-01', place: 'armRight', valueCm: 39 },
  ];
  assert.deepEqual(sideDifference(entries, findSite('arm')), { date: '2026-11-01', delta: -0.6 });
  assert.equal(sideDifference(entries, findSite('thigh')), null);
  assert.equal(sideDifference(entries, findSite('waist')), null);
  assert.equal(lastMeasuredDay(entries), '2026-12-01');
  assert.equal(lastMeasuredDay([]), null);
  assert.deepEqual(pointsOf([...entries].reverse(), 'armRight').map(({ value }) => value), [37.6, 39]);
});

test('the block starts on the first day trained of the block trained last', () => {
  const day = (iso) => toLocalDayKey(new Date(iso));
  const session = (date, mesocycleId) => ({ date: noon(date), mesocycleId });
  assert.equal(currentBlockStart([], day), null);
  assert.equal(currentBlockStart([session('2026-12-01', null)], day), null);
  assert.equal(currentBlockStart([
    session('2026-10-01', 'a'), session('2026-11-02', 'b'), session('2026-11-20', 'b'), session('2026-12-01', null),
  ], day), '2026-11-02');
});

test('a set counts 1 for the main muscle and half for a helper; MyoReps count 2, cardio and the rest none', () => {
  const set = (exerciseName, setKind = null) => ({ exerciseName, date: noon('2026-12-02'), setKind });
  const total = (log, group) => weeklySets(log, group, '2026-12-02', '2026-12-02')[0].sets;

  const bench = [set('Bench Press'), set('Bench Press')];
  assert.equal(total(bench, 'chest'), 2);
  assert.equal(total(bench, 'triceps'), 1);
  assert.equal(total(bench, 'shoulders'), 1);
  assert.equal(total(bench, 'back'), 0);
  // Lats and upper back are both the back: still one set.
  assert.equal(total([set('Barbell Row')], 'back'), 1);
  assert.equal(total([set('Cable Hammer Curl (Rope)')], 'biceps'), 1);
  assert.equal(total([set('Leg Extension', 'myo-activation'), set('Leg Extension', 'myo-mini'), set('Leg Extension', 'myo-mini')], 'quads'), 2);
  assert.equal(total([set('Treadmill Run')], 'quads'), 0);
  assert.equal(total([set('Something Else')], 'quads'), 0);
});

test('every group a tape is compared with is trained by some exercise', () => {
  const groups = new Set(MEASUREMENT_SITES.flatMap((site) => site.muscles));
  const log = exercises.map(({ name }) => ({ exerciseName: name, date: noon('2026-12-02') }));
  for (const group of groups) assert.ok(weeklySets(log, group, '2026-12-02', '2026-12-02')[0].sets > 0, group);
});

test('weeks without training are there with zero sets, and the average is between the two days', () => {
  const set = (day) => ({ exerciseName: 'Bicep Curl', date: noon(day) });
  const log = [set('2026-11-29'), set('2026-12-01'), set('2026-12-03'), set('2026-12-15')];
  assert.deepEqual(weeklySets(log, 'biceps', '2026-12-01', '2026-12-16'), [
    { week: '2026-11-30', sets: 2 }, { week: '2026-12-07', sets: 0 }, { week: '2026-12-14', sets: 1 },
  ]);
  // Trained on the 15th after measuring that morning: it belongs to the next measurement.
  assert.equal(averageWeeklySets(log, 'biceps', '2026-12-01', '2026-12-15'), 1);
  assert.equal(averageWeeklySets(log, 'biceps', '2026-12-01', '2026-12-05'), null);
});

test('it is time to measure after 4 weeks, or the day after a block ends if that is sooner', () => {
  assert.equal(measurementDue(null, ['2026-12-01']), null);
  assert.deepEqual(measurementDue('2026-12-01', []), { day: '2026-12-29', reason: 'weeks' });
  assert.deepEqual(measurementDue('2026-12-01', ['2026-10-01', '2026-12-18']), { day: '2026-12-19', reason: 'block' });
  // Measured only a few days before the block ended.
  assert.deepEqual(measurementDue('2026-12-10', ['2026-12-18']), { day: '2027-01-07', reason: 'weeks' });
  assert.equal(daysBetween('2026-03-20', '2026-04-17'), 28);
});

test('the reminder is at 9:00 on the day, then weekly until something is measured', () => {
  const due = { day: '2026-12-29', reason: 'weeks' };
  const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h);
  assert.deepEqual(nextReminderAt(due, at(2026, 12, 2)), at(2026, 12, 29));
  assert.deepEqual(nextReminderAt(due, at(2026, 12, 29, 10)), at(2027, 1, 5));
  // Opening the app in between does not bring it forward.
  assert.deepEqual(nextReminderAt(due, at(2027, 1, 1)), at(2027, 1, 5));
});

test('a block ends on the day its last session was logged', () => {
  const meso = { id: 'a', weeks: 1, splitStrategy: 'Full Body', sessionsPerWeek: 3 };
  const statuses = [];
  let dayOfMonth = 1;
  for (let week = 1; week <= getCalendarWeekCount(meso.weeks); week++) {
    for (let i = 0; i < getSplitTemplate(meso).daysPerWeek; i++) {
      statuses.push({ mesocycleId: 'a', week: String(week), status: 'completed', completedAt: noon(`2026-12-${String(dayOfMonth++).padStart(2, '0')}`) });
    }
  }
  const last = `2026-12-${String(dayOfMonth - 1).padStart(2, '0')}`;
  assert.deepEqual(blockEndDays([{ mesocycles: [meso] }], statuses), [last]);
  assert.deepEqual(blockEndDays([{ mesocycles: [meso] }], statuses.slice(1)), []);
});
