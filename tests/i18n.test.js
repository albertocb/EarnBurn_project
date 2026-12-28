const test = require('node:test');
const assert = require('node:assert/strict');
const { en } = require('../.tmp-test/i18n/en.js');
const { es } = require('../.tmp-test/i18n/es.js');
const { translate, translatePlural, deviceLanguage } = require('../.tmp-test/i18n/index.js');
const {
  ES_EXERCISE_NAMES,
  ES_TERMS,
  localizeDayName,
  localizeDescription,
  localizeExerciseName,
  localizeFocus,
  localizePrescription,
  localizeProgression,
  localizeSplit,
} = require('../.tmp-test/i18n/content.js');
const { exercises } = require('../.tmp-test/data/exercises.js');
const { getSplitTemplate } = require('../.tmp-test/services/planningService.js');
const { getProgressionHint } = require('../.tmp-test/training/progression.js');
const { formatBodyweightLoad } = require('../.tmp-test/training/bodyweight.js');

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('the Spanish texts cover every English key and keep its placeholders', () => {
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) {
    assert.ok(es[key].trim().length > 0, `${key} is empty`);
    assert.deepEqual(placeholders(es[key]), placeholders(en[key]), `placeholders differ in ${key}`);
  }
});

test('translate fills placeholders and picks plural forms', () => {
  assert.equal(translate('en', 'plan.block', { n: 2 }), 'Block 2');
  assert.equal(translate('es', 'plan.block', { n: 2 }), 'Bloque 2');
  assert.equal(translatePlural('en', 'prescription.sets', 1), '1 set');
  assert.equal(translatePlural('en', 'prescription.sets', 3), '3 sets');
  assert.equal(translatePlural('es', 'prescription.sets', 1), '1 serie');
  assert.equal(translatePlural('es', 'prescription.sets', 0), '0 series');
  assert.ok(['en', 'es'].includes(deviceLanguage()));
});

test('every catalog exercise has a Spanish name, and every word of its card a Spanish term', () => {
  const names = exercises.map((exercise) => exercise.name).sort();
  assert.deepEqual(Object.keys(ES_EXERCISE_NAMES).sort(), names);

  for (const exercise of exercises) {
    const words = [
      exercise.group,
      exercise.equipment,
      exercise.pattern,
      ...exercise.primaryMuscles,
      ...exercise.description.split(' • ').flatMap((part) => (part in ES_TERMS ? [part] : part.split('/'))),
    ];
    for (const word of words) assert.ok(word in ES_TERMS, `no Spanish term for "${word}" (${exercise.name})`);
  }
});

test('exercise names and descriptions are translated for display only', () => {
  assert.equal(localizeExerciseName('Pull Up', 'es'), 'Dominadas');
  assert.equal(localizeExerciseName('Pull Up', 'en'), 'Pull Up');
  assert.equal(localizeExerciseName('My Custom Lift', 'es'), 'My Custom Lift');
  assert.equal(localizeDescription('Compound • Back/Biceps • Assisted Machine', 'es'), 'Compuesto • Espalda/Bíceps • Máquina asistida');
  assert.equal(localizeDescription('Compound • Back • Barbell (from floor)', 'es'), 'Compuesto • Espalda • Barra (desde el suelo)');
});

test('stored day names, focuses and plan settings read in Spanish', () => {
  assert.equal(localizeDayName('Day 3', 'es'), 'Día 3');
  assert.equal(localizeDayName('Day 1 (Deload)', 'es'), 'Día 1 (Descarga)');
  assert.equal(localizeDayName('Day 1 (Deload)', 'en'), 'Day 1 (Deload)');
  assert.equal(localizeDayName('Push B', 'es'), 'Empuje B');
  assert.equal(localizeDayName('Lower A (Deload)', 'es'), 'Pierna A (Descarga)');
  assert.equal(localizeDayName('Something Else', 'es'), 'Something Else');

  for (const splitStrategy of ['Full Body', 'Upper/Lower', 'PPL']) {
    for (const day of getSplitTemplate({ splitStrategy, sessionsPerWeek: 6 }).days) {
      assert.notEqual(localizeDayName(day.name, 'es'), day.name, `${day.name} is not translated`);
      assert.ok(day.focus in ES_TERMS, `${day.focus} is not translated`);
    }
  }

  assert.equal(localizeFocus('Hypertrophy', 'es'), 'Hipertrofia');
  assert.equal(localizeSplit('Upper/Lower', 'es'), 'Torso/Pierna');
  assert.equal(localizeProgression('Double Progression', 'es'), 'Doble progresión');
  assert.equal(localizeProgression('Something New', 'es'), 'Something New');
});

test('prescriptions are rebuilt in the chosen language, singular for one set', () => {
  assert.equal(localizePrescription('3 sets • 8-12 reps @ 2 RIR', 'es'), '3 series • 8-12 reps @ 2 RIR');
  assert.equal(localizePrescription('1 sets • 10-15 reps @ 4 RIR', 'en'), '1 set • 10-15 reps @ 4 RIR');
  assert.equal(localizePrescription('1 sets • 10-15 reps @ 4 RIR', 'es'), '1 serie • 10-15 reps @ 4 RIR');
  assert.equal(localizePrescription('Something hand-written', 'es'), 'Something hand-written');
});

test('hints and the bodyweight label follow the language', () => {
  const topped = [{ weight: 80, reps: 12 }, { weight: 80, reps: 12 }];
  assert.equal(
    getProgressionHint('Double Progression', '8-12', topped, false, 'weight', 'es'),
    'La última vez todas las series llegaron a 12 repeticiones: hoy sube el peso.'
  );
  assert.match(getProgressionHint('Linear', '8-12', topped, true, 'assisted', 'es'), /^Descarga: usa más ayuda/);
  assert.equal(formatBodyweightLoad(0, 'metric', 'es'), 'PC');
  assert.equal(formatBodyweightLoad(5, 'metric', 'es'), 'PC+5 kg');
});

test('a range of days says the year only when it is another one, and once', () => {
  const { formatDayRange } = require('../.tmp-test/i18n/index.js');
  const now = new Date(2026, 11, 14);
  const text = (start, end) => formatDayRange({ start, end }, now, 'es');
  assert.equal(text('2026-12-28', '2026-12-30'), '28 dic – 30 dic');
  assert.equal(text('2026-12-30', '2027-01-05'), '30 dic – 5 ene 2027');
  assert.equal(text('2027-01-27', '2027-01-29'), '27 ene – 29 ene 2027');
  assert.equal(text('2027-01-05', '2027-01-05'), 'mar, 5 ene 2027');
});
