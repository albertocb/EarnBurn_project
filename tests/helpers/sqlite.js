/**
 * Runs the app's data layer against a real SQLite engine under node:test.
 *
 * The app talks to SQLite through expo-sqlite, which only exists on a device.
 * This file swaps it for an adapter over Node's built-in `node:sqlite` that
 * exposes the handful of methods Drizzle's Expo driver calls, so repositories
 * and migrations are tested with real foreign keys, transactions and upserts.
 */
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..', '..');

/** Wraps a node:sqlite database in the slice of the expo-sqlite API Drizzle uses. */
function toExpoClient(database) {
  return {
    execSync: (source) => database.exec(source),
    getAllSync: (source, params = []) => database.prepare(source).all(...params).map((row) => ({ ...row })),
    runSync: (source, params = []) => database.prepare(source).run(...params),
    prepareSync(source) {
      const statement = database.prepare(source);
      return {
        executeSync(params = []) {
          if (statement.columns().length > 0) {
            const rows = statement.all(...params);
            return { changes: 0, lastInsertRowId: 0, getAllSync: () => rows, getFirstSync: () => rows[0] ?? null };
          }
          const result = statement.run(...params);
          return {
            changes: Number(result.changes),
            lastInsertRowId: Number(result.lastInsertRowid),
            getAllSync: () => [],
            getFirstSync: () => null,
          };
        },
        executeForRawResultSync(params = []) {
          statement.setReturnArrays(true);
          const rows = statement.all(...params);
          return { getAllSync: () => rows };
        },
      };
    },
  };
}

/** A fresh in-memory database, with foreign keys off like a new expo-sqlite connection. */
function openDatabaseSync() {
  const database = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  const client = toExpoClient(database);
  client.raw = database;
  return client;
}

/**
 * Makes `require('expo-sqlite')` return the adapter and image requires return
 * a placeholder asset id, as Metro would. Call before loading app code.
 */
function installAppMocks() {
  const originalLoad = Module._load;
  Module._load = function load(request, ...rest) {
    if (request === 'expo-sqlite') return { openDatabaseSync };
    if (/\.(png|jpe?g)$/.test(request)) return 1;
    return originalLoad.call(this, request, ...rest);
  };
}

/** The bundled migrations, optionally only those up to journal index `upTo`. */
function readMigrations(upTo = Infinity) {
  const journal = JSON.parse(fs.readFileSync(path.join(ROOT, 'drizzle/meta/_journal.json'), 'utf8'));
  const entries = journal.entries.filter((entry) => entry.idx <= upTo);
  const migrations = {};
  for (const entry of entries) {
    const key = `m${String(entry.idx).padStart(4, '0')}`;
    migrations[key] = fs.readFileSync(path.join(ROOT, 'drizzle', `${entry.tag}.sql`), 'utf8');
  }
  return { journal: { ...journal, entries }, migrations };
}

/** Applies migrations the way the app does at startup, through Drizzle's Expo migrator. */
async function migrate(db, upTo) {
  const { migrate: run } = require('drizzle-orm/expo-sqlite/migrator');
  await run(db, readMigrations(upTo));
}

module.exports = { ROOT, installAppMocks, migrate, openDatabaseSync, readMigrations };
