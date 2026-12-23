import type { AthleteStats, MetricEntry } from '../store/types';
import { parseLocalDay, toLocalDayKey } from '../utils/date';

/** A weight (kg) or body fat (%) measured at some moment, by any app. */
export interface BodyReading {
    /** ISO time of the measurement. */
    at: string;
    value: number;
    /** ISO time it was last corrected; settles two readings of the same moment. */
    modifiedAt?: string;
}

export type BodyField = 'weight' | 'bodyFat';
export type BodyReadings = Record<BodyField, BodyReading[]>;
/** What was typed here and is not in Health Connect yet. */
export type PendingBody = Partial<Record<BodyField, BodyReading>>;

/** Health Connect only shows what was written up to 30 days before the permission. */
export const SHARED_BODY_DAYS = 30;

/** Smaller differences come from converting units, not from a new measurement. */
const SAME_VALUE = 0.01;

/** The limits the profile accepts when typing; anything else is someone's mistake. */
const isSensible: Record<BodyField, (value: number) => boolean> = {
    weight: (value) => value >= 30 && value <= 300,
    bodyFat: (value) => value > 0 && value <= 70,
};

const differs = (a: number, b: number) => Math.abs(a - b) >= SAME_VALUE;

function isNewer(a: BodyReading, b: BodyReading): boolean {
    const byTime = Date.parse(a.at) - Date.parse(b.at);
    if (byTime !== 0) return byTime > 0;
    return Date.parse(a.modifiedAt ?? a.at) > Date.parse(b.modifiedAt ?? b.at);
}

/** The last reading of each local day. */
function lastPerDay(field: BodyField, readings: BodyReading[]): Map<string, BodyReading> {
    const days = new Map<string, BodyReading>();
    for (const reading of readings) {
        if (!isSensible[field](reading.value) || Number.isNaN(Date.parse(reading.at))) continue;
        const day = toLocalDayKey(new Date(reading.at));
        const current = days.get(day);
        if (!current || isNewer(reading, current)) days.set(day, reading);
    }
    return days;
}

const lastOf = (days: Map<string, BodyReading>): BodyReading | undefined =>
    [...days.values()].reduce<BodyReading | undefined>((last, r) => (!last || isNewer(r, last) ? r : last), undefined);

/**
 * What changes here to match the shared readings: the newest one is the
 * athlete's current value, and the last of each day goes to the history. A
 * day with only one of the two values keeps the other from its own entry, or
 * from the last one measured before. With none before, a body fat stays
 * unknown (0) and a day without weight is left out: today's value is never
 * passed off as an old one. Empty when everything already matches.
 */
export function mergeReadings({ readings, pending, profile, history }: {
    readings: BodyReadings;
    pending: PendingBody;
    profile: AthleteStats;
    history: MetricEntry[];
}): { profile: Partial<Pick<AthleteStats, BodyField>>; entries: MetricEntry[] } {
    const days = {
        weight: lastPerDay('weight', pending.weight ? [...readings.weight, pending.weight] : readings.weight),
        bodyFat: lastPerDay('bodyFat', pending.bodyFat ? [...readings.bodyFat, pending.bodyFat] : readings.bodyFat),
    };

    const known = new Map(history.map((entry) => [entry.date.slice(0, 10), entry]));
    const entries: MetricEntry[] = [];
    for (const date of [...new Set([...days.weight.keys(), ...days.bodyFat.keys()])].sort()) {
        const own = known.get(date);
        const earlier = [...known.values()]
            .filter((entry) => entry.date.slice(0, 10) < date)
            .sort((a, b) => b.date.localeCompare(a.date));
        const entry = {
            date,
            weight: days.weight.get(date)?.value ?? own?.weight ?? earlier[0]?.weight,
            bodyFat: days.bodyFat.get(date)?.value ?? own?.bodyFat ?? earlier.find((e) => e.bodyFat > 0)?.bodyFat ?? 0,
        };
        if (entry.weight === undefined) continue;
        if (own && !differs(own.weight, entry.weight) && !differs(own.bodyFat, entry.bodyFat)) continue;
        known.set(date, entry);
        entries.push(entry);
    }

    const changes: Partial<Pick<AthleteStats, BodyField>> = {};
    for (const field of ['weight', 'bodyFat'] as const) {
        const last = lastOf(days[field]);
        if (last && differs(last.value, profile[field])) changes[field] = last.value;
    }
    return { profile: changes, entries };
}

/**
 * The value to share when sharing is turned on: the last one logged here.
 * Its hour is not known, so it is dated at the start of its day and any other
 * reading of that day wins. Values never changed from the app's example ones
 * are left out: they are not measurements.
 */
export function firstShare(history: MetricEntry[], example: Pick<AthleteStats, BodyField>): PendingBody {
    const last = [...history].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    if (!last) return {};
    const at = parseLocalDay(last.date.slice(0, 10)).toISOString();
    const share: PendingBody = {};
    for (const field of ['weight', 'bodyFat'] as const) {
        if (isSensible[field](last[field]) && last[field] !== example[field]) share[field] = { at, value: last[field] };
    }
    return share;
}
