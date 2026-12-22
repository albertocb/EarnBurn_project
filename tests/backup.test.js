const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks, migrate, openDatabaseSync, readMigrations } = require('./helpers/sqlite');

installAppMocks();
const { drizzle } = require('drizzle-orm/expo-sqlite');
const {
  assertRestorable,
  BackupError,
  clearWalHeader,
  dataTables,
  readBackupInfo,
  replaceAllData,
  stampBackup,
} = require('../.tmp-test/db/backupData.js');
const {
  backupFileName,
  folderLabel,
  isAutoBackupDue,
  planAutoBackup,
} = require('../.tmp-test/services/backupSchedule.js');

const latestMigrationAt = () => Math.max(...readMigrations().journal.entries.map((entry) => entry.when));

async function openDb(upTo) {
  const client = openDatabaseSync();
  client.execSync('PRAGMA foreign_keys = ON;');
  await migrate(drizzle(client), upTo);
  return client;
}

const rows = (client, sql) => client.getAllSync(sql, []);
const meta = { appVersion: '1.0.5', createdAt: '2026-12-01T10:00:00.000Z', settings: { 'earnburn.settings': '{"state":{"language":"es"}}' } };

test('a backup from an older version is migrated and replaces every row', async () => {
  const current = await openDb();
  current.execSync(`
    INSERT INTO athlete_profile (age, height, weight) VALUES (40, 180, 90);
    INSERT INTO workout_sessions (id, date) VALUES ('now-1', '2026-12-17T18:00:00.000Z');
    INSERT INTO set_entries (id, workout_session_id, exercise_name, set_order, weight, reps) VALUES ('now-set', 'now-1', 'Squat', 1, 100, 5);
  `);

  // Written by a version that only had migrations up to 0007 (no discomfort reports yet).
  const backup = await openDb(7);
  backup.execSync(`
    INSERT INTO athlete_profile (age, height, weight) VALUES (39, 180, 85);
    INSERT INTO body_metrics (date, weight) VALUES ('2026-11-01', 85);
    INSERT INTO workout_sessions (id, date) VALUES ('old-1', '2026-11-30T18:00:00.000Z');
    INSERT INTO set_entries (id, workout_session_id, exercise_name, set_order, weight, reps) VALUES ('old-set', 'old-1', 'Bench Press', 1, 80, 8);
  `);
  stampBackup(backup, meta);

  const info = readBackupInfo(backup);
  assert.equal(info.appVersion, '1.0.5');
  assert.equal(info.createdAt, meta.createdAt);
  assert.deepEqual(info.settings, meta.settings);
  assert.ok(info.lastMigrationAt < latestMigrationAt());
  assertRestorable(info, latestMigrationAt());

  await migrate(drizzle(backup));
  const copied = replaceAllData(current, backup);

  assert.deepEqual(rows(current, 'SELECT age, weight FROM athlete_profile'), [{ age: 39, weight: 85 }]);
  assert.deepEqual(rows(current, 'SELECT id FROM workout_sessions'), [{ id: 'old-1' }]);
  assert.deepEqual(rows(current, 'SELECT id, exercise_name FROM set_entries'), [{ id: 'old-set', exercise_name: 'Bench Press' }]);
  assert.equal(rows(current, 'SELECT * FROM body_metrics').length, 1);
  assert.equal(copied.set_entries, 1);
  // The backup's own marker is not copied into the app's database.
  assert.ok(!dataTables(current).includes('earnburn_backup'));
  // The restored profile keeps its id, and new ones continue after it.
  current.execSync('INSERT INTO body_metrics (date, weight) VALUES (\'2026-12-18\', 84)');
  assert.equal(rows(current, 'SELECT COUNT(*) AS n FROM body_metrics')[0].n, 2);
});

test('measurements travel in the backup; one from before they existed restores with none', async () => {
  const backup = await openDb();
  backup.execSync(`INSERT INTO body_measurements (date, place, value_cm) VALUES ('2026-12-01', 'armLeft', 37.5)`);
  stampBackup(backup, meta);
  const current = await openDb();
  replaceAllData(current, backup);
  assert.deepEqual(rows(current, 'SELECT * FROM body_measurements'), [{ date: '2026-12-01', place: 'armLeft', value_cm: 37.5 }]);

  const older = await openDb(12);
  stampBackup(older, meta);
  await migrate(drizzle(older));
  replaceAllData(current, older);
  assert.deepEqual(rows(current, 'SELECT * FROM body_measurements'), []);
});

