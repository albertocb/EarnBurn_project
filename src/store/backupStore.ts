import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AutoBackupFile, backupFileName, isAutoBackupDue, planAutoBackup } from '../services/backupSchedule';
import { toLocalDayKey } from '../utils/date';
import { persistStorage } from './storage';

/** The device side of an automatic backup, so the store can be tested without files. */
export interface AutoBackupWriter {
    /** Writes a backup named `name` into the folder; returns its URI. */
    write: (folderUri: string, name: string) => string;
    /** Deletes a file written earlier. May throw if it is already gone. */
    remove: (uri: string) => void;
    /** A counter that moves whenever the database is written to. */
    changes: () => number;
}

interface BackupState {
    autoEnabled: boolean;
    /** The folder automatic backups go to, picked once with Android's picker. */
    folderUri: string | null;
    /** The folder of the last manual export, where the picker opens next time. */
    lastExportFolderUri: string | null;
    /** The automatic backups on disk, newest last. */
    autoFiles: AutoBackupFile[];
    /** When the last automatic backup was written, in ms. */
    lastAutoAt: number | null;
    /** Whether the last automatic attempt failed (e.g. the folder was deleted). */
    lastAutoFailed: boolean;

    setAuto: (enabled: boolean, folderUri?: string) => void;
    setLastExportFolder: (folderUri: string) => void;
    /** Writes today's automatic backup if one is due. Never throws. */
    runAutoIfDue: (writer: AutoBackupWriter, now?: Date) => boolean;
}

/** Database changes seen at the last automatic backup of this run. Not persisted: a new run starts by day. */
let changesAtLastBackup: number | null = null;

/** For tests: forget the changes seen in this run. */
export function resetBackupRun(): void {
    changesAtLastBackup = null;
}

/**
 * Where and when the data is backed up. Kept apart from the database and out
 * of the backups themselves: the folder belongs to this phone.
 */
export const useBackupStore = create<BackupState>()(
    persist(
        (set, get) => ({
            autoEnabled: false,
            folderUri: null,
            lastExportFolderUri: null,
            autoFiles: [],
            lastAutoAt: null,
            lastAutoFailed: false,

            setAuto: (enabled, folderUri) =>
                set((state) => {
                    const folder = folderUri ?? state.folderUri;
                    const folderChanged = folder !== state.folderUri;
                    if (folderChanged) changesAtLastBackup = null;
                    return {
                        autoEnabled: enabled && folder !== null,
                        folderUri: folder,
                        // Copies in the old folder stay there; only the new folder's are pruned.
                        autoFiles: folderChanged ? [] : state.autoFiles,
                        lastAutoAt: folderChanged ? null : state.lastAutoAt,
                        lastAutoFailed: false,
                    };
                }),

            setLastExportFolder: (folderUri) => set({ lastExportFolderUri: folderUri }),

            runAutoIfDue: (writer, now = new Date()) => {
                const { autoEnabled, folderUri, autoFiles, lastAutoAt } = get();
                if (!autoEnabled || !folderUri) return false;

                const today = toLocalDayKey(now);
                let changes: number;
                try {
                    changes = writer.changes();
                } catch {
                    changes = 0;
                }
                const lastDay = lastAutoAt === null ? null : toLocalDayKey(new Date(lastAutoAt));
                if (!isAutoBackupDue({ lastDay, today, lastChanges: changesAtLastBackup, changes })) {
                    // Today's copy was made by an earlier run: changes from here on are new.
                    if (changesAtLastBackup === null) changesAtLastBackup = changes;
                    return false;
                }

                const { remove, keep } = planAutoBackup(autoFiles, today);
                try {
                    for (const file of remove) {
                        try {
                            writer.remove(file.uri);
                        } catch {
                            // Deleted by hand already: nothing to do.
                        }
                    }
                    const uri = writer.write(folderUri, backupFileName(now, 'auto'));
                    changesAtLastBackup = changes;
                    set({ autoFiles: [...keep.reverse(), { day: today, uri }], lastAutoAt: now.getTime(), lastAutoFailed: false });
                    return true;
                } catch (e) {
                    console.warn('Automatic backup failed', e);
                    set({ autoFiles: keep.reverse(), lastAutoFailed: true });
                    return false;
                }
            },
        }),
        {
            name: 'earnburn.backup',
            storage: persistStorage,
            partialize: ({ autoEnabled, folderUri, lastExportFolderUri, autoFiles, lastAutoAt, lastAutoFailed }) => ({
                autoEnabled,
                folderUri,
                lastExportFolderUri,
                autoFiles,
                lastAutoAt,
                lastAutoFailed,
            }),
        }
    )
);
