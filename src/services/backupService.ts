import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { deserializeDatabaseSync, SQLiteDatabase } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import migrations from '../../drizzle/migrations';
import { expoDb } from '../db/client';
import {
    assertRestorable,
    BACKED_UP_SETTINGS,
    BackupError,
    BackupInfo,
    clearWalHeader,
    readBackupInfo,
    replaceAllData,
    SqlClient,
    stampBackup,
} from '../db/backupData';
import type { AutoBackupWriter } from '../store/backupStore';
import { CURRENT_VERSION } from '../store/updateStore';
import { backupFileName } from './backupSchedule';

const MIME_TYPE = 'application/octet-stream';
/** The copy of the current data kept on the phone before every restore. */
const SAFETY_FILE_NAME = 'before-restore.earnburn';

const asClient = (database: SQLiteDatabase): SqlClient => ({
    execSync: (source) => database.execSync(source),
    getAllSync: <T>(source: string, params: Parameters<SqlClient['runSync']>[1]) => database.getAllSync<T>(source, params),
    runSync: (source, params) => database.runSync(source, params),
});

/** True when the user closed the file picker without choosing. */
export function isPickerCancelled(error: unknown): boolean {
    const text = `${(error as { code?: string })?.code ?? ''} ${(error as Error)?.message ?? ''}`;
    return /cancel/i.test(text);
}

function currentSettings(): Record<string, string> {
    const settings: Record<string, string> = {};
    for (const key of BACKED_UP_SETTINGS) {
        const value = Storage.getItemSync(key);
        if (value !== null) settings[key] = value;
    }
    return settings;
}

/** The whole database and the settings, as the bytes of a backup file. */
export function buildBackupBytes(now: Date = new Date()): Uint8Array {
    const copy = deserializeDatabaseSync(clearWalHeader(expoDb.serializeSync()));
    try {
        stampBackup(asClient(copy), { appVersion: CURRENT_VERSION, createdAt: now.toISOString(), settings: currentSettings() });
        return copy.serializeSync();
    } finally {
        copy.closeSync();
    }
}

/** Writes a backup into a folder picked with `Directory.pickDirectoryAsync`. Returns the file. */
export function writeBackupTo(folderUri: string, name: string, bytes: Uint8Array = buildBackupBytes()): File {
    const file = new Directory(folderUri).createFile(name, MIME_TYPE);
    file.write(bytes);
    return file;
}

/**
 * "Export": Android's picker opens, the athlete chooses a folder, and the
 * backup is saved there. Resolves with the folder, or null if cancelled.
 */
export async function exportBackupToFolder(initialFolderUri?: string | null): Promise<{ folderUri: string; fileName: string } | null> {
    let folderUri: string;
    try {
        folderUri = (await Directory.pickDirectoryAsync(initialFolderUri ?? undefined)).uri;
    } catch (e) {
        if (isPickerCancelled(e)) return null;
        throw e;
    }
    const fileName = backupFileName(new Date(), 'manual');
    writeBackupTo(folderUri, fileName);
    return { folderUri, fileName };
}

/** "Share": the same file through the share sheet (Drive, mail, WhatsApp…). */
export async function shareBackup(dialogTitle: string): Promise<void> {
    const file = new File(Paths.cache, backupFileName(new Date(), 'manual'));
    if (file.exists) file.delete();
    file.write(buildBackupBytes());
    await Sharing.shareAsync(file.uri, { mimeType: MIME_TYPE, dialogTitle });
}

export interface PickedBackup {
    info: BackupInfo;
    /** Opened in memory; pass to `restoreBackup` or `closeBackup`. */
    database: SQLiteDatabase;
}

/** Latest migration this build knows, as Drizzle records it. */
const latestMigrationAt = () => Math.max(...migrations.journal.entries.map((entry) => entry.when));

/**
 * Lets the athlete pick a backup file and checks it can be restored. Resolves
 * null if cancelled; throws a `BackupError` for a file that is not a backup or
 * comes from a newer version.
 */
export async function pickBackup(): Promise<PickedBackup | null> {
    let pickedUri: string | undefined;
    try {
        const picked = await File.pickFileAsync(undefined, '*/*');
        pickedUri = (Array.isArray(picked) ? picked[0] : picked)?.uri;
    } catch (e) {
        if (isPickerCancelled(e)) return null;
        throw e;
    }
    if (!pickedUri) return null;
    const file = new File(pickedUri);

    let database: SQLiteDatabase;
    try {
        database = deserializeDatabaseSync(clearWalHeader(await file.bytes()));
    } catch {
        throw new BackupError('notBackup', 'The file is not a database');
    }
    try {
        const info = readBackupInfo(asClient(database));
        assertRestorable(info, latestMigrationAt());
        return { info, database };
    } catch (e) {
        database.closeSync();
        throw e;
    }
}

export function closeBackup(picked: PickedBackup): void {
    picked.database.closeSync();
}

/**
 * Replaces all data and the saved settings with the backup's. The current
 * data is first copied to the app's own folder, and the replacement runs in
 * one transaction: on failure nothing changes. Closes the backup.
 */
export async function restoreBackup(picked: PickedBackup): Promise<void> {
    try {
        const safety = new File(Paths.document, SAFETY_FILE_NAME);
        if (safety.exists) safety.delete();
        safety.write(buildBackupBytes());

        // Same as at startup: a backup from an older version gets the newer migrations.
        picked.database.execSync('PRAGMA foreign_keys = ON;');
        await migrate(drizzle(picked.database), migrations);

        replaceAllData(asClient(expoDb), asClient(picked.database));

        for (const key of BACKED_UP_SETTINGS) {
            const value = picked.info.settings[key];
            if (typeof value === 'string') Storage.setItemSync(key, value);
        }
    } finally {
        picked.database.closeSync();
    }
}

/** Files and database for the automatic backup. */
export const autoBackupWriter: AutoBackupWriter = {
    write: (folderUri, name) => writeBackupTo(folderUri, name).uri,
    remove: (uri) => new File(uri).delete(),
    changes: () => expoDb.getFirstSync<{ n: number }>('SELECT total_changes() AS n')?.n ?? 0,
};
