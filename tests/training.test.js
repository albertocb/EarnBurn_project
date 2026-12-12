const test = require('node:test');
const assert = require('node:assert/strict');
const { pickRecentPerformances } = require('../.tmp-test/training/lastPerformance.js');
const { getCheckIn, isPairedRegion, REGION_SPOTS } = require('../.tmp-test/training/discomfort.js');
const { getLoadRamp, getLoadRampHint, getRampSet, getVariantDates } = require('../.tmp-test/training/loadRamp.js');
const { getProgressionHint, getTargetReps } = require('../.tmp-test/training/progression.js');
const { getRestSeconds, parseRepRange } = require('../.tmp-test/training/rest.js');
const {
  formatBodyweightLoad,
  getLoadKind,
  isAssistedExerciseName,
  isBodyweightExercise,
  isBodyweightExerciseName,
} = require('../.tmp-test/training/bodyweight.js');

test('parseRepRange reads ranges and single targets', () => {
  assert.deepEqual(parseRepRange('8-12'), { min: 8, max: 12 });
  assert.deepEqual(parseRepRange(' 4 - 6 '), { min: 4, max: 6 });
  assert.deepEqual(parseRepRange('5'), { min: 5, max: 5 });
  assert.equal(parseRepRange('12-8'), null);
  assert.equal(parseRepRange('AMRAP'), null);
  assert.equal(parseRepRange(''), null);
});

test('getRestSeconds gives heavy compounds the longest rest', () => {
  assert.equal(getRestSeconds('Squat', '4-6'), 180);
  assert.equal(getRestSeconds('Push', '8-12'), 120);
  assert.equal(getRestSeconds('Isolation', '10-15'), 75);
  assert.equal(getRestSeconds('Isolation', '4-6'), 75);
  assert.equal(getRestSeconds(undefined, '8-12'), 75);
});

test('double progression adds weight only once every set tops the range', () => {
  const topped = [{ weight: 80, reps: 12 }, { weight: 80, reps: 12 }];
  const short = [{ weight: 80, reps: 12 }, { weight: 80, reps: 10 }];

  assert.match(getProgressionHint('Double Progression', '8-12', topped), /add weight/);
  assert.match(getProgressionHint('Double Progression', '8-12', short), /add reps until every set reaches 12/);
});

test('linear progression repeats the load after a missed session', () => {
  assert.match(getProgressionHint('Linear', '4-6', [{ weight: 100, reps: 5 }]), /small jump in weight/);
  assert.match(getProgressionHint('Linear', '4-6', [{ weight: 100, reps: 3 }]), /at least 4 reps/);
});

test('hints need history, and change on deload weeks', () => {
  assert.equal(getProgressionHint('Linear', '8-12', []), null);
  assert.match(getProgressionHint('RPE Stop', '8-12', [{ weight: 60, reps: 9 }]), /target RIR/);
  assert.match(getProgressionHint('Linear', '8-12', [{ weight: 60, reps: 12 }], true), /Deload/);
  assert.equal(getProgressionHint('Linear', 'AMRAP', [{ weight: 60, reps: 12 }]), 'Match or beat last session.');
});

test('pickRecentPerformances keeps the newest sessions of each exercise, newest first', () => {
  const row = (exerciseName, sessionId, date, setOrder, weight, reps) =>
    ({ exerciseName, sessionId, date, setOrder, weight, reps });
  const rows = [
    row('Bench Press', 's1', '2026-01-01T10:00:00.000Z', 0, 80, 8),
    row('Bench Press', 's2', '2026-01-08T10:00:00.000Z', 1, 82.5, 6),
    row('Bench Press', 's2', '2026-01-08T10:00:00.000Z', 0, 82.5, 8),
    row('Bench Press', 's0', '2025-12-20T10:00:00.000Z', 0, 75, 8),
    row('Squat', 's1', '2026-01-01T10:00:00.000Z', 0, 120, 5),
  ];

  assert.deepEqual(pickRecentPerformances(rows, 1), {
    'Bench Press': [{ date: '2026-01-08T10:00:00.000Z', sets: [{ weight: 82.5, reps: 8 }, { weight: 82.5, reps: 6 }] }],
    Squat: [{ date: '2026-01-01T10:00:00.000Z', sets: [{ weight: 120, reps: 5 }] }],
  });
  assert.deepEqual(
    pickRecentPerformances(rows, 2)['Bench Press'].map((session) => session.date),
    ['2026-01-08T10:00:00.000Z', '2026-01-01T10:00:00.000Z']
  );
  assert.deepEqual(pickRecentPerformances([], 3), {});
});

