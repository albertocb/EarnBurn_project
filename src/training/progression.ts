import { ProgressionModel } from '../store/types';
import type { LoadKind } from './bodyweight';
import { PerformedSet } from './lastPerformance';
import { parseRepRange } from './rest';

/**
 * One line of coaching for an exercise, from what was lifted last time.
 * Returns null when there is nothing to compare against. Bodyweight exercises
 * progress by reps alone, and on an assisted machine getting stronger means
 * taking assistance off, so their advice says that instead of "add weight".
 */
export function getProgressionHint(
    model: ProgressionModel,
    targetReps: string,
    previous: PerformedSet[],
    isDeload = false,
    load: LoadKind = 'weight'
): string | null {
    if (previous.length === 0) return null;
    if (isDeload) {
        if (load === 'bodyweight') return 'Deload: do fewer reps than last time and stay well short of failure.';
        if (load === 'assisted') return 'Deload: use more assistance than last time and stay well short of failure.';
        return 'Deload: go lighter than last time and stay well short of failure.';
    }

    const range = parseRepRange(targetReps);
    if (!range) return 'Match or beat last session.';

    if (model === 'Double Progression') {
        const topped = previous.every((set) => set.reps >= range.max);
        if (load === 'bodyweight') {
            return topped
                ? `Every set reached ${range.max} reps last time: keep adding reps.`
                : `Add reps until every set reaches ${range.max}.`;
        }
        if (load === 'assisted') {
            return topped
                ? `Every set reached ${range.max} reps last time: take a little assistance off today.`
                : `Keep last session's assistance and add reps until every set reaches ${range.max}.`;
        }
        return topped
            ? `Every set reached ${range.max} reps last time: add weight today.`
            : `Keep last session's weight and add reps until every set reaches ${range.max}.`;
    }

    if (model === 'Linear') {
        const reached = previous.every((set) => set.reps >= range.min);
        if (load === 'bodyweight') {
            return reached ? 'Add a rep per set over last session.' : `Get at least ${range.min} reps on every set.`;
        }
        if (load === 'assisted') {
            return reached
                ? 'Use a little less assistance than last session.'
                : `Repeat last session's assistance and get at least ${range.min} reps on every set.`;
        }
        return reached
            ? 'Add a small jump in weight over last session.'
            : `Repeat last session's weight and get at least ${range.min} reps on every set.`;
    }

    return 'Match last session and stop each set at the target RIR.';
}
