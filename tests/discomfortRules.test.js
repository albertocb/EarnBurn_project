const test = require('node:test');
const assert = require('node:assert/strict');

const { exercises } = require('../.tmp-test/data/exercises.js');
const { BODY_REGIONS } = require('../.tmp-test/training/discomfort.js');
const { getVariantDates } = require('../.tmp-test/training/loadRamp.js');
const { getDiscomfortAdvice, getPhysioAdvice, getZoneState } = require('../.tmp-test/training/discomfortRules.js');

const byName = new Map(exercises.map((exercise) => [exercise.name, exercise]));
const NOW = new Date(2026, 2, 1, 18, 0);
/** An ISO date `days` calendar days before NOW, at the same time of day. */
const ago = (days) => {
  const date = new Date(NOW);
  date.setDate(date.getDate() - days);
  return date.toISOString();
};
const session = (days, weight = 100, reps = 8) => ({ date: ago(days), sets: [{ weight, reps }, { weight, reps }] });
const knee = (days, fields = {}) => ({ date: ago(days), kind: 'exercise', exerciseName: 'Leg Press', region: 'knee', side: 'right', ...fields });
const squats = (...days) => days.map((d) => ({ exerciseName: 'Barbell Squat', date: ago(d) }));

// --- The catalog's zones (docs/tendon-load.md, section 8) ---

test('every catalog exercise names the zones it loads, and each zone once', () => {
  for (const exercise of exercises) {
    const { primary, secondary } = exercise.zones;
    assert.ok(primary.length > 0, `${exercise.name} has no primary zone`);
    for (const region of [...primary, ...secondary]) {
      assert.ok(BODY_REGIONS.includes(region) && region !== 'other', `${exercise.name}: ${region}`);
    }
    assert.equal(new Set([...primary, ...secondary]).size, primary.length + secondary.length, `${exercise.name} repeats a zone`);
  }
});

test('pushes and pulls say whether they go in front of the body or overhead', () => {
  for (const exercise of exercises) {
    const needsPlane = exercise.pattern === 'Push' || exercise.pattern === 'Pull';
    assert.equal(exercise.plane !== undefined, needsPlane, exercise.name);
  }
  assert.equal(byName.get('Pull Up').plane, 'vertical');
  assert.equal(byName.get('Dumbbell Row').plane, 'horizontal');
  assert.equal(byName.get('Overhead Press').plane, 'vertical');
});

test('a row is not a variant of a pull-up, though both pull with the lats first', () => {
  const log = [{ exerciseName: 'Dumbbell Row', date: ago(3) }, { exerciseName: 'Lat Pulldown', date: ago(2) }];
  assert.deepEqual(getVariantDates(byName.get('Pull Up'), log, byName), [ago(2)]);
});

// --- A zone's state over its sessions (section 3) ---

test('mild discomfort that was fine the next morning changes nothing', () => {
  assert.equal(getZoneState([knee(3, { intensity: 'mild', nextMorning: 'fine' })], [ago(3)]), null);
});

test('moderate discomfort holds the weight for the next session only', () => {
  assert.deepEqual(getZoneState([knee(5, { intensity: 'moderate' })], [ago(5)]), {
    kind: 'hold', cause: 'moderate', zone: { region: 'knee', side: 'right' },
  });
  assert.equal(getZoneState([knee(5, { intensity: 'moderate' })], [ago(5), ago(2)]), null);
});

test('severe, not fine the next morning, or worse morning stiffness pause and ask for 20 % less', () => {
  for (const [fields, cause] of [
    [{ intensity: 'severe' }, 'severe'],
    [{ intensity: 'mild', nextMorning: 'same' }, 'nextMorning'],
    [{ kind: 'morning', exerciseName: undefined, trend: 'worse' }, 'morningWorse'],
  ]) {
    assert.deepEqual(getZoneState([knee(4, fields)], [ago(4)]), {
      kind: 'pause', since: ago(4), reduceAfter: ago(4), cause, zone: { region: 'knee', side: 'right' },
    });
  }
});

test('the same zone reported two sessions in a row pauses progression', () => {
  const state = getZoneState([knee(6, { intensity: 'mild' }), knee(3, { intensity: 'mild' })], [ago(6), ago(3)]);
  assert.equal(state.kind, 'pause');
  assert.equal(state.cause, 'repeated');
  assert.equal(state.reduceAfter, undefined);
});

test('a pause ends after two clear sessions, and comes back in steps if the load was reduced', () => {
  const reports = [knee(10, { intensity: 'severe' })];
  assert.equal(getZoneState(reports, [ago(10), ago(7)]).kind, 'pause');
  assert.deepEqual(getZoneState(reports, [ago(10), ago(7), ago(4)]), {
    kind: 'return', from: ago(4), since: ago(10), zone: { region: 'knee', side: 'right' },
  });

  // Without a reduction there is nothing to come back from.
  const repeated = [knee(10, { intensity: 'mild' }), knee(7, { intensity: 'mild' })];
  assert.equal(getZoneState(repeated, [ago(10), ago(7), ago(4), ago(2)]), null);
});

test('a report between clear sessions starts the count again', () => {
  const reports = [knee(12, { intensity: 'severe' }), knee(6, { intensity: 'mild' })];
  assert.equal(getZoneState(reports, [ago(12), ago(9), ago(6), ago(3)]).kind, 'pause');
});

