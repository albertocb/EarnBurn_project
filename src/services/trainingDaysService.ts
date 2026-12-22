import { clearPublished, isAvailable, publish } from 'shared-health-contract';
import { localizeDayName } from '../i18n/content';
import { athleteRepository } from '../repositories/athleteRepository';
import { workoutDayStatusRepository } from '../repositories/workoutDayStatusRepository';
import { workoutRepository } from '../repositories/workoutRepository';
import { currentGymSchedule } from '../store/gymScheduleStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';
import { buildTrainingDays, DURATION_LOOKBACK_DAYS } from '../training/trainingDays';

async function sync() {
    if (!isAvailable()) return;
    if (!useSettingsStore.getState().shareTraining) {
        await clearPublished();
        return;
    }

    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - DURATION_LOOKBACK_DAYS);
    const [statuses, sessions, profile] = await Promise.all([
        workoutDayStatusRepository.getAllStatuses(),
        workoutRepository.getSessionsSince(since.toISOString()),
        athleteRepository.getProfile(),
    ]);
    const { language, shareTraining, warmupEffort } = useSettingsStore.getState();
    // Turned off while reading: the next run in line clears what was shared.
    if (!shareTraining) return;
    const { macrocycles, activeMacrocycleId } = useProgramStore.getState();

    await publish('training_days', buildTrainingDays({
        now,
        schedule: currentGymSchedule(),
        macrocycles,
        activeMacrocycleId,
        statuses,
        sessions,
        athlete: profile,
        warmupEffort,
        localizeName: (name) => localizeDayName(name, language),
    }));
}

let running: Promise<void> = Promise.resolve();

/**
 * Replaces the training days Pollo y Arroz can read with the current ones, or
 * removes them when sharing is off. Calls run one after another, so an older
 * one never overwrites a newer one.
 */
export function syncTrainingDays(): Promise<void> {
    running = running
        .then(sync)
        .catch((e) => console.error('Failed to share the training days', e));
    return running;
}
