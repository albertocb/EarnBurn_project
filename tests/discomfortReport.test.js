const test = require('node:test');
const assert = require('node:assert/strict');

const { exercises } = require('../.tmp-test/data/exercises.js');
const { intensityFromScore, formatScore } = require('../.tmp-test/training/discomfort.js');
const {
  buildDiscomfortReport,
  MAX_REPORT_ENTRIES,
  periodStart,
  replayLoadChanges,
  scoreRange,
} = require('../.tmp-test/training/discomfortReport.js');
const { discomfortReportHtml, escapeHtml, formatSets } = require('../.tmp-test/services/discomfortReportHtml.js');

const catalogByName = new Map(exercises.map((exercise) => [exercise.name, exercise]));
const NOW = new Date(2026, 11, 17, 20, 0);
const ago = (days) => {
  const date = new Date(NOW);
  date.setDate(date.getDate() - days);
  date.setHours(18, 0, 0, 0);
  return date.toISOString();
};
let nextId = 0;
const report = (days, fields) => ({ id: `r${nextId++}`, sessionId: `s${days}`, date: ago(days), ...fields });
const squat = (days, weight, reps = [8, 8, 8]) => reps.map((count, index) => ({
  sessionId: `s${days}`, date: ago(days), exerciseName: 'Barbell Squat', setOrder: index, weight, reps: count, holdSeconds: null, setKind: null,
}));
const knee = { kind: 'exercise', exerciseName: 'Barbell Squat', region: 'knee', side: 'right', spot: 'belowKneecap' };

const reports = [
  report(40, { ...knee, intensity: 'moderate' }),
  report(26, { ...knee, score: 7, intensity: 'severe', nextMorning: 'worse', easedWithWarmup: false }),
  report(23, { ...knee, score: 5, intensity: 'moderate', nextMorning: 'same', note: 'Bajando <profundo>' }),
  report(12, { ...knee, score: 3, intensity: 'mild', nextMorning: 'fine', easedWithWarmup: true }),
  report(5, { kind: 'morning', region: 'knee', side: 'right', trend: 'better' }),
  report(30, { kind: 'exercise', exerciseName: 'Bench Press', region: 'elbow', side: 'left', score: 2, intensity: 'mild' }),
  report(120, { kind: 'spot', region: 'lowerBack' }),
];
const sets = [40, 33, 26, 23, 19, 16, 12, 9, 5].flatMap((days, index) => squat(days, [100, 100, 100, 80, 80, 85, 90, 95, 100][index]));

test('a score sets the intensity the rules read, and old reports show their range', () => {
  assert.deepEqual([1, 3, 4, 5, 6, 10].map(intensityFromScore), ['mild', 'mild', 'moderate', 'moderate', 'severe', 'severe']);
  assert.equal(formatScore({ score: 6, intensity: 'severe' }), '6/10');
  assert.equal(formatScore({ intensity: 'moderate' }), '4–5/10');
  assert.equal(formatScore({}), null);
  assert.deepEqual(scoreRange({ intensity: 'severe' }), { min: 6, max: 10 });
});

test('the period starts weeks back at midnight, or at the oldest report', () => {
  assert.equal(periodStart(reports, NOW, 8).getTime(), new Date(2026, 9, 23).getTime());
  assert.equal(periodStart(reports, NOW, null).getTime(), new Date(new Date(ago(120)).setHours(0, 0, 0, 0)).getTime());
});

test('zones reported lately are summed up; older ones get a line; reports before the period are left out', () => {
  const data = buildDiscomfortReport({ reports, sets, catalogByName, now: NOW, weeks: 8 });
  assert.deepEqual(data.active.map((zone) => zone.key), ['knee:right']);
  assert.deepEqual(data.settled.map((zone) => [zone.key, zone.count]), [['elbow:left', 1]]);

  const [zone] = data.active;
  assert.deepEqual(zone.spots, ['belowKneecap']);
  assert.equal(zone.sessions, 5);
  assert.deepEqual(zone.worst, { min: 7, max: 7 });
  assert.deepEqual(zone.latest, { min: 3, max: 3 });
  assert.equal(zone.trend, 'down');
  assert.deepEqual(zone.eased, { yes: 1, no: 1 });
  assert.deepEqual(zone.nextMorning, { fine: 1, same: 1, worse: 1 });
  assert.deepEqual(zone.mornings, { count: 1, worse: 0 });
  assert.deepEqual(zone.exercises, [{ name: 'Barbell Squat', count: 4 }]);
  assert.equal(zone.chartExercise, 'Barbell Squat');
  assert.equal(zone.bars.length, 8);
  // The bar of 26 and 23 days ago: the worst of the two, and the heaviest squat.
  const bar = zone.bars.find((found) => found.pain && found.pain.max === 7);
  assert.equal(bar.load, 100);
  assert.ok(data.hasRanges);
  assert.equal(data.entries.length, 5);
  assert.deepEqual(data.entries[1].sets.map((set) => set.reps), [8, 8, 8]);
  assert.equal(data.entries[4].sets.length, 0);
});

