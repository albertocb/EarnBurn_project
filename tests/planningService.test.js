const test = require('node:test');
const assert = require('node:assert/strict');
const { PlanningService } = require('../.tmp-test/services/planningService.js');

const baseMesocycle = {
  id: 'meso-1',
  name: 'Base',
  weeks: 4,
  focus: 'Hypertrophy',
  progressionModel: 'Linear',
  splitStrategy: 'PPL',
  sessionsPerWeek: 5,
  volumePreset: 'Hypertrophy',
  volumeRamp: true,
};

const catalog = [
  { id: 'sq', name: 'Squat', description: '', group: 'Lower', pattern: 'Squat' },
  { id: 'rdl', name: 'RDL', description: '', group: 'Lower', pattern: 'Hinge' },
  { id: 'bp', name: 'Bench', description: '', group: 'Upper', pattern: 'Push' },
  { id: 'ohp', name: 'OHP', description: '', group: 'Upper', pattern: 'Push' },
  { id: 'row', name: 'Row', description: '', group: 'Upper', pattern: 'Pull' },
  { id: 'pu', name: 'Pull Up', description: '', group: 'Upper', pattern: 'Pull' },
  { id: 'curl', name: 'Curl', description: '', group: 'Upper', pattern: 'Isolation' },
  { id: 'le', name: 'Leg Ext', description: '', group: 'Lower', pattern: 'Isolation' },
];

test('generateMicrocycles returns work weeks plus deload week', () => {
  const micros = PlanningService.generateMicrocycles(baseMesocycle);

  assert.equal(micros.length, 5);
  assert.equal(PlanningService.getCalendarWeekCount(4), 5);
  assert.equal(micros[0].isDeload, false);
  assert.equal(micros[4].isDeload, true);
  assert.equal(PlanningService.isDeloadWeekIndex(4, 4), true);
  assert.equal(PlanningService.isDeloadWeekIndex(4, 3), false);
});

test('applyDeloadToScheme reduces sets and targetRpe', () => {
  const result = PlanningService.applyDeloadToScheme({ numSets: 5, targetRpe: 8 });

  assert.equal(result.numSets, 2);
  assert.equal(result.targetRpe, 6);
});

test('buildPersistedPlan writes calendar weeks with deload schemes', () => {
  const plan = PlanningService.buildPersistedPlan(baseMesocycle, catalog);

  assert.equal(plan.length, 5);
  assert.equal(plan[4].isDeload, true);
  assert.equal(plan[0].sessions.length, 5);
  assert.ok(plan[0].sessions[0].exercises.length > 0);

  const workSets = plan[0].sessions[0].exercises[0].numSets;
  const deloadSets = plan[4].sessions[0].exercises[0].numSets;
  assert.ok(deloadSets <= workSets);
  assert.ok(deloadSets >= 1);
  assert.match(plan[4].sessions[0].name, /Deload/);
});
