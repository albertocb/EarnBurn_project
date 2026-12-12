import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { workoutDayStatus } from '../db/schema';

export interface WorkoutDayStatusData {
    mesocycleId: string;
    /** 1-based calendar week inside the mesocycle, as text. */
    week: string;
    dayId: string;
    status: 'completed' | 'partial';
    totalExercises: number;
    completedExercises: number;
    /** Exercises marked as not done. Days logged before this existed have none. */
    skippedExercises: number;
    completedAt: string;
}

function toStatusData(row: typeof workoutDayStatus.$inferSelect): WorkoutDayStatusData {
    return { ...row, status: row.status === 'completed' ? 'completed' : 'partial' };
}

/** Read side only: statuses are written together with the workout they describe. */
export const workoutDayStatusRepository = {
    getStatusesForWeek: async (mesocycleId: string, week: string) => {
        const rows = await db.select()
            .from(workoutDayStatus)
            .where(and(eq(workoutDayStatus.mesocycleId, mesocycleId), eq(workoutDayStatus.week, week)));

        const byDay: Record<string, WorkoutDayStatusData> = {};
        for (const row of rows) byDay[row.dayId] = toStatusData(row);
        return byDay;
    },

    getAllStatuses: async (): Promise<WorkoutDayStatusData[]> => {
        const rows = await db.select().from(workoutDayStatus);
        return rows.map(toStatusData);
    },
};