test('longer periods put several weeks in a bar', () => {
  const data = buildDiscomfortReport({ reports, sets, catalogByName, now: NOW, weeks: null });
  assert.equal(data.barDays, 14);
  assert.ok(data.active[0].bars.length <= 12);
  assert.deepEqual(data.settled.map((zone) => zone.key), ['elbow:left', 'lowerBack']);
});

test('the load changes are replayed session by session', () => {
  const kneeReports = reports.filter((found) => found.region === 'knee');
  const loaded = [...new Set(sets.map((set) => set.date))];
  const changes = replayLoadChanges(kneeReports, loaded);
  assert.deepEqual(changes.map((change) => [change.kind, change.date]), [
    ['hold', ago(40)],
    ['reduce', ago(26)],
    ['reduce', ago(23)],
    ['return', ago(16)],
  ]);
  assert.equal(changes[1].cause, 'severe');
});

test('past the limit, the oldest reports are left out of the list', () => {
  const many = Array.from({ length: MAX_REPORT_ENTRIES + 4 }, (_, index) => report(index % 50, { ...knee, score: 2, intensity: 'mild' }));
  const data = buildDiscomfortReport({ reports: many, sets: [], catalogByName, now: NOW, weeks: 8 });
  assert.equal(data.entries.length, MAX_REPORT_ENTRIES);
  assert.equal(data.omitted, 4);
});

test('sets read as one weight and the reps, or each set when the weight changed', () => {
  assert.equal(formatSets(squat(1, 60, [8, 8, 7]), 'metric', 'bodyweight'), '60 kg × 8, 8, 7');
  const changed = [...squat(1, 60, [8]), ...squat(1, 65, [6]).map((set) => ({ ...set, setOrder: 1 }))];
  assert.equal(formatSets(changed, 'metric', 'bodyweight'), '60 × 8, 65 × 6 kg');
  assert.equal(formatSets(squat(1, 0, [12, 10]), 'metric', 'bodyweight'), 'bodyweight × 12, 10');
  assert.equal(formatSets([{ ...squat(1, 20, [5])[0], holdSeconds: 45 }], 'metric', 'bw'), '20 kg: 5 × 45 s');
  assert.equal(formatSets([], 'metric', 'bw'), '');
});

test('the report is written in the language picked, with notes escaped', () => {
  const data = buildDiscomfortReport({ reports, sets, catalogByName, now: NOW, weeks: 8 });
  const es = discomfortReportHtml(data, { language: 'es', units: 'metric', athleteName: 'Alberto' });
  assert.ok(es.includes('Informe de molestias'));
  assert.ok(es.includes('Rodilla derecha'));
  assert.ok(es.includes('Deportista: Alberto'));
  assert.ok(es.includes('Bajando &lt;profundo&gt;'));
  assert.ok(!es.includes('<profundo>'));
  assert.ok(es.includes('4–5/10'));
  assert.ok(es.includes('↓ mejor'));

  const en = discomfortReportHtml(data, { language: 'en', units: 'imperial' });
  assert.ok(en.includes('Discomfort report'));
  assert.ok(en.includes('Right knee'));
  assert.ok(en.includes('Barbell Squat'));
  assert.ok(en.includes('lb'));
  assert.ok(!en.includes('Athlete:'));
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('with nothing recent, the report says so', () => {
  const data = buildDiscomfortReport({ reports: [report(70, { kind: 'spot', region: 'neck' })], sets: [], catalogByName, now: NOW, weeks: 12 });
  assert.deepEqual(data.active, []);
  assert.equal(data.settled.length, 1);
  assert.ok(discomfortReportHtml(data, { language: 'en', units: 'metric' }).includes('Nothing reported in the last 2 weeks'));
});
