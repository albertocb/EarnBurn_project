import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncGymReminders } from '../services/gymReminderService';
import { useGymScheduleStore } from '../store/gymScheduleStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';

const SETTLE_MS = 600;

/**
 * Keeps the gym reminders in step with the schedule, the plan and the
 * language. Also on leaving and opening the app: a finished session moves the
 * next reminders on to the next day of the plan.
 */
export function useGymReminderSync(ready: boolean) {
    const isLoaded = useProgramStore((state) => state.isLoaded);
    const macrocycles = useProgramStore((state) => state.macrocycles);
    const activeMacrocycleId = useProgramStore((state) => state.activeMacrocycleId);
    const language = useSettingsStore((state) => state.language);
    const enabled = useGymScheduleStore((state) => state.enabled);
    const weekdays = useGymScheduleStore((state) => state.weekdays);
    const sessionStart = useGymScheduleStore((state) => state.sessionStart);
    const travelMinutes = useGymScheduleStore((state) => state.travelMinutes);
    const prepMinutes = useGymScheduleStore((state) => state.prepMinutes);
    const skippedDay = useGymScheduleStore((state) => state.skippedDay);
    const daysOff = useGymScheduleStore((state) => state.daysOff);

    const canSync = ready && isLoaded;

    useEffect(() => {
        if (!canSync) return;
        // Tapping through the schedule changes it several times in a row: schedule once it settles.
        const timeout = setTimeout(() => syncGymReminders(), SETTLE_MS);
        return () => clearTimeout(timeout);
    }, [canSync, macrocycles, activeMacrocycleId, language, enabled, weekdays, sessionStart, travelMinutes, prepMinutes, skippedDay, daysOff]);

    useEffect(() => {
        if (!canSync) return;
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' || state === 'background') syncGymReminders();
        });
        return () => subscription.remove();
    }, [canSync]);
}
