/**
 * When to write the automatic backup and which old ones to delete. Pure, so
 * the rules are tested without files.
 */

/** How many automatic backups are kept, one per day. */
export const AUTO_BACKUPS_KEPT = 7;

export interface AutoBackupFile {
    /** Local day it was written, `YYYY-MM-DD`. */
    day: string;
    /** Where it was written (a content:// URI on Android). */
    uri: string;
}

/**
 * Due when today has no automatic backup yet, or when the data changed since
 * the last one written by this run of the app: a workout logged after the
 * morning's copy is saved when the app is left.
 */
export function isAutoBackupDue(options: {
    lastDay: string | null;
    today: string;
    lastChanges: number | null;
    changes: number;
}): boolean {
    const { lastDay, today, lastChanges, changes } = options;
    if (lastDay !== today) return true;
    return lastChanges !== null && changes !== lastChanges;
}

/**
 * Today's backup replaces any earlier one of the same day; past the newest
 * `kept` days, the oldest go. Returns the files to delete and the list to
 * keep once today's is written.
 */
export function planAutoBackup(
    files: AutoBackupFile[],
    today: string,
    kept: number = AUTO_BACKUPS_KEPT
): { remove: AutoBackupFile[]; keep: AutoBackupFile[] } {
    const others = files.filter((file) => file.day !== today).sort((a, b) => b.day.localeCompare(a.day));
    const keep = others.slice(0, Math.max(0, kept - 1));
    const remove = [...files.filter((file) => file.day === today), ...others.slice(keep.length)];
    return { remove, keep };
}

/** `earnburn-2026-12-18-1430.earnburn` for a manual copy, `earnburn-auto-2026-12-18.earnburn` for the daily one. */
export function backupFileName(now: Date, kind: 'manual' | 'auto'): string {
    const pad = (value: number) => value.toString().padStart(2, '0');
    const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return kind === 'auto'
        ? `earnburn-auto-${day}.earnburn`
        : `earnburn-${day}-${pad(now.getHours())}${pad(now.getMinutes())}.earnburn`;
}

/**
 * A readable name for a folder picked through Android's file picker:
 * `content://…/tree/primary%3ADocuments%2FEarnBurn` reads `Documents/EarnBurn`.
 */
export function folderLabel(uri: string): string {
    let path = uri;
    try {
        path = decodeURIComponent(uri);
    } catch {
        // Keep the raw text.
    }
    const tree = path.split('/tree/')[1] ?? path;
    const withoutDocument = tree.split('/document/')[0].replace(/\/+$/, '');
    const afterVolume = withoutDocument.includes(':') ? withoutDocument.slice(withoutDocument.indexOf(':') + 1) : withoutDocument;
    return afterVolume || withoutDocument || uri;
}
