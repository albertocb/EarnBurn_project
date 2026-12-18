/**
 * The database side of backups, kept apart from files and pickers so it runs
 * under node:test as well as on the phone.
 *
 * A backup is a copy of the SQLite database with one extra table,
 * `earnburn_backup`, that says what it is: the format, the app version that
 * wrote it, when, and the device settings that are not in the database.
 * Drizzle's own `__drizzle_migrations` table travels with it, so a backup
 * from an older version can be brought up to date with the app's migrations
 * before its rows are copied in.
 */

export type BindValue = string | number | null | Uint8Array | boolean;

/** The slice of expo-sqlite's database that backups use. */
export interface SqlClient {
    execSync(source: string): void;
    getAllSync<T>(source: string, params: BindValue[]): T[];
    runSync(source: string, params: BindValue[]): unknown;
}

export const BACKUP_FORMAT = 1;
export const BACKUP_TABLE = 'earnburn_backup';
const MIGRATIONS_TABLE = '__drizzle_migrations';
const APP_ID = 'earnburn';

/** Device settings saved with the data: the language and the gym schedule. */
export const BACKED_UP_SETTINGS = ['earnburn.settings', 'earnburn.gymSchedule'] as const;

export interface BackupMeta {
    appVersion: string;
    /** ISO time the backup was made. */
    createdAt: string;
    /** Saved settings, by key, as the stores keep them. */
    settings: Record<string, string>;
}

export interface BackupInfo extends BackupMeta {
    format: number;
    /** Timestamp of the newest migration in the backup, null if it has none. */
    lastMigrationAt: number | null;
}

export type BackupErrorCode = 'notBackup' | 'newerApp';

export class BackupError extends Error {
    constructor(readonly code: BackupErrorCode, message: string) {
        super(message);
        this.name = 'BackupError';
    }
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Marks a copy of the database as an EarnBurn backup. */
export function stampBackup(copy: SqlClient, meta: BackupMeta): void {
    copy.execSync(`DROP TABLE IF EXISTS ${BACKUP_TABLE}; CREATE TABLE ${BACKUP_TABLE} (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`);
    const rows: [string, string][] = [
        ['app', APP_ID],
        ['format', String(BACKUP_FORMAT)],
        ['appVersion', meta.appVersion],
        ['createdAt', meta.createdAt],
        ['settings', JSON.stringify(meta.settings)],
    ];
    for (const [key, value] of rows) {
        copy.runSync(`INSERT INTO ${BACKUP_TABLE} (key, value) VALUES (?, ?)`, [key, value]);
    }
}

/** What a backup says about itself. Throws `notBackup` for any other file. */
export function readBackupInfo(backup: SqlClient): BackupInfo {
    let entries: { key: string; value: string }[];
    try {
        entries = backup.getAllSync<{ key: string; value: string }>(`SELECT key, value FROM ${BACKUP_TABLE}`, []);
    } catch {
        // Not SQLite, or SQLite without the table: either way not ours.
        throw new BackupError('notBackup', 'The file is not an EarnBurn backup');
    }
    const values = new Map(entries.map((entry) => [entry.key, entry.value]));
    if (values.get('app') !== APP_ID) throw new BackupError('notBackup', 'The file is not an EarnBurn backup');

    let settings: Record<string, string> = {};
    try {
        const parsed = JSON.parse(values.get('settings') ?? '{}');
        if (parsed && typeof parsed === 'object') settings = parsed;
    } catch {
        // Settings are a convenience; the data restores without them.
    }

    let lastMigrationAt: number | null = null;
    try {
        const [row] = backup.getAllSync<{ last: number | null }>(`SELECT MAX(created_at) AS last FROM ${MIGRATIONS_TABLE}`, []);
        lastMigrationAt = row?.last == null ? null : Number(row.last);
    } catch {
        lastMigrationAt = null;
    }

    return {
        format: Number(values.get('format') ?? 0),
        appVersion: values.get('appVersion') ?? '',
        createdAt: values.get('createdAt') ?? '',
        settings,
        lastMigrationAt,
    };
}

/**
 * Refuses a backup this version cannot read: one written in a newer format,
 * or by a version whose database has migrations this one does not know.
 * Older backups are fine; they are migrated before restoring.
 */
export function assertRestorable(info: BackupInfo, latestMigrationAt: number): void {
    if (info.format > BACKUP_FORMAT || (info.lastMigrationAt !== null && info.lastMigrationAt > latestMigrationAt)) {
        throw new BackupError('newerApp', 'The backup comes from a newer version of EarnBurn');
    }
}

/** Tables holding the athlete's data: everything but SQLite's, Drizzle's and the backup's own. */
export function dataTables(client: SqlClient): string[] {
    return client
        .getAllSync<{ name: string }>(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN (?, ?) ORDER BY name`,
            [MIGRATIONS_TABLE, BACKUP_TABLE]
        )
        .map((row) => row.name);
}

const columnsOf = (client: SqlClient, table: string) =>
    client.getAllSync<{ name: string }>(`PRAGMA table_info(${quote(table)})`, []).map((row) => row.name);

/**
 * Replaces every row of `target` with those of `backup`, in one transaction:
 * if anything fails, `target` is left as it was. Both must have the same
 * schema, so migrate the backup first. Returns the rows copied per table.
 */
export function replaceAllData(target: SqlClient, backup: SqlClient): Record<string, number> {
    const tables = dataTables(target);
    const inBackup = new Set(dataTables(backup));
    const copied: Record<string, number> = {};

    target.execSync('BEGIN IMMEDIATE');
    try {
        // Foreign keys are checked at COMMIT, so tables can be filled in any order.
        target.execSync('PRAGMA defer_foreign_keys = ON');
        for (const table of tables) target.runSync(`DELETE FROM ${quote(table)}`, []);

        for (const table of tables) {
            copied[table] = 0;
            if (!inBackup.has(table)) continue;
            const backupColumns = new Set(columnsOf(backup, table));
            const columns = columnsOf(target, table).filter((column) => backupColumns.has(column));
            if (columns.length === 0) continue;

            const list = columns.map(quote).join(', ');
            const insert = `INSERT INTO ${quote(table)} (${list}) VALUES (${columns.map(() => '?').join(', ')})`;
            const rows = backup.getAllSync<Record<string, BindValue>>(`SELECT ${list} FROM ${quote(table)}`, []);
            for (const row of rows) target.runSync(insert, columns.map((column) => row[column] ?? null));
            copied[table] = rows.length;
        }
        target.execSync('COMMIT');
    } catch (e) {
        try {
            target.execSync('ROLLBACK');
        } catch {
            // Already rolled back by SQLite.
        }
        throw e;
    }
    return copied;
}

/**
 * A database serialized from a connection in WAL mode says so in its header,
 * and SQLite cannot open such bytes in memory. Bytes 18 and 19 back to 1
 * (rollback journal) make the same pages readable. Changes `bytes` in place.
 */
export function clearWalHeader(bytes: Uint8Array): Uint8Array {
    if (bytes.length > 19 && bytes[18] === 2 && bytes[19] === 2) {
        bytes[18] = 1;
        bytes[19] = 1;
    }
    return bytes;
}
