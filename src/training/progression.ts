import { ProgressionModel } from '../store/types';
import { Language, MessageKey, Params, translate } from '../i18n';
import type { LoadKind } from './bodyweight';
import { PerformedSet } from './lastPerformance';
import { parseRepRange } from './rest';

/**
 * How far last session's best set may sit below the range's minimum, or above
 * its maximum, before the load itself has to change: 10 reps against 15-20.
 */
const FAR_BELOW = 0.75;
const FAR_ABOVE = 1.25;
/** Reps taken off a bodyweight set on a deload, to stay further from failure (a design choice). */
export const DELOAD_FEWER_REPS = 2;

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
    load: LoadKind = 'weight',
    language: Language = 'en'
): string | null {
    if (previous.length === 0) return null;
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);
    if (isDeload) return t(`hint.deload.${load}`);

    const range = parseRepRange(targetReps);
    if (!range) return t('hint.noRange');

    // Far from the range, as after changing it, last session's load does not carry over.
    const best = Math.max(...previous.map((set) => set.reps));
    const params = { reps: best, range: targetReps };
    if (best < range.min * FAR_BELOW) return t(`hint.range.lower.${load}`, params);
    if (best > range.max * FAR_ABOVE && load !== 'bodyweight') return t(`hint.range.raise.${load}`, params);

    if (model === 'Double Progression') {
        const topped = previous.every((set) => set.reps >= range.max);
        return t(`hint.double.${load}.${topped ? 'topped' : 'short'}`, { max: range.max });
    }

    if (model === 'Linear') {
        const reached = previous.every((set) => set.reps >= range.min);
        return t(`hint.linear.${load}.${reached ? 'reached' : 'missed'}`, { min: range.min });
    }

    return t('hint.rpe');
}

/**
 * The reps to offer for one set, from the same rule as the hint, so ticking a
 * blank set logs what the plan asked for. The rule only sets a number where it
 * keeps the load and asks for more reps. Where it changes the load (more
 * weight, less assistance, a lighter deload) last session's reps stand: how
 * many come out after a load change cannot be known. Null when that set has
 * nothing to go on.
 */
export function getTargetReps(
    model: ProgressionModel,
    targetReps: string,
    previous: PerformedSet[],
    setIndex: number,
    isDeload = false,
    load: LoadKind = 'weight'
): number | null {
    const last = previous[setIndex];
    if (!last) return null;
    const more = last.reps + 1;
    if (isDeload) return load === 'bodyweight' ? Math.max(1, last.reps - DELOAD_FEWER_REPS) : last.reps;

    const range = parseRepRange(targetReps);
    if (!range) return last.reps;

    const best = Math.max(...previous.map((set) => set.reps));
    if (best < range.min * FAR_BELOW) return load === 'bodyweight' ? more : last.reps;
    if (best > range.max * FAR_ABOVE && load !== 'bodyweight') return last.reps;

    if (model === 'Double Progression') {
        const topped = previous.every((set) => set.reps >= range.max);
        if (topped) return load === 'bodyweight' ? more : last.reps;
        // Same load, one more rep, up to the top of the range.
        return last.reps >= range.max ? last.reps : more;
    }

    if (model === 'Linear') {
        const reached = previous.every((set) => set.reps >= range.min);
        if (reached) return load === 'bodyweight' ? more : last.reps;
        return Math.max(last.reps, range.min);
    }

    // RPE stop: match last session.
    return last.reps;
}
