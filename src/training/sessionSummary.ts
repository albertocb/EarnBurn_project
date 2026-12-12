/** Why an exercise of the day was not done. */
export const SKIP_REASONS = ['time', 'equipment', 'unwell', 'other'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export function isSkipReason(value: unknown): value is SkipReason {
    return typeof value === 'string' && (SKIP_REASONS as readonly string[]).includes(value);
}

export interface SummaryExercise {
    key: string;
    /** The planned slot; an exercise swapped mid-set shares it with the one it replaced. */
    plannedExerciseId?: string;
    skipReason?: SkipReason;
}

export interface SessionSummary {
    /** Planned exercises of the day. */
    totalExercises: number;
    /** Those with at least one logged set. */
    completedExercises: number;
    /** Those marked as not done, whether or not some sets were logged first. */
    skippedExercises: number;
    /** Keys of the exercises with nothing logged and no reason given. */
    untouchedKeys: string[];
    /** Every exercise was either done or marked as not done. */
    isCompleted: boolean;
}

/**
 * Sums up a session by planned exercise. An exercise swapped after some of its
 * sets were done shows up twice in the session but is one exercise of the day.
 */
export function summarizeSession(exercises: SummaryExercise[], loggedKeys: ReadonlySet<string>): SessionSummary {
    const slots = new Map<string, SummaryExercise[]>();
    for (const exercise of exercises) {
        const slot = exercise.plannedExerciseId ?? exercise.key;
        slots.set(slot, [...(slots.get(slot) ?? []), exercise]);
    }

    let completedExercises = 0;
    let skippedExercises = 0;
    const untouchedKeys: string[] = [];

    for (const entries of slots.values()) {
        const logged = entries.some((entry) => loggedKeys.has(entry.key));
        const skipped = entries.some((entry) => entry.skipReason !== undefined);
        if (logged) completedExercises += 1;
        if (skipped) skippedExercises += 1;
        if (!logged && !skipped) {
            untouchedKeys.push(...entries.map((entry) => entry.key));
        }
    }

    return {
        totalExercises: slots.size,
        completedExercises,
        skippedExercises,
        untouchedKeys,
        isCompleted: untouchedKeys.length === 0,
    };
}
