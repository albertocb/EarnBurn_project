import Storage from 'expo-sqlite/kv-store';
import { createJSONStorage } from 'zustand/middleware';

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
