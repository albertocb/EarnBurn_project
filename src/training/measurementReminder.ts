import type { Macrocycle } from '../store/types';
import { parseLocalDay, toLocalDayKey } from '../utils/date';
import { daysBetween } from './measurements';
import { DayDone, isBlockDone } from './season';

/** Muscle grows slowly: measured more often, the changes are mostly water and tape. */
export const MEASURE_EVERY_DAYS = 28;
/** A block that ends sooner than this after a measurement does not ask for another. */
const MIN_GAP_DAYS = 14;
/** While nothing is measured, the reminder comes back this often. */
const REPEAT_DAYS = 7;
/** In the morning, before training and eating: the conditions the guide asks for. */
const REMINDER_HOUR = 9;

export type MeasureReason = 'weeks' | 'block';

export interface MeasurementDue {
    /** Local day from which it is time to measure again. */
    day: string;
    reason: MeasureReason;
}

function addDays(day: string, days: number): string {
    const date = parseLocalDay(day);
    return toLocalDayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}

/** The day each finished block ended, in no order. */
export function blockEndDays(macrocycles: Macrocycle[], statuses: (DayDone & { completedAt: string })[]): string[] {
    return macrocycles
        .flatMap((macro) => macro.mesocycles)
        .filter((meso) => isBlockDone(meso, statuses))
        .map((meso) => {
            const last = statuses
                .filter((status) => status.mesocycleId === meso.id)
                .reduce((latest, { completedAt }) => (completedAt > latest ? completedAt : latest), '');
            return toLocalDayKey(new Date(last));
        });
}

/**
 * When to measure next: four weeks after the last time, or the day after a
 * block ends if that comes first. Null until something has been measured.
 */
export function measurementDue(lastMeasured: string | null, blockEnds: string[]): MeasurementDue | null {
    if (!lastMeasured) return null;
    const byWeeks = addDays(lastMeasured, MEASURE_EVERY_DAYS);
    const byBlock = blockEnds
        .map((end) => addDays(end, 1))
        .filter((day) => daysBetween(lastMeasured, day) >= MIN_GAP_DAYS)
        .sort()[0];
    return byBlock && byBlock < byWeeks ? { day: byBlock, reason: 'block' } : { day: byWeeks, reason: 'weeks' };
}

/** The next reminder still ahead: on the due day, then every week until something is measured. */
export function nextReminderAt(due: MeasurementDue, now: Date): Date {
    const day = parseLocalDay(due.day);
    for (let offset = 0; ; offset += REPEAT_DAYS) {
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, REMINDER_HOUR);
        if (at.getTime() > now.getTime()) return at;
    }
}