// --- Ramps back from a break and into a new exercise (docs/tendon-load.md) ---

const NOW = new Date(2026, 2, 1, 18, 0);
/** A session `days` calendar days before NOW, at the same time of day. */
const daysAgo = (days, weights = [100, 100], reps = 8) => {
  const date = new Date(NOW);
  date.setDate(date.getDate() - days);
  return { date: date.toISOString(), sets: weights.map((weight) => ({ weight, reps })) };
};
const kg = (value) => `${value} kg`;
const CEILING = 'Do the planned reps and stop there, even if it feels easy.';

test('an exercise never done starts 2 reps further from failure, then 1, then as planned', () => {
  assert.deepEqual(getLoadRamp([], NOW), { kind: 'new', step: 0, extraRir: 2 });
  assert.deepEqual(getLoadRamp([daysAgo(3)], NOW), { kind: 'new', step: 1, extraRir: 1 });
  assert.equal(getLoadRamp([daysAgo(3), daysAgo(7)], NOW), null);

  assert.equal(
    getLoadRampHint(getLoadRamp([], NOW), 'weight', 'metric', kg),
    'New exercise: tendons take longer than muscles to get used to it. Stop 2 more reps short of failure than planned.'
  );
  assert.equal(
    getLoadRampHint(getLoadRamp([daysAgo(3)], NOW), 'weight', 'metric', kg),
    'Second session with this exercise. Stop 1 more rep short of failure than planned.'
  );
});

test('a variant of a movement trained in the last two weeks needs only one easier session', () => {
  const recentVariant = [daysAgo(5).date];
  assert.deepEqual(getLoadRamp([], NOW, recentVariant), { kind: 'variant', step: 0, extraRir: 1 });
  assert.equal(
    getLoadRampHint(getLoadRamp([], NOW, recentVariant), 'weight', 'metric', kg),
    'New variant of a movement you already train. Stop 1 more rep short of failure than planned.'
  );
  // Its second session is as planned; the window runs back from the first one.
  assert.equal(getLoadRamp([daysAgo(3)], NOW, [daysAgo(10).date]), null);
  // Too old to count, or logged in that same first session.
  assert.equal(getLoadRamp([], NOW, [daysAgo(15).date]).kind, 'new');
  assert.equal(getLoadRamp([daysAgo(3)], NOW, [daysAgo(3).date]).kind, 'new');
});

test('getVariantDates finds the same pattern and prime mover under another name', () => {
  const { exercises } = require('../.tmp-test/data/exercises.js');
  const byName = new Map(exercises.map((exercise) => [exercise.name, exercise]));
  const log = [
    { exerciseName: 'Leg Press', date: '2026-02-20T18:00:00.000Z' },
    { exerciseName: 'Barbell Squat', date: '2026-02-18T18:00:00.000Z' },
    { exerciseName: 'Bench Press', date: '2026-02-18T18:00:00.000Z' },
    { exerciseName: 'Not In The Catalog', date: '2026-02-17T18:00:00.000Z' },
  ];
  assert.deepEqual(getVariantDates(byName.get('Barbell Squat'), log, byName), ['2026-02-20T18:00:00.000Z']);
  assert.deepEqual(getVariantDates(byName.get('Lateral Raise'), log, byName), []);
});

test('a break shorter than two weeks changes nothing', () => {
  assert.equal(getLoadRamp([daysAgo(13), daysAgo(20), daysAgo(27), daysAgo(34)], NOW), null);
});

test('the longer the break, the lighter the first session back and the more sessions to climb back', () => {
  const first = (days) => getLoadRamp([daysAgo(days), daysAgo(days + 7), daysAgo(days + 14)], NOW);
  assert.deepEqual(
    [14, 27, 28, 55, 56, 179].map((days) => [first(days).fraction, first(days).steps]),
    [[0.9, 2], [0.9, 2], [0.8, 3], [0.8, 3], [0.7, 4], [0.7, 4]]
  );
  assert.equal(first(30).reference.date, daysAgo(30).date);
});

