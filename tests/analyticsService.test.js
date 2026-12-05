// Week boundaries depend on the device time zone; pin one that is ahead of UTC,
// where reading local dates through toISOString() goes wrong.
process.env.TZ = 'Europe/Madrid';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AnalyticsService } = require('../.tmp-test/services/analyticsService.js');

test('calculate1RM returns exact weight for single reps', () => {
  assert.equal(AnalyticsService.calculate1RM(100, 1), 100);
});

test('calculate1RM uses Epley and ignores sets without a rep', () => {
  assert.equal(AnalyticsService.calculate1RM(100, 5), 117);
  assert.equal(AnalyticsService.calculate1RM(100, 0), 0);
});

test('getPRs returns highest estimated 1RM per exercise', () => {
  const prs = AnalyticsService.getPRs([
    { exerciseName: 'Bench Press', weight: 100, reps: 5, date: '2026-01-01' },
    { exerciseName: 'Bench Press', weight: 105, reps: 3, date: '2026-01-08' },
    { exerciseName: 'Squat', weight: 140, reps: 5, date: '2026-01-08' },
  ]);

  const bench = prs.find((p) => p.exerciseName === 'Bench Press');
  const squat = prs.find((p) => p.exerciseName === 'Squat');

  assert.ok(bench);
  assert.ok(squat);
  assert.equal(bench.weight, AnalyticsService.calculate1RM(100, 5));
  assert.equal(squat.weight, AnalyticsService.calculate1RM(140, 5));
});

test('getPRs lists the newest record first and skips unloaded work', () => {
  const prs = AnalyticsService.getPRs([
    { exerciseName: 'Squat', weight: 140, reps: 5, date: '2026-01-02T18:00:00.000Z' },
    { exerciseName: 'Pull Up', weight: 0, reps: 10, date: '2026-01-20T18:00:00.000Z' },
    { exerciseName: 'Bench Press', weight: 100, reps: 5, date: '2026-01-09T18:00:00.000Z' },
  ]);

  assert.deepEqual(prs.map((pr) => pr.exerciseName), ['Bench Press', 'Squat']);
});

test('getPRs leaves out bodyweight exercises, whose weight is only the extra load', () => {
  const prs = AnalyticsService.getPRs([
    { exerciseName: 'Pull Up', weight: 5, reps: 6, date: '2026-01-20T18:00:00.000Z' },
    { exerciseName: 'Double Leg Drop (Abs)', weight: 2.5, reps: 12, date: '2026-01-20T18:00:00.000Z' },
    { exerciseName: 'Bench Press', weight: 100, reps: 5, date: '2026-01-09T18:00:00.000Z' },
  ]);

  assert.deepEqual(prs.map((pr) => pr.exerciseName), ['Bench Press']);
});

test('getPRs on an assisted machine keeps the least assistance, then the most reps', () => {
  const machine = 'Assisted Pull-Up Machine';
  const prs = AnalyticsService.getPRs([
    { exerciseName: machine, weight: 40, reps: 12, date: '2026-01-05T18:00:00.000Z' },
    { exerciseName: machine, weight: 30, reps: 6, date: '2026-01-12T18:00:00.000Z' },
    { exerciseName: machine, weight: 30, reps: 8, date: '2026-01-19T18:00:00.000Z' },
    { exerciseName: machine, weight: 30, reps: 7, date: '2026-01-26T18:00:00.000Z' },
    { exerciseName: machine, weight: 35, reps: 12, date: '2026-02-02T18:00:00.000Z' },
  ]);

  assert.deepEqual(prs, [
    { exerciseName: machine, weight: 30, date: '2026-01-19T18:00:00.000Z', estimated: false, assistedReps: 8 },
  ]);
});

