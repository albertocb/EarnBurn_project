const test = require('node:test');
const assert = require('node:assert/strict');

const { exercises } = require('../.tmp-test/data/exercises.js');
const { filterByZone, groupBySession, summarizeZones, worstIntensity } = require('../.tmp-test/training/discomfortHistory.js');
const { getZoneStates } = require('../.tmp-test/training/discomfortRules.js');

const byName = new Map(exercises.map((exercise) => [exercise.name, exercise]));
const NOW = new Date(2026, 2, 1, 18, 0);
/** An ISO date `days` calendar days before NOW, at the same time of day. */
const ago = (days) => {
  const date = new Date(NOW);
  date.setDate(date.getDate() - days);
  return date.toISOString();
};
let nextId = 0;
const report = (days, fields) => ({ id: `r${nextId++}`, sessionId: `s${days}`, date: ago(days), ...fields });

const rightKnee = { kind: 'exercise', exerciseName: 'Barbell Squat', region: 'knee', side: 'right' };
const reports = [
  report(2, { ...rightKnee, intensity: 'moderate' }),
  report(2, { kind: 'morning', region: 'knee', side: 'right', trend: 'same' }),
  report(9, { ...rightKnee, intensity: 'severe', nextMorning: 'same' }),
  report(9, { kind: 'spot', region: 'lowerBack' }),
  report(90, { kind: 'exercise', exerciseName: 'Bench Press', region: 'elbow', side: 'left', intensity: 'mild' }),
];

test('the worst intensity, or none when only mornings and spots were reported', () => {
  assert.equal(worstIntensity(['mild', undefined, 'severe', 'moderate']), 'severe');
  assert.equal(worstIntensity([undefined]), null);
  assert.equal(worstIntensity([]), null);
});

test('each zone is summed up, the most recently reported first', () => {
  assert.deepEqual(summarizeZones(reports, NOW, 56), [
    {
      key: 'knee:right', zone: { region: 'knee', side: 'right' }, count: 3,
      firstDate: ago(9), lastDate: ago(2), worst: 'severe', recent: true,
    },
    {
      key: 'lowerBack', zone: { region: 'lowerBack', side: undefined }, count: 1,
      firstDate: ago(9), lastDate: ago(9), worst: null, recent: true,
    },
    {
      key: 'elbow:left', zone: { region: 'elbow', side: 'left' }, count: 1,
      firstDate: ago(90), lastDate: ago(90), worst: 'mild', recent: false,
    },
  ]);
  assert.deepEqual(summarizeZones([], NOW, 56), []);
});

test('reports are grouped by session, newest first, what was asked before training first', () => {
  const sessions = groupBySession(reports);
  assert.deepEqual(sessions.map((session) => session.sessionId), ['s2', 's9', 's90']);
  assert.deepEqual(sessions[0].reports.map((found) => found.kind), ['morning', 'exercise']);
  assert.deepEqual(sessions[1].reports.map((found) => found.kind), ['spot', 'exercise']);
  assert.equal(sessions[0].date, ago(2));
});

test('a zone shows only its own reports, and no zone shows them all', () => {
  assert.deepEqual(filterByZone(reports, 'knee:right').map((found) => found.date), [ago(2), ago(2), ago(9)]);
  assert.deepEqual(filterByZone(reports, 'lowerBack').map((found) => found.kind), ['spot']);
  assert.equal(filterByZone(reports, null), reports);
});

test('where each zone stands today, for the exercises that load it', () => {
  const context = (found, log = []) => ({ reports: found, log, catalogByName: byName });

  // Severe on the knee nine days ago, not fine the next morning: paused since then.
  assert.deepEqual(getZoneStates(context([reports[2]])), [{
    kind: 'pause', since: ago(9), reduceAfter: ago(9), cause: 'severe', zone: { region: 'knee', side: 'right' },
  }]);

  // Two knee sessions with nothing reported since: on the way back.
  const squats = [{ exerciseName: 'Barbell Squat', date: ago(5) }, { exerciseName: 'Barbell Squat', date: ago(3) }];
  assert.deepEqual(getZoneStates(context([reports[2]], squats)), [{
    kind: 'return', from: ago(3), since: ago(9), zone: { region: 'knee', side: 'right' },
  }]);

  // Moderate once: no increase next time. Mild, or a zone marked as somewhere else: nothing in force.
  assert.deepEqual(getZoneStates(context([report(1, { ...rightKnee, intensity: 'moderate' })])).map((state) => state.kind), ['hold']);
  assert.deepEqual(getZoneStates(context([reports[4], report(1, { kind: 'spot', region: 'other' })])), []);
});
