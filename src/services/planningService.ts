import { Mesocycle, SplitStrategy } from '../store/types';

export const DELOAD_EXTRA_WEEKS = 1;

export interface ExerciseRef {
    id: string;
    name: string;
    description: string;
    group: string;
    pattern: string;
}

export interface SplitDay {
    dayIndex: number;
    name: string;
    bodyParts: string;
    focus: string;
}

export interface SplitTemplate {
    id: string;
    name: string;
    daysPerWeek: number;
    days: SplitDay[];
}

export interface VolumeScheme {
    numSets: number;
    targetReps: string;
    rir: number;
    targetRpe?: number;
    prescription: string;
}

export interface PlannedExerciseDraft {
    order: number;
    exerciseId: string;
    originalExerciseId: string;
    name: string;
    description: string;
    targetRpe?: number;
    numSets: number;
    targetReps: string;
    prescription: string;
}

export interface PlannedSessionDraft {
    dayOfWeek: number;
    name: string;
    focus: string;
    exercises: PlannedExerciseDraft[];
}

export interface PlannedMicrocycleDraft {
    order: number;
    isDeload: boolean;
    sessions: PlannedSessionDraft[];
}

export const DEFAULT_SPLIT: SplitTemplate = {
    id: 'ppl_6',
    name: 'Push Pull Legs (6 Day)',
    daysPerWeek: 6,
    days: [
        { dayIndex: 0, name: 'Push A', bodyParts: 'Chest, Shoulders, Triceps', focus: 'Push' },
        { dayIndex: 1, name: 'Pull A', bodyParts: 'Back, Biceps, Rear Delt', focus: 'Pull' },
        { dayIndex: 2, name: 'Legs A', bodyParts: 'Quads, Hamstrings, Calves', focus: 'Legs' },
        { dayIndex: 3, name: 'Push B', bodyParts: 'Chest, Shoulders, Triceps', focus: 'Push' },
        { dayIndex: 4, name: 'Pull B', bodyParts: 'Back, Biceps, Rear Delt', focus: 'Pull' },
        { dayIndex: 5, name: 'Legs B', bodyParts: 'Quads, Hamstrings, Calves', focus: 'Legs' },
    ]
};

export function getCalendarWeekCount(workWeeks: number): number {
    return workWeeks + DELOAD_EXTRA_WEEKS;
}

export function isDeloadWeekIndex(workWeeks: number, weekIndex: number): boolean {
    return weekIndex === workWeeks;
}

function normalizeSplit(strategy: string): SplitStrategy {
    if (strategy === 'Upper/Lower') return 'Upper/Lower';
    if (strategy === 'PPL' || strategy === 'Push/Pull/Legs') return 'PPL';
    return 'Full Body';
}

export function getSplitTemplate(meso: Pick<Mesocycle, 'splitStrategy' | 'sessionsPerWeek'>): SplitTemplate {
    const n = Math.max(3, Math.min(7, meso.sessionsPerWeek || 5));
    const strategy = normalizeSplit(meso.splitStrategy);

    if (strategy === 'PPL') {
        const cycle = [
            { name: 'Push', bodyParts: 'Chest, Shoulders, Triceps', focus: 'Push' },
            { name: 'Pull', bodyParts: 'Back, Biceps, Rear Delt', focus: 'Pull' },
            { name: 'Legs', bodyParts: 'Quads, Hamstrings, Calves', focus: 'Legs' },
        ];
        return {
            id: 'ppl',
            name: 'Push Pull Legs',
            daysPerWeek: n,
            days: Array.from({ length: n }, (_, i) => ({
                dayIndex: i,
                name: `${cycle[i % 3].name} ${i < 3 ? 'A' : 'B'}`,
                bodyParts: cycle[i % 3].bodyParts,
                focus: cycle[i % 3].focus,
            })),
        };
    }

    if (strategy === 'Upper/Lower') {
        const cycle = [
            { name: 'Upper', bodyParts: 'Chest, Back, Shoulders, Arms', focus: 'Upper' },
            { name: 'Lower', bodyParts: 'Quads, Hamstrings, Glutes, Calves', focus: 'Lower' },
        ];
        return {
            id: 'ul',
            name: 'Upper / Lower',
            daysPerWeek: n,
            days: Array.from({ length: n }, (_, i) => ({
                dayIndex: i,
                name: `${cycle[i % 2].name} ${i < 2 ? 'A' : 'B'}`,
                bodyParts: cycle[i % 2].bodyParts,
                focus: cycle[i % 2].focus,
            })),
        };
    }

    return {
        id: 'fb',
        name: 'Full Body',
        daysPerWeek: n,
        days: Array.from({ length: n }, (_, i) => ({
            dayIndex: i,
            name: `Day ${i + 1}`,
            bodyParts: 'Full Body',
            focus: 'Full Body',
        })),
    };
}

