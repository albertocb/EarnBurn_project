import { openDatabaseSync } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { createJSONStorage } from 'zustand/middleware';

/**
 * The key-value store's own connection: expo-sqlite gives out the same one for
 * the same name. It waits for its turn too, see src/db/client.ts.
 *
 * Exported only to keep it: once nothing holds this object, expo-sqlite closes
 * the connection under the store, and the next save crashes the app.
 */
export const storageDb = openDatabaseSync('ExpoSQLiteStorage');
storageDb.execSync('PRAGMA busy_timeout = 5000;');

/**
 * Storage for persisted stores. Reads are synchronous, so a store has its
 * saved state before the first screen renders.
 */
export const persistStorage = createJSONStorage(() => ({
    getItem: (name: string) => Storage.getItemSync(name),
    setItem: (name: string, value: string) => Storage.setItemSync(name, value),
    removeItem: (name: string) => {
        Storage.removeItemSync(name);
    },
}));