test('a broken backup leaves the current data untouched', async () => {
  const current = await openDb();
  current.execSync(`INSERT INTO workout_sessions (id, date) VALUES ('keep', '2026-12-17T18:00:00.000Z')`);

  const backup = await openDb();
  // A set whose session is missing: refused by the foreign key at commit.
  backup.execSync('PRAGMA foreign_keys = OFF;');
  backup.execSync(`INSERT INTO set_entries (id, workout_session_id, exercise_name, set_order, weight, reps) VALUES ('orphan', 'gone', 'Squat', 1, 100, 5)`);
  stampBackup(backup, meta);

  assert.throws(() => replaceAllData(current, backup));
  assert.deepEqual(rows(current, 'SELECT id FROM workout_sessions'), [{ id: 'keep' }]);
  assert.equal(rows(current, 'SELECT * FROM set_entries').length, 0);
  // The connection is usable afterwards: no transaction left open.
  current.execSync(`INSERT INTO workout_sessions (id, date) VALUES ('after', '2026-12-18T18:00:00.000Z')`);
});

test('files that are not backups, or come from a newer version, are refused', async () => {
  const plain = await openDb();
  assert.throws(() => readBackupInfo(plain), (e) => e instanceof BackupError && e.code === 'notBackup');

  const foreign = openDatabaseSync();
  foreign.execSync(`CREATE TABLE earnburn_backup (key TEXT PRIMARY KEY, value TEXT); INSERT INTO earnburn_backup VALUES ('app', 'other');`);
  assert.throws(() => readBackupInfo(foreign), (e) => e.code === 'notBackup');

  const newer = await openDb();
  stampBackup(newer, meta);
  newer.execSync(`INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('future', ${latestMigrationAt() + 1000})`);
  assert.throws(() => assertRestorable(readBackupInfo(newer), latestMigrationAt()), (e) => e.code === 'newerApp');

  const newerFormat = { ...readBackupInfo(newer), lastMigrationAt: null, format: 99 };
  assert.throws(() => assertRestorable(newerFormat, latestMigrationAt()), (e) => e.code === 'newerApp');
});

test('the WAL flag is cleared from serialized bytes', () => {
  const bytes = new Uint8Array(100);
  bytes[18] = 2;
  bytes[19] = 2;
  clearWalHeader(bytes);
  assert.equal(bytes[18], 1);
  assert.equal(bytes[19], 1);
});

test('the automatic backup runs once a day, and again after changes', () => {
  assert.equal(isAutoBackupDue({ lastDay: null, today: '2026-12-18', lastChanges: null, changes: 0 }), true);
  assert.equal(isAutoBackupDue({ lastDay: '2026-12-17', today: '2026-12-18', lastChanges: 5, changes: 5 }), true);
  assert.equal(isAutoBackupDue({ lastDay: '2026-12-18', today: '2026-12-18', lastChanges: 5, changes: 5 }), false);
  assert.equal(isAutoBackupDue({ lastDay: '2026-12-18', today: '2026-12-18', lastChanges: 5, changes: 9 }), true);
  // A fresh run that finds today's copy waits for changes.
  assert.equal(isAutoBackupDue({ lastDay: '2026-12-18', today: '2026-12-18', lastChanges: null, changes: 9 }), false);
});

test('seven automatic backups are kept, one per day', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const files = days.map((day) => ({ day, uri: `u-${day}` }));

  const plan = planAutoBackup(files, '2026-12-18');
  assert.equal(plan.keep.length, 6);
  assert.deepEqual(plan.remove.map((file) => file.day).sort(), ['2026-12-10', '2026-12-11']);

  const sameDay = planAutoBackup([...files.slice(-3), { day: '2026-12-18', uri: 'earlier-today' }], '2026-12-18');
  assert.deepEqual(sameDay.remove, [{ day: '2026-12-18', uri: 'earlier-today' }]);
  assert.equal(sameDay.keep.length, 3);
});

test('backup names and folder labels read well', () => {
  const now = new Date(2026, 11, 18, 9, 5);
  assert.equal(backupFileName(now, 'manual'), 'earnburn-2026-12-18-0905.earnburn');
  assert.equal(backupFileName(now, 'auto'), 'earnburn-auto-2026-12-18.earnburn');
  assert.equal(
    folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FEarnBurn'),
    'Documents/EarnBurn'
  );
  assert.equal(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADownload'), 'Download');
});
