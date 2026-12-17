const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, installAppMocks, migrate, openDatabaseSync, readMigrations } = require('./helpers/sqlite');

installAppMocks();
const { drizzle } = require('drizzle-orm/expo-sqlite');

function openDb() {
  const client = openDatabaseSync();
  client.execSync('PRAGMA foreign_keys = ON;');
  return { raw: client.raw, db: drizzle(client) };
}

const all = (raw, sql) => raw.prepare(sql).all().map((row) => ({ ...row }));

test('every journal entry has its SQL file, in ascending order, and is bundled', () => {
  const { journal } = readMigrations();
  const bundle = fs.readFileSync(path.join(ROOT, 'drizzle/migrations.js'), 'utf8');

  journal.entries.forEach((entry, index) => {
    assert.equal(entry.idx, index);
    assert.ok(fs.existsSync(path.join(ROOT, 'drizzle', `${entry.tag}.sql`)), `${entry.tag}.sql is missing`);
    assert.ok(bundle.includes(`./${entry.tag}.sql`), `${entry.tag} is not imported in migrations.js`);
    // Drizzle only applies a migration whose timestamp is newer than the last one applied.
    if (index > 0) assert.ok(entry.when > journal.entries[index - 1].when, `${entry.tag} is not newer than its predecessor`);
  });
});

test('a fresh install migrates to the current schema', async () => {
  const { raw, db } = openDb();
  await migrate(db);

  const statusColumns = all(raw, 'PRAGMA table_info(workout_day_status)');
  const primaryKey = statusColumns.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
  assert.deepEqual(primaryKey, ['mesocycle_id', 'week', 'day_id']);

  const mesoColumns = all(raw, 'PRAGMA table_info(mesocycles)').map((c) => c.name);
  assert.ok(mesoColumns.includes('target_rir'));

  const skippedColumns = all(raw, 'PRAGMA table_info(skipped_exercises)').map((c) => c.name);
  assert.deepEqual(skippedColumns, ['id', 'workout_session_id', 'exercise_name', 'reason']);
  assert.ok(statusColumns.some((c) => c.name === 'skipped_exercises'));

  const discomfortColumns = all(raw, 'PRAGMA table_info(discomfort_reports)').map((c) => c.name);
  assert.deepEqual(discomfortColumns, [
    'id', 'workout_session_id', 'kind', 'exercise_name', 'region', 'side', 'spot',
    'intensity', 'eased_with_warmup', 'trend', 'next_morning', 'note', 'score',
  ]);
  // A report belongs to its session and goes with it.
  raw.exec(`INSERT INTO workout_sessions (id, date) VALUES ('s1', '2026-02-02T18:00:00.000Z')`);
  raw.exec(`INSERT INTO discomfort_reports (id, workout_session_id, kind, region) VALUES ('r1', 's1', 'morning', 'knee')`);
  raw.exec(`DELETE FROM workout_sessions WHERE id = 's1'`);
  assert.equal(all(raw, 'SELECT * FROM discomfort_reports').length, 0);

  // Holds keep the seconds of each contraction; sets of reps leave it empty.
  const setColumns = all(raw, 'PRAGMA table_info(set_entries)');
  assert.deepEqual(setColumns.find((c) => c.name === 'hold_seconds'), {
    cid: setColumns.length - 2, name: 'hold_seconds', type: 'INTEGER', notnull: 0, dflt_value: null, pk: 0,
  });
  // The parts of a MyoReps set say which they are; straight sets leave it empty.
  assert.deepEqual(setColumns.find((c) => c.name === 'set_kind'), {
    cid: setColumns.length - 1, name: 'set_kind', type: 'TEXT', notnull: 0, dflt_value: null, pk: 0,
  });

  // Running again must be a no-op.
  await migrate(db);
});