test('getPRs counts an assisted set with no assistance, but not one without reps', () => {
  const machine = 'Assisted Pull-Up Machine';
  const prs = AnalyticsService.getPRs([
    { exerciseName: machine, weight: 10, reps: 8, date: '2026-01-05T18:00:00.000Z' },
    { exerciseName: machine, weight: 0, reps: 0, date: '2026-01-12T18:00:00.000Z' },
    { exerciseName: machine, weight: 0, reps: 3, date: '2026-01-19T18:00:00.000Z' },
  ]);

  assert.equal(prs[0].weight, 0);
  assert.equal(prs[0].assistedReps, 3);
});

test('getWeeklyVolume groups and sums tonnage by week', () => {
  const volume = AnalyticsService.getWeeklyVolume([
    { date: '2026-01-07T10:00:00.000Z', weight: 100, reps: 5 },
    { date: '2026-01-08T10:00:00.000Z', weight: 120, reps: 4 },
  ]);

  assert.equal(volume.length, 1);
  assert.equal(volume[0].volume, 980);
});

test('getWeeklyVolume runs Monday to Sunday in local time', () => {
  const volume = AnalyticsService.getWeeklyVolume([
    { date: '2026-01-05T11:00:00.000Z', weight: 100, reps: 1 }, // Monday noon in Madrid
    { date: '2026-01-10T23:30:00.000Z', weight: 100, reps: 1 }, // Sunday 00:30 in Madrid
    { date: '2026-01-11T09:00:00.000Z', weight: 100, reps: 1 }, // Sunday 10:00 in Madrid
    { date: '2026-01-11T23:30:00.000Z', weight: 50, reps: 1 }, // Monday 00:30 in Madrid: next week
    { date: '2025-12-29T12:00:00.000Z', weight: 20, reps: 1 }, // the Monday before
  ]);

  assert.deepEqual(volume, [
    { date: '2025-12-29', volume: 20 },
    { date: '2026-01-05', volume: 300 },
    { date: '2026-01-12', volume: 50 },
  ]);
});

test('getBodyCompTrends splits lean and fat mass, oldest first, without touching its input', () => {
  const history = [
    { date: '2026-02-10', weight: 80, bodyFat: 20 },
    { date: '2026-01-10', weight: 82, bodyFat: 0 },
  ];
  const snapshot = JSON.stringify(history);

  assert.deepEqual(AnalyticsService.getBodyCompTrends(history), [
    { date: '2026-01-10', weight: 82, bodyFat: 0, fatMass: 0, leanMass: 82 },
    { date: '2026-02-10', weight: 80, bodyFat: 20, fatMass: 16, leanMass: 64 },
  ]);
  assert.equal(JSON.stringify(history), snapshot);
});

test('getChange compares the latest entry with the one 30 days back', () => {
  const points = [
    { date: '2026-03-01', value: 80 },
    { date: '2026-01-10', value: 84 },
    { date: '2026-01-25', value: 82.5 },
    { date: '2026-02-20', value: 81 },
  ];

  // 30 days before 1 March is 30 January; the last entry on or before it is 25 January.
  assert.deepEqual(AnalyticsService.getChange(points), { delta: -2.5, latest: 80, baseline: 82.5 });
  // A shorter window has nothing before its start, so it uses the first entry inside.
  assert.deepEqual(AnalyticsService.getChange(points.slice(0, 1).concat(points[3]), 5), { delta: -1, latest: 80, baseline: 81 });
  assert.equal(AnalyticsService.getChange([{ date: '2026-03-01', value: 80 }]), null);
  assert.equal(AnalyticsService.getChange([]), null);
});

test("getWeeklyVolume does not count an assisted machine's help as load", () => {
  const volume = AnalyticsService.getWeeklyVolume([
    { date: '2026-01-07T10:00:00.000Z', weight: 100, reps: 5, exerciseName: 'Bench Press' },
    { date: '2026-01-07T11:00:00.000Z', weight: 40, reps: 10, exerciseName: 'Assisted Pull-Up Machine' },
    { date: '2026-01-14T10:00:00.000Z', weight: 40, reps: 10, exerciseName: 'Assisted Pull-Up Machine' },
  ]);

  assert.deepEqual(volume, [
    { date: '2026-01-05', volume: 500 },
    { date: '2026-01-12', volume: 0 },
  ]);
});
