import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { macrocycles, mesocycles, microcycles, plannedExercises, plannedSessions, plannedSetSchemes } from '../db/schema';
import { PlannedMicrocycleDraft } from '../services/planningService';
import { Focus, Macrocycle, Mesocycle, ProgressionModel, SplitStrategy, VolumePreset } from '../store/types';

function asFocus(value: string): Focus {
    if (value === 'Strength' || value === 'Peaking') return value;
    return 'Hypertrophy';
}

function asProgression(value: string): ProgressionModel {
    if (value === 'Double Progression' || value === 'RPE Stop') return value;
    return 'Linear';
}

function asSplit(value: string): SplitStrategy {
    if (value === 'Upper/Lower' || value === 'PPL') return value;
    return 'Full Body';
}

function asVolume(value: string): VolumePreset {
    return value === 'Strength' ? 'Strength' : 'Hypertrophy';
}

function parseExerciseIds(raw: string | null): string[] {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
        return [];
    }
}

function mapMesocycle(meso: typeof mesocycles.$inferSelect): Mesocycle {
    return {
        id: meso.id,
        name: meso.name,
        weeks: meso.weeks,
        focus: asFocus(meso.focus),
        progressionModel: asProgression(meso.progressionModel),
        splitId: meso.splitId ?? undefined,
        splitStrategy: asSplit(meso.splitStrategy ?? 'Full Body'),
        sessionsPerWeek: meso.sessionsPerWeek ?? 4,
        volumePreset: asVolume(meso.volumePreset ?? 'Hypertrophy'),
        volumeRamp: meso.volumeRamp ?? false,
        exercises: parseExerciseIds(meso.exerciseIds),
    };
}

export interface WeekPlanExercise {
    plannedExerciseId: string;
    order: number;
    exerciseId: string;
    originalExerciseId: string;
    name: string;
    prescription: string;
    numSets: number;
    targetReps: string;
    targetRpe: number | null;
}

export interface WeekPlanSession {
    id: string;
    dayId: string;
    dayOfWeek: number;
    name: string;
    focus: string;
    exercises: WeekPlanExercise[];
}

export interface WeekPlan {
    microcycleId: string;
    order: number;
    isDeload: boolean;
    sessions: WeekPlanSession[];
}

async function insertPlan(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    meso: Mesocycle,
    plan: PlannedMicrocycleDraft[]
) {
    for (const micro of plan) {
        const microId = `${meso.id}-week-${micro.order}`;
        await tx.insert(microcycles).values({
            id: microId,
            mesocycleId: meso.id,
            order: micro.order,
            isDeload: micro.isDeload,
        });

        for (const session of micro.sessions) {
            const sessionId = `${microId}-d${session.dayOfWeek}`;
            await tx.insert(plannedSessions).values({
                id: sessionId,
                microcycleId: microId,
                dayOfWeek: session.dayOfWeek,
                name: session.name,
                focus: session.focus,
            });

            for (const exercise of session.exercises) {
                const plannedExerciseId = `${sessionId}-e${exercise.order}`;
                await tx.insert(plannedExercises).values({
                    id: plannedExerciseId,
                    sessionId,
                    order: exercise.order,
                    exerciseId: exercise.exerciseId,
                    originalExerciseId: exercise.originalExerciseId,
                    name: exercise.name,
                    targetRpe: exercise.targetRpe,
                    prescription: exercise.prescription,
                });

                await tx.insert(plannedSetSchemes).values({
                    id: `${plannedExerciseId}-scheme`,
                    exerciseId: plannedExerciseId,
                    numSets: exercise.numSets,
                    targetReps: exercise.targetReps,
                });
            }
        }
    }
}