test('upgrading keeps day statuses and gives them to the oldest mesocycle', async () => {
  const { raw, db } = openDb();
  await migrate(db, 5);

  raw.exec(`
    INSERT INTO macrocycles (id, name, start_date) VALUES ('macro', 'Plan', '2026-01-01');
    INSERT INTO mesocycles (id, macrocycle_id, "order", name, focus, weeks, progression_model)
      VALUES ('meso-old', 'macro', 0, 'Block 1', 'Hypertrophy', 4, 'Linear');
    INSERT INTO mesocycles (id, macrocycle_id, "order", name, focus, weeks, progression_model)
      VALUES ('meso-new', 'macro', 1, 'Block 2', 'Strength', 4, 'Linear');
    INSERT INTO workout_day_status (week, day_id, status, total_exercises, completed_exercises, completed_at)
      VALUES ('1', 'day-1', 'completed', 3, 3, '2026-01-05T10:00:00.000Z');
    INSERT INTO workout_day_status (week, day_id, status, total_exercises, completed_exercises, completed_at)
      VALUES ('1', 'day-2', 'partial', 3, 1, '2026-01-06T10:00:00.000Z');
  `);

  await migrate(db);

  const statuses = all(raw, 'SELECT mesocycle_id, week, day_id, status, completed_exercises FROM workout_day_status ORDER BY day_id');
  assert.deepEqual(statuses, [
    { mesocycle_id: 'meso-old', week: '1', day_id: 'day-1', status: 'completed', completed_exercises: 3 },
    { mesocycle_id: 'meso-old', week: '1', day_id: 'day-2', status: 'partial', completed_exercises: 1 },
  ]);

  const rirs = all(raw, 'SELECT id, target_rir FROM mesocycles ORDER BY id');
  assert.deepEqual(rirs, [{ id: 'meso-new', target_rir: 2 }, { id: 'meso-old', target_rir: 2 }]);

  // The same week and day can now be tracked separately in the second block.
  raw.exec(`
    INSERT INTO workout_day_status (mesocycle_id, week, day_id, status, total_exercises, completed_exercises, completed_at)
      VALUES ('meso-new', '1', 'day-1', 'partial', 3, 2, '2026-03-01T10:00:00.000Z');
  `);
  assert.equal(all(raw, 'SELECT * FROM workout_day_status').length, 3);

  raw.exec(`DELETE FROM mesocycles WHERE id = 'meso-old'`);
  assert.deepEqual(all(raw, 'SELECT mesocycle_id FROM workout_day_status'), [{ mesocycle_id: 'meso-new' }]);
});

test('upgrading with statuses but no mesocycle left drops the orphaned statuses', async () => {
  const { raw, db } = openDb();
  await migrate(db, 5);

  raw.exec(`
    INSERT INTO workout_day_status (week, day_id, status, total_exercises, completed_exercises, completed_at)
      VALUES ('1', 'day-1', 'completed', 3, 3, '2026-01-05T10:00:00.000Z');
  `);

  await migrate(db);
  assert.equal(all(raw, 'SELECT * FROM workout_day_status').length, 0);
});

test('upgrading keeps day statuses, with no exercise skipped', async () => {
  const { raw, db } = openDb();
  await migrate(db, 6);

  raw.exec(`
    INSERT INTO macrocycles (id, name, start_date) VALUES ('macro', 'Plan', '2026-01-01');
    INSERT INTO mesocycles (id, macrocycle_id, "order", name, focus, weeks, progression_model)
      VALUES ('meso', 'macro', 0, 'Block 1', 'Hypertrophy', 4, 'Linear');
    INSERT INTO workout_day_status (mesocycle_id, week, day_id, status, total_exercises, completed_exercises, completed_at)
      VALUES ('meso', '1', 'day-1', 'partial', 4, 3, '2026-01-05T10:00:00.000Z');
    INSERT INTO workout_sessions (id, date) VALUES ('s1', '2026-01-05T10:00:00.000Z');
  `);

  await migrate(db);

  assert.deepEqual(all(raw, 'SELECT status, completed_exercises, skipped_exercises FROM workout_day_status'), [
    { status: 'partial', completed_exercises: 3, skipped_exercises: 0 },
  ]);

  // A skipped exercise belongs to its session and goes with it.
  raw.exec(`INSERT INTO skipped_exercises (id, workout_session_id, exercise_name, reason) VALUES ('k1', 's1', 'Leg Press', 'time')`);
  raw.exec(`DELETE FROM workout_sessions WHERE id = 's1'`);
  assert.equal(all(raw, 'SELECT * FROM skipped_exercises').length, 0);
});
