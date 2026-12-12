import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { setEntries, skippedExercises, workoutDayStatus, workoutSessions } from '../db/schema';
import { LastPerformance, pickRecentPerformances } from '../training/lastPerformance';
import { LoggedExercise } from '../training/loadRamp';
import { SkipReason } from '../training/sessionSummary';
import { WorkoutDayStatusData } from './workoutDayStatusRepository';

export interface WorkoutSessionData {
    id: string;
    date: string;
    durationSeconds?: number;
    durationMs?: number;
    rpe?: number;
    notes?: string;
    plannedSessionId?: string;
}

export interface SetEntryData {
    id: string;
    exerciseName: string;
    setOrder: number;
    weight: number;
    reps: number;
    rpe?: number;
    isWarmup: boolean;
}

export interface SkippedExerciseData {
    id: string;
    exerciseName: string;
    reason: SkipReason;
}

export interface TrainingLogEntry {
    exerciseName: string;
    weight: number;
    reps: number;
    /** ISO timestamp of the session the set belongs to. */
    date: string;
}

const isWorkingSet = sql`coalesce(${setEntries.isWarmup}, 0) = 0`;

export const workoutRepository = {
    /**
     * Stores a finished workout — the session, its sets, the exercises marked as
     * not done and the progress of the planned day — in one transaction, so a
     * failure leaves nothing behind.
     */
    saveWorkout: async (workout: {
        session: WorkoutSessionData;
        sets: SetEntryData[];
        skipped?: SkippedExerciseData[];
        dayStatus?: WorkoutDayStatusData;
    }) => {
        const { session, sets, skipped = [], dayStatus } = workout;

        db.transaction((tx) => {
            tx.insert(workoutSessions).values({
                id: session.id,
                date: session.date,
                durationSeconds: session.durationSeconds,
                durationMs: session.durationMs,
                rpe: session.rpe,
                notes: session.notes,
                plannedSessionId: session.plannedSessionId,
            }).run();

            if (sets.length > 0) {
                tx.insert(setEntries).values(sets.map((set) => ({
                    id: set.id,
                    workoutSessionId: session.id,
                    exerciseName: set.exerciseName,
                    setOrder: set.setOrder,
                    weight: set.weight,
                    reps: set.reps,
                    rpe: set.rpe,
                    isWarmup: set.isWarmup,
                }))).run();
            }

            if (skipped.length > 0) {
                tx.insert(skippedExercises).values(skipped.map((item) => ({
                    id: item.id,
                    workoutSessionId: session.id,
                    exerciseName: item.exerciseName,
                    reason: item.reason,
                }))).run();
            }

            if (!dayStatus) return;

            const key = and(
                eq(workoutDayStatus.mesocycleId, dayStatus.mesocycleId),
                eq(workoutDayStatus.week, dayStatus.week),
                eq(workoutDayStatus.dayId, dayStatus.dayId)
            );
            const existing = tx.select().from(workoutDayStatus).where(key).get();

            // Re-logging a finished day must not lock the days that follow it again.
            if (existing?.status === 'completed' && dayStatus.status !== 'completed') return;

            tx.insert(workoutDayStatus)
                .values(dayStatus)
                .onConflictDoUpdate({
                    target: [workoutDayStatus.mesocycleId, workoutDayStatus.week, workoutDayStatus.dayId],
                    set: {
                        status: dayStatus.status,
                        totalExercises: dayStatus.totalExercises,
                        completedExercises: dayStatus.completedExercises,
                        skippedExercises: dayStatus.skippedExercises,
                        completedAt: dayStatus.completedAt,
                    },
                })
                .run();
        });
    },

    /** Every working set ever logged, newest session first. */
    getTrainingLog: async (): Promise<TrainingLogEntry[]> => {
        return await db
            .select({
                exerciseName: setEntries.exerciseName,
                weight: setEntries.weight,
                reps: setEntries.reps,
                date: workoutSessions.date,
            })
            .from(setEntries)
            .innerJoin(workoutSessions, eq(setEntries.workoutSessionId, workoutSessions.id))
            .where(isWorkingSet)
            .orderBy(desc(workoutSessions.date));
    },

    /** What was lifted in the last `sessions` sessions of each of these exercises, newest first. */
    getRecentPerformance: async (exerciseNames: string[], sessions: number): Promise<Record<string, LastPerformance[]>> => {
        if (exerciseNames.length === 0) return {};

        const rows = await db
            .select({
                exerciseName: setEntries.exerciseName,
                sessionId: workoutSessions.id,
                date: workoutSessions.date,
                setOrder: setEntries.setOrder,
                weight: setEntries.weight,
                reps: setEntries.reps,
            })
            .from(setEntries)
            .innerJoin(workoutSessions, eq(setEntries.workoutSessionId, workoutSessions.id))
            .where(and(inArray(setEntries.exerciseName, exerciseNames), isWorkingSet));

        return pickRecentPerformances(rows, sessions);
    },

    /** Every exercise with working sets in a session on or after `since` (an ISO timestamp), once per session. */
    getLoggedExercisesSince: async (since: string): Promise<LoggedExercise[]> => {
        return await db
            .selectDistinct({ exerciseName: setEntries.exerciseName, date: workoutSessions.date })
            .from(setEntries)
            .innerJoin(workoutSessions, eq(setEntries.workoutSessionId, workoutSessions.id))
            .where(and(gte(workoutSessions.date, since), isWorkingSet))
            .orderBy(desc(workoutSessions.date));
    },
};
