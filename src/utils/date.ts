/**
 * Calendar-day helpers that stay in the device's time zone.
 *
 * `toISOString()` reports UTC, so using it for day keys moves late-evening
 * and early-morning entries onto the wrong day for anyone not on UTC.
 */

const pad = (value: number) => value.toString().padStart(2, '0');

/** Local calendar day as `YYYY-MM-DD`. */
export function toLocalDayKey(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Reads a `YYYY-MM-DD` key (or an ISO timestamp) as a local date. */
export function parseLocalDay(value: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return new Date(value);
}

/** Day key of the Monday that starts the week containing `date`. */
export function startOfWeekKey(date: Date): string {
    const daysSinceMonday = (date.getDay() + 6) % 7;
    return toLocalDayKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday));
}

/** `17/11` — compact label for a chart axis. */
export function formatDayMonth(value: string): string {
    const date = parseLocalDay(value);
    return `${date.getDate()}/${date.getMonth() + 1}`;
}