export function buildVolumeScheme(
    meso: Pick<Mesocycle, 'volumePreset' | 'sessionsPerWeek'>,
    isDeload: boolean
): VolumeScheme {
    const weeklySets = meso.volumePreset === 'Strength' ? 6 : 12;
    const sessions = Math.max(1, meso.sessionsPerWeek || 5);
    let numSets = Math.max(isDeload ? 1 : 2, Math.round(weeklySets / sessions));
    const targetReps = meso.volumePreset === 'Strength' ? '4-6' : '8-12';
    let rir = meso.volumePreset === 'Hypertrophy' ? 2 : 3;
    let targetRpe: number | undefined = meso.volumePreset === 'Strength' ? 8 : 7;

    if (isDeload) {
        const deloaded = PlanningService.applyDeloadToScheme({ numSets, targetRpe });
        numSets = deloaded.numSets;
        targetRpe = deloaded.targetRpe;
        rir = 3;
    }

    return {
        numSets,
        targetReps,
        rir,
        targetRpe,
        prescription: `${numSets} sets • ${targetReps} reps @ ${rir} RIR`,
    };
}

function pickRotated(
    pool: ExerciseRef[],
    predicate: (exercise: ExerciseRef) => boolean,
    dayIndex: number,
    used: Set<string>
): ExerciseRef | undefined {
    const unused = pool.filter((exercise) => predicate(exercise) && !used.has(exercise.id));
    const matches = unused.length > 0 ? unused : pool.filter(predicate);
    if (matches.length === 0) return undefined;
    return matches[dayIndex % matches.length];
}

function findAlternatives(pool: ExerciseRef[], primary: ExerciseRef, limit = 2): ExerciseRef[] {
    return pool
        .filter((exercise) =>
            exercise.id !== primary.id
            && exercise.pattern === primary.pattern
            && (exercise.group === primary.group || primary.group === 'Full Body')
        )
        .slice(0, limit);
}

function slotPredicate(focus: string, slotIndex: number, dayIndex: number) {
    if (focus === 'Push') {
        if (slotIndex < 2) return (e: ExerciseRef) => e.pattern === 'Push' && e.group === 'Upper';
        return (e: ExerciseRef) => e.pattern === 'Isolation' && e.group === 'Upper';
    }
    if (focus === 'Pull') {
        if (slotIndex < 2) return (e: ExerciseRef) => e.pattern === 'Pull' && e.group === 'Upper';
        return (e: ExerciseRef) => e.pattern === 'Isolation' || e.group === 'Core';
    }
    if (focus === 'Legs' || focus === 'Lower') {
        if (slotIndex === 0) return (e: ExerciseRef) => e.pattern === 'Squat' && e.group === 'Lower';
        if (slotIndex === 1) return (e: ExerciseRef) => e.pattern === 'Hinge' && e.group === 'Lower';
        return (e: ExerciseRef) => (e.pattern === 'Isolation' && e.group === 'Lower') || e.pattern === 'Lunge';
    }
    if (focus === 'Upper') {
        if (slotIndex === 0) return (e: ExerciseRef) => e.pattern === 'Push' && e.group === 'Upper';
        if (slotIndex === 1) return (e: ExerciseRef) => e.pattern === 'Pull' && e.group === 'Upper';
        return (e: ExerciseRef) => e.pattern === 'Isolation' && e.group === 'Upper';
    }

    if (slotIndex === 0) {
        const pattern = dayIndex % 2 === 0 ? 'Squat' : 'Hinge';
        return (e: ExerciseRef) => e.pattern === pattern && e.group === 'Lower';
    }
    if (slotIndex === 1) return (e: ExerciseRef) => e.pattern === 'Push' && e.group === 'Upper';
    if (slotIndex === 2) return (e: ExerciseRef) => e.pattern === 'Pull' && e.group === 'Upper';
    return (e: ExerciseRef) => e.pattern === 'Isolation' || e.group === 'Core';
}

