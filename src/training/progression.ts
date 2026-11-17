import { ProgressionModel } from '../store/types';
import { PerformedSet } from './lastPerformance';
import { parseRepRange } from './rest';

/**
 * One line of coaching for an exercise, from what was lifted last time.
 * Returns null when there is nothing to compare against.
 */
export function getProgressionHint(
    model: ProgressionModel,
    targetReps: string,
    previous: PerformedSet[],
    isDeload = false
): string | null {
    if (previous.length === 0) return null;
    if (isDeload) return 'Deload: go lighter than last time and stay well short of failure.';

    const range = parseRepRange(targetReps);
    if (!range) return 'Match or beat last session.';

    if (model === 'Double Progression') {
        return previous.every((set) => set.reps >= range.max)
            ? `Every set reached ${range.max} reps last time: add weight today.`
            : `Keep last session's weight and add reps until every set reaches ${range.max}.`;
    }

    if (model === 'Linear') {
        return previous.every((set) => set.reps >= range.min)
            ? 'Add a small jump in weight over last session.'
            : `Repeat last session's weight and get at least ${range.min} reps on every set.`;
    }

    return 'Match last session and stop each set at the target RIR.';
}
