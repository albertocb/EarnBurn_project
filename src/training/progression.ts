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
