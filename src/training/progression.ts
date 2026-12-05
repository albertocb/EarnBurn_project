import { ProgressionModel } from '../store/types';
import { PerformedSet } from './lastPerformance';
import { parseRepRange } from './rest';

/**
 * One line of coaching for an exercise, from what was lifted last time.
 * Returns null when there is nothing to compare against. For bodyweight
 * exercises the load can only go up with extra weight, so the advice says so.
 */
export function getProgressionHint(
    model: ProgressionModel,
    targetReps: string,
    previous: PerformedSet[],
    isDeload = false,
    bodyweight = false
): string | null {
    if (previous.length === 0) return null;
    if (isDeload) {
        return bodyweight
            ? 'Deload: do fewer reps than last time and stay well short of failure.'
            : 'Deload: go lighter than last time and stay well short of failure.';
    }

    const range = parseRepRange(targetReps);
    if (!range) return 'Match or beat last session.';

    if (model === 'Double Progression') {
        if (bodyweight) {
            return previous.every((set) => set.reps >= range.max)
                ? `Every set reached ${range.max} reps last time: add a little extra weight today.`
                : `Add reps until every set reaches ${range.max}.`;
        }
        return previous.every((set) => set.reps >= range.max)
            ? `Every set reached ${range.max} reps last time: add weight today.`
            : `Keep last session's weight and add reps until every set reaches ${range.max}.`;
    }

    if (model === 'Linear') {
        if (bodyweight) {
            return previous.every((set) => set.reps >= range.min)
                ? 'Add a rep per set, or a little extra weight, over last session.'
                : `Get at least ${range.min} reps on every set.`;
        }
        return previous.every((set) => set.reps >= range.min)
            ? 'Add a small jump in weight over last session.'
            : `Repeat last session's weight and get at least ${range.min} reps on every set.`;
    }

    return 'Match last session and stop each set at the target RIR.';
}