test('after half a year the old numbers no longer apply: the exercise starts over as new', () => {
  assert.deepEqual(getLoadRamp([daysAgo(180)], NOW), { kind: 'new', step: 0, extraRir: 2 });
  assert.deepEqual(getLoadRamp([daysAgo(5), daysAgo(200)], NOW), { kind: 'new', step: 1, extraRir: 1 });
  assert.equal(getLoadRamp([daysAgo(2), daysAgo(5), daysAgo(200)], NOW), null);
});

test('the sessions after the first one keep climbing back to the weight before the break', () => {
  // Back after 35 days, 10 days ago; then again 3 days ago; today is the third session.
  const second = getLoadRamp([daysAgo(10), daysAgo(45, [80])], NOW);
  assert.equal(second.step, 1);
  assert.equal(second.fraction, 0.9);
  assert.deepEqual(second.reference, daysAgo(45, [80]));

  const third = getLoadRamp([daysAgo(3), daysAgo(10), daysAgo(45, [80])], NOW);
  assert.equal(third.step, 2);
  assert.equal(third.fraction, 1);
  assert.equal(
    getLoadRampHint(third, 'weight', 'metric', kg),
    `Coming back from a break: today back to your weight before it, 80 kg. ${CEILING}`
  );

  // A two-month break takes four sessions.
  assert.equal(getLoadRamp([daysAgo(2), daysAgo(5), daysAgo(9), daysAgo(80)], NOW).fraction, 1);
  // A short break has only two steps, so its third session is normal again.
  assert.equal(getLoadRamp([daysAgo(3), daysAgo(10), daysAgo(30)], NOW), null);
});

test('the reduced weight rounds down to what a gym can load', () => {
  const ramp = (days, weights) => getLoadRamp([daysAgo(days, weights)], NOW);
  const back = ramp(20, [82.5, 80, 10]);
  assert.deepEqual([0, 1, 2, 3].map((index) => getRampSet(back, index, 'weight', 'metric').weight), [72.5, 70, 9, 9]);
  assert.deepEqual(getRampSet(ramp(30, [10]), 0, 'weight', 'metric'), { weight: 8, reps: 8 });

  const lb = getRampSet(ramp(20, [100]), 0, 'weight', 'imperial').weight;
  assert.equal(Math.round(lb * 2.2046226218 * 10) / 10, 195);
});

test('assisted exercises get more assistance, bodyweight ones lose extra load first, then reps', () => {
  const ramp = getLoadRamp([daysAgo(30, [30])], NOW);
  assert.deepEqual(getRampSet(ramp, 0, 'assisted', 'metric'), { weight: 37.5, reps: 8 });

  const dips = getLoadRamp([daysAgo(30, [10, 0], 10)], NOW);
  assert.deepEqual(getRampSet(dips, 0, 'bodyweight', 'metric'), { weight: 0, reps: 10 });
  assert.deepEqual(getRampSet(dips, 1, 'bodyweight', 'metric'), { weight: 0, reps: 8 });
});

