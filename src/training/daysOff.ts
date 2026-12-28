import { parseLocalDay, toLocalDayKey } from '../utils/date';

/**
 * Days the athlete already knows they will not train, marked ahead of time in
 * the calendar. Only the dates are kept (`YYYY-MM-DD`, sorted), never why.
 * See docs/gym-reminders.md.
 */

/** Months the calendar shows after the current one. */
export const MONTHS_AHEAD = 12;

/** Days marked one after another, both ends included. */
export interface DayRange {
    start: string;
    end: string;
    days: number;
}

const addDays = (key: string, count: number): string => {
    const date = parseLocalDay(key);
    return toLocalDayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + count));
};

export function isDayOff(daysOff: string[], date: Date): boolean {
    return daysOff.includes(toLocalDayKey(date));
}

export function toggleDayOff(daysOff: string[], key: string): string[] {
    return daysOff.includes(key) ? daysOff.filter((day) => day !== key) : [...daysOff, key].sort();
}

/** Every day from one to the other, whichever comes first. */
export function daysBetween(a: string, b: string): string[] {
    const [start, end] = a <= b ? [a, b] : [b, a];
    const days: string[] = [];
    for (let key = start; key <= end; key = addDays(key, 1)) days.push(key);
    return days;
}

export function addDaysOff(daysOff: string[], a: string, b: string): string[] {
    return [...new Set([...daysOff, ...daysBetween(a, b)])].sort();
}

export function removeDaysOff(daysOff: string[], range: Pick<DayRange, 'start' | 'end'>): string[] {
    return daysOff.filter((day) => day < range.start || day > range.end);
}

/**
 * Without the days older than last month: they no longer change anything, and
 * a record of past absences has no use. The last days do count: they are
 * shared with Pollo y Arroz as rest, not as missed.
 */
export function withoutOldDays(daysOff: string[], now: Date): string[] {
    const oldest = toLocalDayKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    return daysOff.filter((day) => day >= oldest);
}

/** The days still ahead, today included, with consecutive ones together. */
export function upcomingRanges(daysOff: string[], now: Date): DayRange[] {
    const today = toLocalDayKey(now);
    const ranges: DayRange[] = [];
    for (const day of daysOff) {
        if (day < today) continue;
        const last = ranges.at(-1);
        if (last && addDays(last.end, 1) === day) {
            last.end = day;
            last.days++;
        } else {
            ranges.push({ start: day, end: day, days: 1 });
        }
    }
    return ranges;
}

/** The weeks of a month, Monday first; null where the week belongs to another month. */
export function monthWeeks(year: number, month: number): (Date | null)[][] {
    const blanks = (new Date(year, month, 1).getDay() + 6) % 7;
    const length = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: blanks }, () => null);
    for (let day = 1; day <= length; day++) cells.push(new Date(year, month, day));
    while (cells.length % 7 !== 0) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
