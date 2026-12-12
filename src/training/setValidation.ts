import { AnalyticsService } from '../services/analyticsService';
import { parseRepRange } from './rest';

/**
 * The most a set can hold before it is a typo rather than a lift. The deadlift
 * record is about 500 kg and a loaded leg press nears 1000; 300 reps already
 * covers someone doing 150 push-ups in a row.
 */
export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS = 300;
/** Ten minutes. */
export const MAX_HOLD_SECONDS = 600;

/**
 * Whether a set can be logged as done. Weight may be zero (bodyweight work),
 * but a set needs at least one whole rep: an empty row ticked by accident
 * would otherwise count as training and mark its exercise as completed.
 */
export function isValidLoggedSet(weight: number, reps: number): boolean {
    return Number.isFinite(weight) && weight >= 0 && weight <= MAX_WEIGHT_KG
        && Number.isInteger(reps) && reps >= 1 && reps <= MAX_REPS;
}

/** Whether the seconds of a hold can be logged: at least one, at most ten minutes. */
export function isValidHoldSeconds(seconds: number): boolean {
    return Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_HOLD_SECONDS;
}

/**
 * Past these a set is asked about, not refused: they catch a digit too many
 * (150 for 15 is ten times as much) and stay quiet when strength really goes
 * up, which is a few percent a session. Design choices.
 */
export const UNLIKELY_WEIGHT_RATIO = 1.5;
export const UNLIKELY_REPS_RATIO = 2;
export const UNLIKELY_RECORD_RATIO = 1.25;

export type UnlikelySet =
    /** Much heavier than any set of the exercise today or last session. */
    | { kind: 'weight'; weightKg: number; referenceKg: number }
    /** More than twice the planned top of the range, or the most reps done in a set. */
    | { kind: 'reps'; reps: number; referenceReps: number }
    /** An estimated 1RM well past the best ever logged. */
    | { kind: 'record'; estimateKg: number; bestKg: number };

export interface UnlikelyContext {
    /** The sets of this exercise done earlier today and last session. */
    earlier: { weightKg: number; reps: number }[];
    /** The planned range, such as "8-12". */
    targetReps: string;
    /** The best estimated 1RM ever logged; only for exercises loaded with weight. */
    bestEstimateKg?: number;
    /** A hold counts contractions in its reps, so they are not compared. */
    isHold?: boolean;
}

/**
 * Why a set looks like a typo, measured against the person's own numbers, or
 * null when it does not. Without earlier sets or a record there is nothing to
 * compare against, and only the hard limits apply.
 */
export function findUnlikelySet(set: { weightKg: number; reps: number }, context: UnlikelyContext): UnlikelySet | null {
    const heaviest = Math.max(0, ...context.earlier.map((earlier) => earlier.weightKg));
    if (heaviest > 0 && set.weightKg > heaviest * UNLIKELY_WEIGHT_RATIO) {
        return { kind: 'weight', weightKg: set.weightKg, referenceKg: heaviest };
    }
    if (context.isHold) return null;

    const most = Math.max(parseRepRange(context.targetReps)?.max ?? 0, ...context.earlier.map((earlier) => earlier.reps));
    if (most > 0 && set.reps > most * UNLIKELY_REPS_RATIO) {
        return { kind: 'reps', reps: set.reps, referenceReps: most };
    }

    const best = context.bestEstimateKg ?? 0;
    const estimate = AnalyticsService.calculate1RM(set.weightKg, set.reps);
    if (best > 0 && estimate > best * UNLIKELY_RECORD_RATIO) {
        return { kind: 'record', estimateKg: estimate, bestKg: best };
    }
    return null;
}