test('the advice says how much lighter, and to stop at the planned reps', () => {
  const back = getLoadRamp([daysAgo(30, [100, 95])], NOW);
  assert.equal(
    getLoadRampHint(back, 'weight', 'metric', kg),
    `4 weeks without this exercise: start around 80 kg, 20% under your last weight, and build back up over 3 sessions. ${CEILING}`
  );
  assert.equal(
    getLoadRampHint(back, 'weight', 'metric', kg, 'es'),
    '4 semanas sin este ejercicio: empieza con unos 80 kg, un 20\u00a0% menos que la última vez, y recupera tu peso en 3 sesiones. '
      + 'Haz las repeticiones planificadas y para ahí, aunque te sobre.'
  );
  assert.match(getLoadRampHint(back, 'bodyweight', 'metric', kg), /start about 20% easier than before \(drop any extra weight first/);
  assert.match(getLoadRampHint(back, 'assisted', 'metric', kg), /start with about 20% more assistance, 120 kg,/);
  assert.match(
    getLoadRampHint(getLoadRamp([daysAgo(60)], NOW), 'weight', 'metric', kg),
    /^8 weeks without this exercise: start around 70 kg, 30% under .* over 4 sessions\. Do the planned reps/
  );
  assert.equal(
    getLoadRampHint(getLoadRamp([daysAgo(3), daysAgo(40)], NOW), 'weight', 'metric', kg),
    `Coming back from a break: today around 90 kg, 10% under your weight before it. ${CEILING}`
  );
});

// --- Discomfort check-in (docs/tendon-load.md, sections 3 and 4) ---

const report = (id, sessionId, days, fields) => ({ id, sessionId, date: daysAgo(days).date, kind: 'exercise', region: 'knee', ...fields });

test('the check-in shows only while some discomfort was reported in the last two weeks', () => {
  assert.deepEqual(getCheckIn([], NOW), { show: false, followUps: [] });
  assert.deepEqual(getCheckIn([report('r1', 's1', 15, { side: 'left' })], NOW), { show: false, followUps: [] });
  assert.deepEqual(getCheckIn([report('r1', 's1', 14, { kind: 'morning' })], NOW), { show: true, followUps: [] });
});

test('it asks how each zone of the latest session was the next morning, once per zone', () => {
  const reports = [
    report('r1', 's2', 2, { side: 'left', exerciseName: 'Squat' }),
    report('r2', 's2', 2, { side: 'left', exerciseName: 'Leg Press' }),
    report('r3', 's2', 2, { region: 'lowerBack', exerciseName: 'Squat' }),
    report('r4', 's2', 2, { region: 'elbow', side: 'right', nextMorning: 'fine' }),
    report('r5', 's1', 6, { region: 'shoulder', side: 'right' }),
    report('r6', 's2', 2, { kind: 'morning', region: 'ankleFoot', side: 'left' }),
  ];
  assert.deepEqual(getCheckIn(reports, NOW).followUps, [
    { zone: { region: 'knee', side: 'left' }, reportIds: ['r1', 'r2'] },
    { zone: { region: 'lowerBack', side: undefined }, reportIds: ['r3'] },
  ]);
});

test('paired regions have sides, and spots belong to their region', () => {
  assert.equal(isPairedRegion('knee'), true);
  assert.equal(isPairedRegion('lowerBack'), false);
  assert.ok(REGION_SPOTS.knee.includes('belowKneecap'));
  assert.ok(REGION_SPOTS.ankleFoot.includes('achilles'));
});

test('every zone and spot has a text in both languages', () => {
  const { en } = require('../.tmp-test/i18n/en.js');
  const { es } = require('../.tmp-test/i18n/es.js');
  const { BODY_REGIONS } = require('../.tmp-test/training/discomfort.js');
  const keys = BODY_REGIONS.flatMap((region) => [
    `zone.${region}`,
    ...(isPairedRegion(region) ? [`zone.${region}.left`, `zone.${region}.right`] : []),
    ...REGION_SPOTS[region].map((spot) => `spot.${region}.${spot}`),
  ]);
  for (const key of keys) {
    assert.ok(en[key], `missing English text for ${key}`);
    assert.ok(es[key], `missing Spanish text for ${key}`);
  }
});

test('bodyweight exercises are told apart from loaded ones and assisted machines', () => {
  const { exercises } = require('../.tmp-test/data/exercises.js');
  const idOf = (name) => exercises.find((exercise) => exercise.name === name).id;

  assert.equal(isBodyweightExercise(idOf('Pull Up')), true);
  assert.equal(isBodyweightExercise(idOf('Double Leg Drop (Abs)')), true);
  // The machine's weight is the assistance, so it is typed like any other load.
  assert.equal(isBodyweightExercise(idOf('Assisted Pull-Up Machine')), false);
  assert.equal(isBodyweightExercise(idOf('Barbell Squat')), false);
  assert.equal(isBodyweightExercise('custom-1'), false);

  // Logged sets only keep the name.
  assert.equal(isBodyweightExerciseName('Pull Up'), true);
  assert.equal(isBodyweightExerciseName('Assisted Pull-Up Machine'), false);
  assert.equal(isBodyweightExerciseName('My Custom Lift'), false);

  // The assisted machine is its own kind: its weight is help.
  assert.equal(isAssistedExerciseName('Assisted Pull-Up Machine'), true);
  assert.equal(isAssistedExerciseName('Pull Up'), false);
  assert.equal(getLoadKind(idOf('Assisted Pull-Up Machine')), 'assisted');
  assert.equal(getLoadKind(idOf('Pull Up')), 'bodyweight');
  assert.equal(getLoadKind(idOf('Bench Press')), 'weight');
  assert.equal(getLoadKind('custom-1'), 'weight');
});

test('formatBodyweightLoad shows extra load only when there was some', () => {
  assert.equal(formatBodyweightLoad(0, 'metric'), 'BW');
  assert.equal(formatBodyweightLoad(10, 'metric'), 'BW+10 kg');
  assert.match(formatBodyweightLoad(10, 'imperial'), /^BW\+22(\.\d)? lb$/);
});

test('progression hints for bodyweight exercises talk only about reps', () => {
  const topped = [{ weight: 0, reps: 12 }, { weight: 0, reps: 12 }];
  const short = [{ weight: 0, reps: 12 }, { weight: 0, reps: 9 }];
  const hints = [
    getProgressionHint('Double Progression', '8-12', topped, false, 'bodyweight'),
    getProgressionHint('Double Progression', '8-12', short, false, 'bodyweight'),
    getProgressionHint('Linear', '8-12', topped, false, 'bodyweight'),
    getProgressionHint('Linear', '8-12', [{ weight: 0, reps: 6 }], false, 'bodyweight'),
  ];

  assert.match(hints[0], /keep adding reps/);
  assert.match(hints[1], /Add reps until every set reaches 12/);
  assert.match(hints[2], /Add a rep per set/);
  assert.match(hints[3], /at least 8 reps/);
  for (const hint of hints) assert.doesNotMatch(hint, /weight/);
  assert.match(getProgressionHint('Linear', '8-12', topped, true, 'bodyweight'), /fewer reps/);
});

test('progression hints on an assisted machine take assistance off instead of adding weight', () => {
  const topped = [{ weight: 30, reps: 12 }, { weight: 30, reps: 12 }];
  const short = [{ weight: 30, reps: 12 }, { weight: 30, reps: 9 }];
  const hints = [
    getProgressionHint('Double Progression', '8-12', topped, false, 'assisted'),
    getProgressionHint('Double Progression', '8-12', short, false, 'assisted'),
    getProgressionHint('Linear', '8-12', topped, false, 'assisted'),
    getProgressionHint('Linear', '8-12', [{ weight: 30, reps: 6 }], false, 'assisted'),
    getProgressionHint('Linear', '8-12', topped, true, 'assisted'),
  ];

  assert.match(hints[0], /take a little assistance off/);
  assert.match(hints[1], /Keep last session's assistance and add reps/);
  assert.match(hints[2], /less assistance/);
  assert.match(hints[3], /Repeat last session's assistance and get at least 8 reps/);
  assert.match(hints[4], /Deload: use more assistance/);
  for (const hint of hints) assert.doesNotMatch(hint, /weight|lighter/);
});

test('far from the range, as after changing it, the hint asks to change the load', () => {
  const tens = [{ weight: 40, reps: 10 }, { weight: 40, reps: 9 }];
  assert.equal(
    getProgressionHint('Linear', '15-20', tens),
    'Last time you did 10 reps: lower the weight so you can reach 15-20.'
  );
  assert.match(getProgressionHint('Double Progression', '20-30', tens, false, 'assisted'), /add assistance so you can reach 20-30/);
  assert.match(getProgressionHint('Linear', '15-20', tens, false, 'bodyweight'), /build up towards 15-20/);
  assert.match(getProgressionHint('RPE Stop', '15-20', tens), /lower the weight/);
  assert.equal(
    getProgressionHint('Linear', '15-20', tens, false, 'weight', 'es'),
    'La última vez hiciste 10 repeticiones: baja el peso para poder llegar a 15-20.'
  );

  const eighteens = [{ weight: 30, reps: 18 }];
  assert.match(getProgressionHint('Linear', '6-8', eighteens), /raise the weight so you stay within 6-8/);
  assert.match(getProgressionHint('Linear', '6-8', eighteens, false, 'assisted'), /take assistance off/);
  // Bodyweight above the range keeps the usual advice: there is no load to raise.
  assert.match(getProgressionHint('Linear', '6-8', eighteens, false, 'bodyweight'), /Add a rep per set/);

  // Close to the range, the usual advice stands.
  assert.match(getProgressionHint('Linear', '8-12', [{ weight: 60, reps: 7 }]), /Repeat last session's weight/);
  assert.match(getProgressionHint('Linear', '15-20', [{ weight: 40, reps: 12 }]), /Repeat last session's weight/);
  assert.match(getProgressionHint('Double Progression', '8-12', [{ weight: 60, reps: 14 }]), /add weight today/);
  // A deload is a deload, whatever the reps.
  assert.match(getProgressionHint('Linear', '15-20', tens, true), /^Deload/);
});


// --- Target reps: the number offered for a set, from the same rule as the hint ---

const reps = (...counts) => counts.map((count) => ({ weight: 20, reps: count }));
const targets = (model, range, previous, isDeload, load) =>
  previous.map((_, index) => getTargetReps(model, range, previous, index, isDeload, load));

test('target reps: same load, one more rep, up to the top of the range', () => {
  // Double progression short of the top: +1 per set, never past 12, never fewer than last time.
  assert.deepEqual(targets('Double Progression', '8-12', reps(10, 12, 9), false, 'weight'), [11, 12, 10]);
  assert.deepEqual(targets('Double Progression', '8-12', reps(10, 13), false, 'weight'), [11, 13]);
  // Topped out: the weight goes up, so last time's reps stand; on bodyweight they keep growing.
  assert.deepEqual(targets('Double Progression', '8-12', reps(12, 12), false, 'weight'), [12, 12]);
  assert.deepEqual(targets('Double Progression', '8-12', reps(12, 12), false, 'assisted'), [12, 12]);
  assert.deepEqual(targets('Double Progression', '8-12', reps(12, 12), false, 'bodyweight'), [13, 13]);
});

test('target reps: linear adds a rep on bodyweight, and asks for the minimum when it was missed', () => {
  assert.deepEqual(targets('Linear', '8-12', reps(10, 9), false, 'bodyweight'), [11, 10]);
  assert.deepEqual(targets('Linear', '8-12', reps(10, 9), false, 'weight'), [10, 9]);
  assert.deepEqual(targets('Linear', '8-12', reps(9, 7), false, 'bodyweight'), [9, 8]);
  assert.deepEqual(targets('Linear', '8-12', reps(9, 7), false, 'weight'), [9, 8]);
  assert.deepEqual(targets('Linear', '8-12', reps(9, 7), false, 'assisted'), [9, 8]);
});

test('target reps: RPE stop, deloads and loads far from the range keep or ease last time', () => {
  assert.deepEqual(targets('RPE Stop', '8-12', reps(10, 9), false, 'bodyweight'), [10, 9]);
  // Deload: 2 fewer on bodyweight; elsewhere the load drops and the reps stand.
  assert.deepEqual(targets('Double Progression', '8-12', reps(10, 2), true, 'bodyweight'), [8, 1]);
  assert.deepEqual(targets('Double Progression', '8-12', reps(10, 9), true, 'weight'), [10, 9]);
  // Far below the range: lighter load (reps stand), or one more rep on bodyweight.
  assert.deepEqual(targets('Double Progression', '15-20', reps(8, 7), false, 'weight'), [8, 7]);
  assert.deepEqual(targets('Double Progression', '15-20', reps(8, 7), false, 'bodyweight'), [9, 8]);
  // Far above it: heavier load, reps stand.
  assert.deepEqual(targets('Double Progression', '4-6', reps(12, 11), false, 'weight'), [12, 11]);
  // No range to read, or no set to go on.
  assert.deepEqual(targets('Double Progression', 'AMRAP', reps(10), false, 'weight'), [10]);
  assert.equal(getTargetReps('Double Progression', '8-12', reps(10), 1, false, 'weight'), null);
});
