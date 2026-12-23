import { parseLocalDay } from '../utils/date';
import type { MuscleGroup } from './muscleSets';

/**
 * Tape measurements: which places are measured, and what a series of them
 * says. How to measure each one, and why: docs/measurements.md.
 */

export type Side = 'left' | 'right';

/** What is stored: a place on the body, with its side when there are two. */
export type MeasurementPlace =
    | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips'
    | 'armLeft' | 'armRight' | 'forearmLeft' | 'forearmRight'
    | 'thighLeft' | 'thighRight' | 'calfLeft' | 'calfRight';

export type MeasurementSiteId =
    | 'neck' | 'shoulders' | 'chest' | 'waist' | 'hips' | 'arm' | 'forearm' | 'thigh' | 'calf';

/** A measurement as the athlete thinks of it: "arm", with one place or two. */
export interface MeasurementSite {
    id: MeasurementSiteId;
    places: { place: MeasurementPlace; side: Side | null }[];
    /** Values outside this, in cm, are taken for a slip of the finger. */
    range: { min: number; max: number };
    /** The muscles under the tape whose weekly sets are worth comparing. None for the neck and the waist. */
    muscles: MuscleGroup[];
}

const single = (place: MeasurementPlace): MeasurementSite['places'] => [{ place, side: null }];
const both = (left: MeasurementPlace, right: MeasurementPlace): MeasurementSite['places'] => [
    { place: left, side: 'left' },
    { place: right, side: 'right' },
];

/** From the head down, the order they are asked for. */
export const MEASUREMENT_SITES: MeasurementSite[] = [
    { id: 'neck', places: single('neck'), range: { min: 20, max: 70 }, muscles: [] },
    { id: 'shoulders', places: single('shoulders'), range: { min: 70, max: 200 }, muscles: ['shoulders'] },
    { id: 'chest', places: single('chest'), range: { min: 50, max: 200 }, muscles: ['chest', 'back'] },
    { id: 'waist', places: single('waist'), range: { min: 40, max: 200 }, muscles: [] },
    { id: 'hips', places: single('hips'), range: { min: 50, max: 200 }, muscles: ['glutes'] },
    { id: 'arm', places: both('armLeft', 'armRight'), range: { min: 15, max: 70 }, muscles: ['biceps', 'triceps'] },
    { id: 'forearm', places: both('forearmLeft', 'forearmRight'), range: { min: 12, max: 50 }, muscles: ['forearms'] },
    { id: 'thigh', places: both('thighLeft', 'thighRight'), range: { min: 25, max: 110 }, muscles: ['quads', 'hamstrings'] },
    { id: 'calf', places: both('calfLeft', 'calfRight'), range: { min: 15, max: 70 }, muscles: ['calves'] },
];

export function findSite(id: string | undefined): MeasurementSite | undefined {
    return MEASUREMENT_SITES.find((site) => site.id === id);
}

/** A change of up to this many cm can come from the tape alone. */
export const TAPE_ERROR_CM = 1;

export interface MeasurementEntry {
    /** Local day, `YYYY-MM-DD`. */
    date: string;
    place: MeasurementPlace;
    valueCm: number;
}

export interface MeasurementPoint {
    date: string;
    value: number;
}

/** The values of one place, oldest first. */
export function pointsOf(entries: MeasurementEntry[], place: MeasurementPlace): MeasurementPoint[] {
    return entries
        .filter((entry) => entry.place === place)
        .map(({ date, valueCm }) => ({ date, value: valueCm }))
        .sort((a, b) => a.date.localeCompare(b.date));
}

/** The newest day with anything measured, null when there is none. */
export function lastMeasuredDay(entries: MeasurementEntry[]): string | null {
    return entries.reduce<string | null>((last, { date }) => (last === null || date > last ? date : last), null);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar days between two day keys; whole even across a clock change. */
export function daysBetween(from: string, to: string): number {
    return Math.round((parseLocalDay(to).getTime() - parseLocalDay(from).getTime()) / DAY_MS);
}

export interface MeasurementChange {
    from: MeasurementPoint;
    to: MeasurementPoint;
    /** In cm, to one decimal. */
    delta: number;
    /** Small enough to be the tape and not the body. */
    withinError: boolean;
}

function changeBetween(from: MeasurementPoint, to: MeasurementPoint): MeasurementChange {
    const delta = Math.round((to.value - from.value) * 10) / 10;
    return { from, to, delta, withinError: Math.abs(delta) <= TAPE_ERROR_CM };
}

/**
 * Change of the newest value since the block began. Nobody measures on the
 * exact day, so it starts from the measurement closest to it, before or
 * after; the caller shows its date. Null without a block, without a
 * measurement taken in it, or with nothing to compare that one with.
 */
export function changeSinceBlock(points: MeasurementPoint[], blockStart: string | null): MeasurementChange | null {
    const latest = points[points.length - 1];
    if (!blockStart || !latest || latest.date < blockStart) return null;
    const earlier = points.slice(0, -1);
    if (earlier.length === 0) return null;
    const distance = (point: MeasurementPoint) => Math.abs(daysBetween(blockStart, point.date));
    // On a tie the older one stays: it comes first.
    const from = earlier.reduce((best, point) => (distance(point) < distance(best) ? point : best));
    return changeBetween(from, latest);
}

/** Change of the newest value since the first one ever taken. */
export function changeSinceFirst(points: MeasurementPoint[]): MeasurementChange | null {
    return points.length < 2 ? null : changeBetween(points[0], points[points.length - 1]);
}

/**
 * Left minus right in cm, from the newest day both were measured; null when
 * they never were on the same day.
 */
export function sideDifference(entries: MeasurementEntry[], site: MeasurementSite): { date: string; delta: number } | null {
    const left = site.places.find(({ side }) => side === 'left');
    const right = site.places.find(({ side }) => side === 'right');
    if (!left || !right) return null;
    const rightByDay = new Map(pointsOf(entries, right.place).map((point) => [point.date, point.value]));
    for (const point of pointsOf(entries, left.place).reverse()) {
        const other = rightByDay.get(point.date);
        if (other !== undefined) return { date: point.date, delta: Math.round((point.value - other) * 10) / 10 };
    }
    return null;
}

/** First day trained of the block trained last, as a local day; null when no session belongs to a block. */
export function currentBlockStart(
    sessions: { date: string; mesocycleId: string | null }[],
    toDay: (iso: string) => string
): string | null {
    const inBlock = sessions.filter((session) => session.mesocycleId !== null);
    if (inBlock.length === 0) return null;
    const newest = inBlock.reduce((a, b) => (b.date > a.date ? b : a));
    const first = inBlock
        .filter((session) => session.mesocycleId === newest.mesocycleId)
        .reduce((a, b) => (b.date < a.date ? b : a));
    return toDay(first.date);
}