function slotCount(focus: string): number {
    return focus === 'Full Body' ? 4 : 3;
}

function buildSessionExercises(
    day: SplitDay,
    catalog: ExerciseRef[],
    selectedIds: string[] | undefined,
    scheme: VolumeScheme
): PlannedExerciseDraft[] {
    const selectedPool = selectedIds && selectedIds.length > 0
        ? catalog.filter((exercise) => selectedIds.includes(exercise.id))
        : catalog;
    const used = new Set<string>();
    const exercises: PlannedExerciseDraft[] = [];
    const count = slotCount(day.focus);

    for (let slotIndex = 0; slotIndex < count; slotIndex++) {
        const predicate = slotPredicate(day.focus, slotIndex, day.dayIndex);
        const picked = pickRotated(selectedPool, predicate, day.dayIndex + slotIndex, used)
            ?? pickRotated(catalog, predicate, day.dayIndex + slotIndex, used);
        if (!picked) continue;
        used.add(picked.id);

        const accessory = slotIndex === count - 1;
        const numSets = accessory ? Math.max(scheme.numSets, 1) : scheme.numSets;
        const targetReps = accessory ? '10-15' : scheme.targetReps;
        const prescription = accessory
            ? `${numSets} sets • ${targetReps} reps @ ${scheme.rir} RIR`
            : scheme.prescription;

        exercises.push({
            order: exercises.length,
            exerciseId: picked.id,
            originalExerciseId: picked.id,
            name: picked.name,
            description: picked.description,
            targetRpe: scheme.targetRpe,
            numSets,
            targetReps,
            prescription,
        });
    }

    return exercises;
}

export const PlanningService = {
    getCalendarWeekCount,
    isDeloadWeekIndex,
    getSplitTemplate,
    buildVolumeScheme,
    findAlternatives,

    generateMicrocycles: (meso: Mesocycle) => {
        const totalWeeks = getCalendarWeekCount(meso.weeks);
        const micros: { order: number; isDeload: boolean }[] = [];

        for (let i = 0; i < totalWeeks; i++) {
            micros.push({
                order: i,
                isDeload: isDeloadWeekIndex(meso.weeks, i),
            });
        }
        return micros;
    },

    generateSessionsForMicrocycle: (microId: string, isDeload: boolean, split: SplitTemplate) => {
        return split.days.map((day) => ({
            microcycleId: microId,
            dayOfWeek: day.dayIndex,
            name: day.name + (isDeload ? ' (Deload)' : ''),
            focus: day.focus,
        }));
    },

    applyDeloadToScheme: (scheme: { numSets: number, targetRpe?: number }) => {
        return {
            ...scheme,
            numSets: Math.max(1, Math.floor(scheme.numSets * 0.5)),
            targetRpe: scheme.targetRpe ? Math.max(5, scheme.targetRpe - 2) : undefined,
        };
    },

    buildPersistedPlan: (meso: Mesocycle, catalog: ExerciseRef[]): PlannedMicrocycleDraft[] => {
        const split = getSplitTemplate(meso);
        const micros = PlanningService.generateMicrocycles(meso);

        return micros.map((micro) => {
            const scheme = buildVolumeScheme(meso, micro.isDeload);
            const sessions = split.days.map((day) => ({
                dayOfWeek: day.dayIndex,
                name: day.name + (micro.isDeload ? ' (Deload)' : ''),
                focus: day.focus,
                exercises: buildSessionExercises(day, catalog, meso.exercises, scheme),
            }));

            return {
                order: micro.order,
                isDeload: micro.isDeload,
                sessions,
            };
        });
    },
};
