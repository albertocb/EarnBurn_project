import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncMeasurementReminder } from '../services/measurementReminderService';
import { useMeasurementStore } from '../store/measurementStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';

/**
 * Keeps the reminder to measure in step with what was measured, the plan and
 * the language. Also on leaving the app: the session just logged may have
 * ended a block.
 */
export function useMeasurementReminderSync(ready: boolean) {
    const plansLoaded = useProgramStore((state) => state.isLoaded);
    const macrocycles = useProgramStore((state) => state.macrocycles);
    const measurementsLoaded = useMeasurementStore((state) => state.isLoaded);
    const entries = useMeasurementStore((state) => state.entries);
    const enabled = useSettingsStore((state) => state.measureReminder);
    const language = useSettingsStore((state) => state.language);

    const canSync = ready && plansLoaded && measurementsLoaded;

    useEffect(() => {
        if (canSync) syncMeasurementReminder();
    }, [canSync, macrocycles, entries, enabled, language]);

    useEffect(() => {
        if (!canSync) return;
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' || state === 'background') syncMeasurementReminder();
        });
        return () => subscription.remove();
    }, [canSync]);
}
