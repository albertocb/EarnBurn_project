import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncTrainingDays } from '../services/trainingDaysService';
import { useGymScheduleStore } from '../store/gymScheduleStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUserStore } from '../store/userStore';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';

const SETTLE_MS = 600;

/**
 * Keeps the training days shared with Pollo y Arroz in step with the plan, the
 * schedule, the workouts and the profile. Also on opening and leaving the
 * app, so the days move on with the calendar.
 */
export function useTrainingDaysSync(ready: boolean) {
    const isLoaded = useProgramStore((state) => state.isLoaded);
    const macrocycles = useProgramStore((state) => state.macrocycles);
    const activeMacrocycleId = useProgramStore((state) => state.activeMacrocycleId);
    const language = useSettingsStore((state) => state.language);
    const shareTraining = useSettingsStore((state) => state.shareTraining);
    const warmupEffort = useSettingsStore((state) => state.warmupEffort);
    const enabled = useGymScheduleStore((state) => state.enabled);
    const weekdays = useGymScheduleStore((state) => state.weekdays);
    const sessionStart = useGymScheduleStore((state) => state.sessionStart);
    const skippedDay = useGymScheduleStore((state) => state.skippedDay);
    const daysOff = useGymScheduleStore((state) => state.daysOff);
    const profile = useUserStore((state) => state.profile);
    // The draft closes once its workout is saved.
    const isTraining = useWorkoutDraftStore((state) => state.draft !== null);

    const canSync = ready && isLoaded;

    useEffect(() => {
        if (!canSync) return;
        const timeout = setTimeout(() => syncTrainingDays(), SETTLE_MS);
        return () => clearTimeout(timeout);
    }, [canSync, macrocycles, activeMacrocycleId, language, shareTraining, warmupEffort, enabled, weekdays, sessionStart, skippedDay, daysOff, profile, isTraining]);

    useEffect(() => {
        if (!canSync || !shareTraining) return;
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' || state === 'background') syncTrainingDays();
        });
        return () => subscription.remove();
    }, [canSync, shareTraining]);
}
