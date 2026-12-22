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
            partialize: ({ enabled, weekdays, sessionStart, travelMinutes, prepMinutes, skippedDay }) => ({
                enabled,
                weekdays,
                sessionStart,
                travelMinutes,
                prepMinutes,
                skippedDay,
            }),
        }
    )
);

/** The schedule alone, without the store's actions. */
export function currentGymSchedule(): GymSchedule {
    const { enabled, weekdays, sessionStart, travelMinutes, prepMinutes, skippedDay } = useGymScheduleStore.getState();
    return { enabled, weekdays, sessionStart, travelMinutes, prepMinutes, skippedDay };
}
