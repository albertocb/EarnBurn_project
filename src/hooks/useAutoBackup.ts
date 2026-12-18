import { useEffect } from 'react';
import { AppState } from 'react-native';
import { autoBackupWriter } from '../services/backupService';
import { useBackupStore } from '../store/backupStore';

/**
 * Writes the daily backup when the app opens or comes back, and again when it
 * is left after the data changed (a workout just logged). The store decides
 * whether one is due.
 */
export function useAutoBackup(ready: boolean) {
    useEffect(() => {
        if (!ready) return;
        const run = () => useBackupStore.getState().runAutoIfDue(autoBackupWriter);
        run();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' || state === 'background') run();
        });
        return () => subscription.remove();
    }, [ready]);
}
