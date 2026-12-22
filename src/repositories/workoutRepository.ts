import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { discomfortReports, microcycles, plannedSessions, setEntries, skippedExercises, workoutDayStatus, workoutSessions } from '../db/schema';
import {
    BodyRegion,
    BodySide,
    DiscomfortIntensity,
    DiscomfortKind,
    DiscomfortReport,
    DiscomfortTrend,
    NextMorning,
    SavedDiscomfortReport,
} from '../training/discomfort';
import { AnalyticsService } from '../services/analyticsService';
import { LastPerformance, pickRecentPerformances } from '../training/lastPerformance';
import { LoggedExercise } from '../training/loadRamp';
import { SetKind } from '../training/myoReps';
import { SkipReason } from '../training/sessionSummary';
import { LoggedSession } from '../training/trainingDays';
import { WorkoutDayStatusData } from './workoutDayStatusRepository';

export interface WorkoutSessionData {
    id: string;
    date: string;
    durationSeconds?: number;
    durationMs?: number;
    /** The warm-up, counted in the duration. */
    warmupMs?: number;
    rpe?: number;
    notes?: string;
    plannedSessionId?: string;
}

export interface SetEntryData {
    id: string;
    exerciseName: string;
    setOrder: number;
    weight: number;
    /** Reps, or the contractions of a hold. */
    reps: number;
    rpe?: number;
    isWarmup: boolean;
    /** Only on holds: the seconds of each contraction. */
    holdSeconds?: number;
    /** Only on MyoReps sets: whether this row is the activation or a mini-set. */
    setKind?: SetKind;
}

export interface SkippedExerciseData {
    id: string;
    exerciseName: string;
    reason: SkipReason;
}

/** A working set with its session, for reports that show what was lifted each day. */
export interface SessionSetEntry {
    sessionId: string;
    /** ISO timestamp of the session. */
    date: string;
    exerciseName: string;
    setOrder: number;
    weight: number;
    reps: number;
    holdSeconds: number | null;
    setKind: string | null;
}

export interface TrainingLogEntry {
    exerciseName: string;
    weight: number;
    reps: number;
    /** Seconds of each contraction on a hold; null for a set of reps. */
    holdSeconds: number | null;
    /** The part of a MyoReps set; null for a straight set or a hold. */
    setKind: string | null;
    /** ISO timestamp of the session the set belongs to. */
    date: string;
}

/** How a report from an earlier session was the next morning, answered at the start of this one. */
export interface DiscomfortFollowUpData {
    reportId: string;
    nextMorning: NextMorning;
}

const isWorkingSet = sql`coalesce(${setEntries.isWarmup}, 0) = 0`;

/** A mini-set is done tired, a few seconds after the activation: no estimate of a max comes from it. */
const isNotMiniSet = or(isNull(setEntries.setKind), sql`${setEntries.setKind} <> 'myo-mini'`);

/** SQLite gives null for an empty column; reports use undefined. */
const orUndefined = <T>(value: T | null): T | undefined => value ?? undefined;

/** A row of `discomfort_reports` with the date of its session. */
function toSavedReport({ report, date }: { report: typeof discomfortReports.$inferSelect; date: string }): SavedDiscomfortReport {
    return {
        id: report.id,
        sessionId: report.workoutSessionId,
        date,
        kind: report.kind as DiscomfortKind,
        exerciseName: orUndefined(report.exerciseName),
        region: report.region as BodyRegion,
        side: orUndefined(report.side) as BodySide | undefined,
        spot: orUndefined(report.spot),
        intensity: orUndefined(report.intensity) as DiscomfortIntensity | undefined,
        score: orUndefined(report.score),
        easedWithWarmup: orUndefined(report.easedWithWarmup),
        trend: orUndefined(report.trend) as DiscomfortTrend | undefined,
        nextMorning: orUndefined(report.nextMorning) as NextMorning | undefined,
        note: orUndefined(report.note),
    };
}

