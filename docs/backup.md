# Backups

Profile → **Backup** saves and restores all the athlete's data. Everything
stays on the phone, in folders the athlete picks; nothing is uploaded.

## What a backup is

A copy of the SQLite database (`earn_burn.db`) with one more table,
`earnburn_backup`, holding:

| key          | value                                                     |
|--------------|-----------------------------------------------------------|
| `app`        | `earnburn`, so other SQLite files are refused             |
| `format`     | `1`; a newer format is refused                            |
| `appVersion` | the version that wrote it                                 |
| `createdAt`  | ISO time                                                  |
| `settings`   | JSON of the device settings: language and gym schedule, days off included |

Drizzle's `__drizzle_migrations` travels with it. Files are named
`earnburn-YYYY-MM-DD-HHMM.earnburn` (manual) and
`earnburn-auto-YYYY-MM-DD.earnburn` (daily). They weigh a few hundred KB at most.

The copy is made with `serializeSync()` on the open connection, so it includes
what is still in the WAL. Serialized bytes of a WAL database cannot be opened in
memory, so bytes 18–19 of the header are set back to 1 first
(`clearWalHeader`).

## Export

- **Save to phone**: Android's folder picker opens (like NewPipe's export) and
  the file is written there. The next export opens in the same folder.
- **Share**: the same file through the share sheet (Drive, mail, WhatsApp…).

## Restore

1. Pick a file. It is opened in memory and checked: it must carry
   `earnburn_backup`, and its newest migration must not be newer than the
   app's (`assertRestorable`).
2. The athlete confirms, seeing the backup's date and version.
3. The current data is saved to `before-restore.earnburn` in the app's own
   folder.
4. The backup gets the app's migrations (Drizzle's `migrate`), so a backup from
   an older version restores into a newer one.
5. `replaceAllData` empties every data table and fills it from the backup in
   one transaction with deferred foreign keys. On any failure, nothing changes.
6. The settings are written back and the stores reload.

## Daily automatic backup

Turned on with a folder picked once (its permission persists). A backup is
written when the app opens or comes back and none exists for today, and again
when the app is left after the data changed (`total_changes()` moved), so a
workout logged after the morning's copy is saved. A second copy of the same day
replaces the first; the newest 7 days are kept. The folder is outside the app,
so it survives uninstalling. If writing fails (folder deleted, permission
revoked), the screen says so and asks for the folder again.

Code: `src/db/backupData.ts` (database side, tested under node:test),
`src/services/backupSchedule.ts` (rules), `src/services/backupService.ts`
(files and pickers), `src/store/backupStore.ts`, `app/backup.tsx`.
