import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';
import * as schema from './schema';

const DB_NAME = 'earn_burn.db';

/** The raw connection, for what Drizzle does not cover (backups). */
export const expoDb = openDatabaseSync(DB_NAME);

// SQLite leaves foreign keys off for every new connection, so without this
// none of the ON DELETE CASCADE rules in the schema would run.
expoDb.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export const db = drizzle(expoDb, { schema });

/**
 * The Expo driver is synchronous: `db.transaction` commits as soon as its
 * callback returns. Callbacks must therefore be synchronous and finish each
 * query with `.run()`, `.all()` or `.get()` — an `async` callback would
 * commit an empty transaction and run its queries afterwards, unprotected.
 */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
