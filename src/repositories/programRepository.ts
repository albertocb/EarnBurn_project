import { and, asc, between, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { macrocycles, mesocycles, microcycles, plannedExercises, plannedSessions, plannedSetSchemes } from '../db/schema';
import { DEFAULT_TARGET_RIR, PlannedMicrocycleDraft } from '../services/planningService';
import { Focus, Macrocycle, Mesocycle, ProgressionModel, SplitStrategy } from '../store/types';
import { formatPrescription } from '../training/repRanges';

/** Rows per INSERT; keeps every statement far below SQLite's bound-variable limit. */
const INSERT_CHUNK = 100;

function chunked<T>(rows: T[], size = INSERT_CHUNK): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
    return chunks;
}

function asFocus(value: string): Focus {
    if (value === 'HighRep' || value === 'Strength' || value === 'Peaking') return value;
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

/**
 * volume_preset used to set the reps; the focus does now. The column cannot be
 * empty, so it mirrors the focus. Nothing reads it any more.
 */
function volumePresetFor(focus: Focus): string {
    return focus === 'Strength' || focus === 'Peaking' ? 'Strength' : 'Hypertrophy';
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
        volumeRamp: meso.volumeRamp ?? false,
        targetRir: meso.targetRir ?? DEFAULT_TARGET_RIR,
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

export const programRepository = {
    getAllMacrocycles: async (): Promise<Macrocycle[]> => {
        const macros = await db.select().from(macrocycles).orderBy(asc(macrocycles.startDate));
        const mesos = await db.select().from(mesocycles).orderBy(asc(mesocycles.order));

        return macros.map((macro) => ({
            id: macro.id,
            name: macro.name,
            startDate: macro.startDate,
            mesocycles: mesos.filter((meso) => meso.macrocycleId === macro.id).map(mapMesocycle),
        }));
    },

    createMacrocycle: async (macro: Macrocycle) => {
        await db.insert(macrocycles).values({
            id: macro.id,
            name: macro.name,
            startDate: macro.startDate,
            isActive: false,
        });
    },

    /** Cascades to the plan's mesocycles, weeks, sessions and day statuses. */
    deleteMacrocycle: async (id: string) => {
        await db.delete(macrocycles).where(eq(macrocycles.id, id));
    },

    /** Cascades to the block's weeks, sessions and day statuses. */
    deleteMesocycle: async (id: string) => {
        await db.delete(mesocycles).where(eq(mesocycles.id, id));
    },

    /** Writes the mesocycle and its whole plan, or nothing at all. */
    addMesocycle: async (macroId: string, meso: Mesocycle, plan: PlannedMicrocycleDraft[]) => {
        await programRepository.addMesocycles(macroId, [{ meso, plan }]);
    },

    /** Writes blocks that follow one another, in order, each with its plan; all of them or nothing. */
    addMesocycles: async (macroId: string, blocks: { meso: Mesocycle; plan: PlannedMicrocycleDraft[] }[]) => {
        const microRows: (typeof microcycles.$inferInsert)[] = [];
        const sessionRows: (typeof plannedSessions.$inferInsert)[] = [];
        const exerciseRows: (typeof plannedExercises.$inferInsert)[] = [];
        const schemeRows: (typeof plannedSetSchemes.$inferInsert)[] = [];

        for (const { meso, plan } of blocks) {
            for (const micro of plan) {
                const microId = `${meso.id}-week-${micro.order}`;
                microRows.push({ id: microId, mesocycleId: meso.id, order: micro.order, isDeload: micro.isDeload });

                for (const session of micro.sessions) {
                    const sessionId = `${microId}-d${session.dayOfWeek}`;
                    sessionRows.push({
                        id: sessionId,
                        microcycleId: microId,
                        dayOfWeek: session.dayOfWeek,
                        name: session.name,
                        focus: session.focus,
                    });

                    for (const exercise of session.exercises) {
                        const plannedExerciseId = `${sessionId}-e${exercise.order}`;
                        exerciseRows.push({
                            id: plannedExerciseId,
                            sessionId,
                            order: exercise.order,
                            exerciseId: exercise.exerciseId,
                            originalExerciseId: exercise.originalExerciseId,
                            name: exercise.name,
                            targetRpe: exercise.targetRpe,
                            prescription: exercise.prescription,
                        });
                        schemeRows.push({
                            id: `${plannedExerciseId}-scheme`,
                            exerciseId: plannedExerciseId,
                            numSets: exercise.numSets,
                            targetReps: exercise.targetReps,
                        });
                    }
                }
            }
        }

        db.transaction((tx) => {
            // Deleting a block can leave a gap, so count from the highest order in use.
            const last = tx
                .select({ value: sql<number | null>`max(${mesocycles.order})` })
                .from(mesocycles)
                .where(eq(mesocycles.macrocycleId, macroId))
                .get();

            const first = (last?.value ?? -1) + 1;
            blocks.forEach(({ meso }, index) => tx.insert(mesocycles).values({
                id: meso.id,
                macrocycleId: macroId,
                order: first + index,
                name: meso.name,
                focus: meso.focus,
                weeks: meso.weeks,
                progressionModel: meso.progressionModel,
                autoDeload: true,
                volumeRamp: meso.volumeRamp,
                splitStrategy: meso.splitStrategy,
                sessionsPerWeek: meso.sessionsPerWeek,
                volumePreset: volumePresetFor(meso.focus),
                targetRir: meso.targetRir,
                exerciseIds: JSON.stringify(meso.exercises ?? []),
            }).run());

            for (const rows of chunked(microRows)) tx.insert(microcycles).values(rows).run();
            for (const rows of chunked(sessionRows)) tx.insert(plannedSessions).values(rows).run();
            for (const rows of chunked(exerciseRows)) tx.insert(plannedExercises).values(rows).run();
            for (const rows of chunked(schemeRows)) tx.insert(plannedSetSchemes).values(rows).run();
        });
    },

    getMicrocyclePlan: async (mesoId: string, weekOrder: number): Promise<WeekPlan | null> => {
        const micro = await db.select().from(microcycles)
            .where(and(eq(microcycles.mesocycleId, mesoId), eq(microcycles.order, weekOrder)))
            .get();

        if (!micro) return null;

        const sessions = await db.select().from(plannedSessions)
            .where(eq(plannedSessions.microcycleId, micro.id))
            .orderBy(asc(plannedSessions.dayOfWeek));

        const exerciseRows = sessions.length === 0 ? [] : await db
            .select({ exercise: plannedExercises, scheme: plannedSetSchemes })
            .from(plannedExercises)
            .leftJoin(plannedSetSchemes, eq(plannedSetSchemes.exerciseId, plannedExercises.id))
            .where(inArray(plannedExercises.sessionId, sessions.map((session) => session.id)))
            .orderBy(asc(plannedExercises.order));

        const exercisesBySession = new Map<string, WeekPlanExercise[]>();
        for (const { exercise, scheme } of exerciseRows) {
            const list = exercisesBySession.get(exercise.sessionId) ?? [];
            // One scheme per exercise today; ignore extras rather than list the lift twice.
            if (list.some((item) => item.plannedExerciseId === exercise.id)) continue;
            list.push({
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
            exercisesBySession.set(exercise.sessionId, list);
        }

        return {
            microcycleId: micro.id,
            order: micro.order,
            isDeload: Boolean(micro.isDeload),
            sessions: sessions.map((session) => ({
                id: session.id,
                dayId: `day-${session.dayOfWeek + 1}`,
                dayOfWeek: session.dayOfWeek,
                name: session.name,
                focus: session.focus ?? 'Training',
                exercises: exercisesBySession.get(session.id) ?? [],
            })),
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

    /**
     * Gives one exercise slot (a day and a position in it) a new rep range in
     * weeks `fromWeek` to `toWeek` (0-based, inclusive; no `toWeek` means to the
     * end of the block), with each week's prescription and target RPE rebuilt
     * from its own sets and RIR. All of it is saved, or none. Returns how many
     * weeks changed.
     */
    setRepRange: async (change: {
        mesocycleId: string;
        dayOfWeek: number;
        order: number;
        fromWeek: number;
        toWeek?: number;
        targetReps: string;
        /** The RIR to aim at in a week, already adjusted for the new range. */
        rirForWeek: (weekOrder: number, isDeload: boolean) => number;
    }): Promise<number> => {
        const weekFilter = change.toWeek === undefined
            ? gte(microcycles.order, change.fromWeek)
            : between(microcycles.order, change.fromWeek, change.toWeek);

        const rows = await db
            .select({
                plannedExerciseId: plannedExercises.id,
                schemeId: plannedSetSchemes.id,
                numSets: plannedSetSchemes.numSets,
                weekOrder: microcycles.order,
                isDeload: microcycles.isDeload,
            })
            .from(plannedExercises)
            .innerJoin(plannedSessions, eq(plannedExercises.sessionId, plannedSessions.id))
            .innerJoin(microcycles, eq(plannedSessions.microcycleId, microcycles.id))
            .innerJoin(plannedSetSchemes, eq(plannedSetSchemes.exerciseId, plannedExercises.id))
            .where(and(
                eq(microcycles.mesocycleId, change.mesocycleId),
                weekFilter,
                eq(plannedSessions.dayOfWeek, change.dayOfWeek),
                eq(plannedExercises.order, change.order)
            ));

        db.transaction((tx) => {
            for (const row of rows) {
                const rir = change.rirForWeek(row.weekOrder, Boolean(row.isDeload));
                tx.update(plannedSetSchemes)
                    .set({ targetReps: change.targetReps })
                    .where(eq(plannedSetSchemes.id, row.schemeId))
                    .run();
                tx.update(plannedExercises)
                    .set({
                        prescription: formatPrescription(row.numSets, change.targetReps, rir),
                        targetRpe: 10 - rir,
                    })
                    .where(eq(plannedExercises.id, row.plannedExerciseId))
                    .run();
            }
        });
        return rows.length;
    },
};