test("this morning's report is not a session: it neither uses up a hold nor counts as clear", () => {
  const today = NOW.toISOString();
  const reports = [knee(3, { intensity: 'moderate' }), { ...knee(0, { kind: 'spot', exerciseName: undefined }), date: today }];
  // Reported last session and again before training today: two in a row.
  assert.equal(getZoneState(reports, [ago(3)], today).cause, 'repeated');
});

// --- Advice for one exercise ---

const context = (reports, log = []) => ({ reports, log, catalogByName: byName });

test('20 % less on the first session after a bad signal, then no increases', () => {
  const squat = byName.get('Barbell Squat');
  const reports = [knee(4, { exerciseName: 'Barbell Squat', intensity: 'severe' })];

  const today = getDiscomfortAdvice(squat, [session(4)], context(reports, squats(4)));
  assert.deepEqual(today, { kind: 'reduce', zone: { region: 'knee', side: 'right' }, cause: 'severe', secondary: false, fraction: 0.8 });

  const later = getDiscomfortAdvice(squat, [session(2, 80), session(4)], context(reports, squats(4)));
  assert.equal(later.kind, 'pause');
});

test('a primary zone counts wherever it was reported; another zone only on its own exercise', () => {
  const squat = byName.get('Barbell Squat');
  const extension = byName.get('Leg Extension');
  const bench = byName.get('Bench Press');

  // Knee on the leg press: the squat and the leg extension load the knee as primary.
  const kneeReports = [knee(4, { intensity: 'severe' })];
  assert.equal(getDiscomfortAdvice(squat, [session(6)], context(kneeReports)).kind, 'reduce');
  assert.equal(getDiscomfortAdvice(extension, [session(6)], context(kneeReports)).kind, 'reduce');
  assert.equal(getDiscomfortAdvice(bench, [session(6)], context(kneeReports)), null);

  // A wrist during squats: only the squat, flagged as not a zone it trains.
  const wrist = [{ ...knee(4, { exerciseName: 'Barbell Squat', intensity: 'severe' }), region: 'wristHand' }];
  assert.deepEqual(getDiscomfortAdvice(squat, [session(6)], context(wrist)), {
    kind: 'reduce', zone: { region: 'wristHand', side: 'right' }, cause: 'severe', secondary: true, fraction: 0.8,
  });
  assert.equal(getDiscomfortAdvice(bench, [session(6)], context(wrist)), null);
});

test('after two clear sessions the weight comes back: 10 % below the weight before, then that weight', () => {
  const squat = byName.get('Barbell Squat');
  const reports = [knee(12, { exerciseName: 'Barbell Squat', intensity: 'severe' })];
  const log = squats(12, 8, 4);
  const history = [session(4, 80), session(8, 80), session(12, 100)];

  const first = getDiscomfortAdvice(squat, history, context(reports, log));
  assert.equal(first.kind, 'return');
  assert.equal(first.step, 0);
  assert.equal(first.fraction, 0.9);
  assert.equal(first.reference.date, ago(12));

  const second = getDiscomfortAdvice(squat, [session(2, 90), ...history], context(reports, [...squats(2), ...log]));
  assert.equal(second.step, 1);
  assert.equal(second.fraction, 1);

  assert.equal(getDiscomfortAdvice(squat, [session(1, 100), session(2, 90), ...history], context(reports, [...squats(1, 2), ...log])), null);
});

test('the strictest advice wins when several zones apply', () => {
  const squat = byName.get('Barbell Squat');
  const reports = [
    { ...knee(5, { intensity: 'moderate' }), region: 'lowerBack', side: undefined },
    knee(5, { intensity: 'severe' }),
  ];
  assert.equal(getDiscomfortAdvice(squat, [session(7)], context(reports)).kind, 'reduce');
});

test('"somewhere else" is only recorded', () => {
  const squat = byName.get('Barbell Squat');
  const reports = [{ ...knee(4, { exerciseName: 'Barbell Squat', intensity: 'severe' }), region: 'other', side: undefined }];
  assert.equal(getDiscomfortAdvice(squat, [session(6)], context(reports)), null);
});

// --- When to see a physiotherapist ---

test('a zone still reported two weeks into a pause, or worse a week apart, suggests a physiotherapist', () => {
  const persistent = [knee(18, { intensity: 'severe' }), knee(11, { intensity: 'mild' }), knee(3, { intensity: 'mild' })];
  assert.deepEqual(getPhysioAdvice(context(persistent), NOW), [{ zone: { region: 'knee', side: 'right' }, reason: 'persistent' }]);

  const worsening = [
    knee(16, { kind: 'morning', exerciseName: undefined, trend: 'worse' }),
    knee(16, { kind: 'morning', exerciseName: undefined, trend: 'better' }),
  ];
  assert.deepEqual(getPhysioAdvice(context(worsening), NOW), []);
  const twice = [knee(12, { intensity: 'mild', nextMorning: 'worse' }), knee(4, { kind: 'morning', exerciseName: undefined, trend: 'worse' })];
  assert.deepEqual(getPhysioAdvice(context(twice), NOW).map((item) => item.reason), ['worsening']);

  assert.deepEqual(getPhysioAdvice(context([knee(3, { intensity: 'severe' })]), NOW), []);
});