export const workoutRepository = {
    /**
     * Stores a finished workout — the session, its sets, the exercises marked as
     * not done, the discomfort reported, the answers about earlier reports and
     * the progress of the planned day — in one transaction, so a failure leaves
     * nothing behind.
     */
    saveWorkout: async (workout: {
        session: WorkoutSessionData;
        sets: SetEntryData[];
        skipped?: SkippedExerciseData[];
        discomfort?: DiscomfortReport[];
        followUps?: DiscomfortFollowUpData[];
        dayStatus?: WorkoutDayStatusData;
    }) => {
        const { session, sets, skipped = [], discomfort = [], followUps = [], dayStatus } = workout;

        db.transaction((tx) => {
            tx.insert(workoutSessions).values({
                id: session.id,
                date: session.date,
                durationSeconds: session.durationSeconds,
                durationMs: session.durationMs,
                warmupMs: session.warmupMs,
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
                    holdSeconds: set.holdSeconds,
                    setKind: set.setKind,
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

            if (discomfort.length > 0) {
                tx.insert(discomfortReports).values(discomfort.map((report) => ({
                    id: report.id,
                    workoutSessionId: session.id,
                    kind: report.kind,
                    exerciseName: report.exerciseName,
                    region: report.region,
                    side: report.side,
                    spot: report.spot,
                    intensity: report.intensity,
                    score: report.score,
                    easedWithWarmup: report.easedWithWarmup,
                    trend: report.trend,
                    note: report.note,
                }))).run();
            }

            for (const followUp of followUps) {
                tx.update(discomfortReports)
                    .set({ nextMorning: followUp.nextMorning })
                    .where(eq(discomfortReports.id, followUp.reportId))
                    .run();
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
                holdSeconds: setEntries.holdSeconds,
                setKind: setEntries.setKind,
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
                holdSeconds: setEntries.holdSeconds,
                setKind: setEntries.setKind,
            })
            .from(setEntries)
            .innerJoin(workoutSessions, eq(setEntries.workoutSessionId, workoutSessions.id))
            .where(and(inArray(setEntries.exerciseName, exerciseNames), isWorkingSet));

        return pickRecentPerformances(rows, sessions);
    },

    /** The best estimated 1RM ever logged for each of these exercises, from sets counted in reps (not mini-sets). */
    getBestEstimatedMaxes: async (exerciseNames: string[]): Promise<Record<string, number>> => {
        if (exerciseNames.length === 0) return {};

        const rows = await db
            .select({ exerciseName: setEntries.exerciseName, weight: setEntries.weight, reps: setEntries.reps })
            .from(setEntries)
            .where(and(inArray(setEntries.exerciseName, exerciseNames), isWorkingSet, isNull(setEntries.holdSeconds), isNotMiniSet));

        const best: Record<string, number> = {};
        for (const row of rows) {
            const estimate = AnalyticsService.calculate1RM(row.weight, row.reps);
            if (estimate > (best[row.exerciseName] ?? 0)) best[row.exerciseName] = estimate;
        }
        return best;
    },

    /** The discomfort reported in sessions on or after `since` (an ISO timestamp), newest first. */
    getDiscomfortSince: async (since: string): Promise<SavedDiscomfortReport[]> => {
        const rows = await db
            .select({ report: discomfortReports, date: workoutSessions.date })
            .from(discomfortReports)
            .innerJoin(workoutSessions, eq(discomfortReports.workoutSessionId, workoutSessions.id))
            .where(gte(workoutSessions.date, since))
            .orderBy(desc(workoutSessions.date));
        return rows.map(toSavedReport);
    },

    /** Every discomfort report ever saved, newest session first. */
    getDiscomfortHistory: async (): Promise<SavedDiscomfortReport[]> => {
        const rows = await db
            .select({ report: discomfortReports, date: workoutSessions.date })
            .from(discomfortReports)
            .innerJoin(workoutSessions, eq(discomfortReports.workoutSessionId, workoutSessions.id))
            .orderBy(desc(workoutSessions.date));
        return rows.map(toSavedReport);
    },

    /** Every working set logged in sessions on or after `since` (an ISO timestamp), oldest first, in set order. */
    getSetsSince: async (since: string): Promise<SessionSetEntry[]> => {
        return await db
            .select({
                sessionId: workoutSessions.id,
                date: workoutSessions.date,
                exerciseName: setEntries.exerciseName,
                setOrder: setEntries.setOrder,
                weight: setEntries.weight,
                reps: setEntries.reps,
                holdSeconds: setEntries.holdSeconds,
                setKind: setEntries.setKind,
            })
            .from(setEntries)
            .innerJoin(workoutSessions, eq(setEntries.workoutSessionId, workoutSessions.id))
            .where(and(gte(workoutSessions.date, since), isWorkingSet))
            .orderBy(workoutSessions.date, setEntries.setOrder);
    },

    /** The sessions on or after `since` (an ISO timestamp) with their place in the plan, oldest first. */
    getSessionsSince: async (since: string): Promise<LoggedSession[]> => {
        const rows = await db
            .select({
                date: workoutSessions.date,
                durationMs: workoutSessions.durationMs,
                durationSeconds: workoutSessions.durationSeconds,
                warmupMs: workoutSessions.warmupMs,
                mesocycleId: microcycles.mesocycleId,
                weekOrder: microcycles.order,
                dayIndex: plannedSessions.dayOfWeek,
            })
            .from(workoutSessions)
            // Left joins: a session outside a plan, or whose block was deleted, still counts.
            .leftJoin(plannedSessions, eq(workoutSessions.plannedSessionId, plannedSessions.id))
            .leftJoin(microcycles, eq(plannedSessions.microcycleId, microcycles.id))
            .where(gte(workoutSessions.date, since))
            .orderBy(workoutSessions.date);

        return rows.map(({ date, durationMs, durationSeconds, warmupMs, mesocycleId, weekOrder, dayIndex }) => {
            const ms = durationMs ?? (durationSeconds === null ? null : durationSeconds * 1000);
            return {
                date,
                durationMin: ms === null ? null : ms / 60_000,
                warmupMin: warmupMs === null ? null : warmupMs / 60_000,
                mesocycleId,
                week: weekOrder === null ? null : weekOrder + 1,
                dayIndex,
            };
        });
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
