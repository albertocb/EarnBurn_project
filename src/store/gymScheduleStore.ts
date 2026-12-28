import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_GYM_SCHEDULE, GymSchedule } from '../training/gymReminders';
import { persistStorage } from './storage';

interface GymScheduleState extends GymSchedule {
    update: (changes: Partial<GymSchedule>) => void;
}

/**
 * When the athlete goes to the gym, for the reminders to get ready and to
 * leave. Kept on the device like the other settings, apart from the plan.
 */
export const useGymScheduleStore = create<GymScheduleState>()(
    persist(
        (set) => ({
            ...DEFAULT_GYM_SCHEDULE,
            update: (changes) => set(changes),
        }),
        {
            name: 'earnburn.gymSchedule',
            storage: persistStorage,
            partialize: ({ enabled, weekdays, daysChosen, sessionStart, travelMinutes, prepMinutes, skippedDay, daysOff }) => ({
                enabled,
                weekdays,
                daysChosen,
                sessionStart,
                travelMinutes,
                prepMinutes,
                skippedDay,
                daysOff,
            }),
            // Saved before `daysChosen` existed: other days than the default ones were picked by hand.
            merge: (persisted, current) => {
                const saved = (persisted ?? {}) as Partial<GymSchedule>;
                const weekdays = saved.weekdays ?? current.weekdays;
                const daysChosen = saved.daysChosen ?? weekdays.join() !== DEFAULT_GYM_SCHEDULE.weekdays.join();
                return { ...current, ...saved, daysChosen };
            },
        }
    )
);

/** The schedule alone, without the store's actions. */
export function currentGymSchedule(): GymSchedule {
    const { enabled, weekdays, daysChosen, sessionStart, travelMinutes, prepMinutes, skippedDay, daysOff } =
        useGymScheduleStore.getState();
    return { enabled, weekdays, daysChosen, sessionStart, travelMinutes, prepMinutes, skippedDay, daysOff };
}
