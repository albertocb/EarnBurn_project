const test = require('node:test');
const assert = require('node:assert/strict');
const { pickLastPerformance } = require('../.tmp-test/training/lastPerformance.js');
const { getProgressionHint } = require('../.tmp-test/training/progression.js');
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

test('pickLastPerformance keeps only the newest session of each exercise', () => {
  const row = (exerciseName, sessionId, date, setOrder, weight, reps) =>
    ({ exerciseName, sessionId, date, setOrder, weight, reps });

  const result = pickLastPerformance([
    row('Bench Press', 's1', '2026-01-01T10:00:00.000Z', 0, 80, 8),
    row('Bench Press', 's2', '2026-01-08T10:00:00.000Z', 1, 82.5, 6),
    row('Bench Press', 's2', '2026-01-08T10:00:00.000Z', 0, 82.5, 8),
    row('Squat', 's1', '2026-01-01T10:00:00.000Z', 0, 120, 5),
  ]);

  assert.deepEqual(result, {
    'Bench Press': { date: '2026-01-08T10:00:00.000Z', sets: [{ weight: 82.5, reps: 8 }, { weight: 82.5, reps: 6 }] },
    Squat: { date: '2026-01-01T10:00:00.000Z', sets: [{ weight: 120, reps: 5 }] },
  });
  assert.deepEqual(pickLastPerformance([]), {});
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