export const programRepository = {
    getAllMacrocycles: async (): Promise<Macrocycle[]> => {
        const macros = await db.select().from(macrocycles);
        const result: Macrocycle[] = [];

        for (const m of macros) {
            const mesos = await db.select().from(mesocycles).where(eq(mesocycles.macrocycleId, m.id));
            result.push({
                id: m.id,
                name: m.name,
                startDate: m.startDate,
                mesocycles: mesos.map(mapMesocycle),
            });
        }
        return result;
    },

    createMacrocycle: async (macro: Macrocycle) => {
        await db.insert(macrocycles).values({
            id: macro.id,
            name: macro.name,
            startDate: macro.startDate,
            isActive: false,
        });
    },

    deleteMacrocycle: async (id: string) => {
        await db.delete(macrocycles).where(eq(macrocycles.id, id));
    },

    addMesocycle: async (macroId: string, meso: Mesocycle, order: number, plan: PlannedMicrocycleDraft[]) => {
        await db.transaction(async (tx) => {
            await tx.insert(mesocycles).values({
                id: meso.id,
                macrocycleId: macroId,
                order,
                name: meso.name,
                focus: meso.focus,
                weeks: meso.weeks,
                progressionModel: meso.progressionModel,
                autoDeload: true,
                volumeRamp: meso.volumeRamp,
                splitStrategy: meso.splitStrategy,
                sessionsPerWeek: meso.sessionsPerWeek,
                volumePreset: meso.volumePreset,
                exerciseIds: JSON.stringify(meso.exercises ?? []),
            });

            await insertPlan(tx, meso, plan);
        });
    },

    getMicrocyclePlan: async (mesoId: string, weekOrder: number): Promise<WeekPlan | null> => {
        const micro = await db.select().from(microcycles)
            .where(and(eq(microcycles.mesocycleId, mesoId), eq(microcycles.order, weekOrder)))
            .get();

        if (!micro) return null;

        const sessions = await db.select().from(plannedSessions)
            .where(eq(plannedSessions.microcycleId, micro.id))
            .orderBy(plannedSessions.dayOfWeek);

        const resultSessions: WeekPlanSession[] = [];

        for (const session of sessions) {
            const exercises = await db.select().from(plannedExercises)
                .where(eq(plannedExercises.sessionId, session.id))
                .orderBy(plannedExercises.order);

            const mapped: WeekPlanExercise[] = [];
            for (const exercise of exercises) {
                const schemes = await db.select().from(plannedSetSchemes)
                    .where(eq(plannedSetSchemes.exerciseId, exercise.id));
                const scheme = schemes[0];
                mapped.push({
                    plannedExerciseId: exercise.id,
                    order: exercise.order,
                    exerciseId: exercise.exerciseId,
                    originalExerciseId: exercise.originalExerciseId ?? exercise.exerciseId,
                    name: exercise.name,
                    prescription: exercise.prescription ?? (scheme ? `${scheme.numSets} sets • ${scheme.targetReps} reps` : ''),
                    numSets: scheme?.numSets ?? 3,
                    targetReps: scheme?.targetReps ?? '8-12',
                    targetRpe: exercise.targetRpe ?? null,
                });
            }

            resultSessions.push({
                id: session.id,
                dayId: `day-${session.dayOfWeek + 1}`,
                dayOfWeek: session.dayOfWeek,
                name: session.name,
                focus: session.focus ?? 'Training',
                exercises: mapped,
            });
        }

        return {
            microcycleId: micro.id,
            order: micro.order,
            isDeload: Boolean(micro.isDeload),
            sessions: resultSessions,
        };
    },

    swapPlannedExercise: async (plannedExerciseId: string, next: { exerciseId: string; name: string }) => {
        await db.update(plannedExercises)
            .set({
                exerciseId: next.exerciseId,
                name: next.name,
            })
            .where(eq(plannedExercises.id, plannedExerciseId));
    },

    getSessionsForMicrocycle: async (microcycleId: string) => {
        return await db.select().from(plannedSessions)
            .where(eq(plannedSessions.microcycleId, microcycleId))
            .orderBy(plannedSessions.dayOfWeek);
    },

    getSessionDetails: async (sessionId: string) => {
        const session = await db.select().from(plannedSessions).where(eq(plannedSessions.id, sessionId)).get();
        if (!session) throw new Error('Session not found');

        const exercises = await db.select().from(plannedExercises)
            .where(eq(plannedExercises.sessionId, sessionId))
            .orderBy(plannedExercises.order);

        const resultExercises = [];
        for (const ex of exercises) {
            const sets = await db.select().from(plannedSetSchemes)
                .where(eq(plannedSetSchemes.exerciseId, ex.id));
            resultExercises.push({ ...ex, sets });
        }

        return { session, exercises: resultExercises };
    },
};
