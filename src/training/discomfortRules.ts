/*
 * What reported discomfort changes in today's numbers, following the
 * pain-monitoring model (docs/tendon-load.md, section 3): pause progression on
 * a zone, take 20 % off after a bad signal, come back once the zone has been
 * fine for two sessions, and suggest a physiotherapist when it lasts or gets
 * worse. Plain rules that can be explained, not a score.
 */
import { Exercise } from '../data/exercises';
import { BodyRegion, DiscomfortZone, SavedDiscomfortReport } from './discomfort';
import { LastPerformance } from './lastPerformance';
import { daysBetween, LoggedExercise } from './loadRamp';

/** How far back reports and logged exercises are read. */
export const DISCOMFORT_LOOKBACK_DAYS = 56;
/** Sessions of an exercise read to find its weight from before the discomfort. */
export const DISCOMFORT_HISTORY_SESSIONS = 12;
/** Share of the load after a bad signal: 20 % less. */
export const DISCOMFORT_REDUCTION = 0.8;
/** After a reduction, the way back: 10 % below the weight before, then that weight. */
export const DISCOMFORT_RETURN_FRACTIONS = [0.9, 1] as const;
/** Sessions in a row with the zone loaded and nothing reported that end a pause. */
export const CLEAR_SESSIONS_TO_RESUME = 2;
/** Days into a pause after which a zone still reported suggests a physiotherapist. */
export const PHYSIO_AFTER_DAYS = 14;

/** Why progression stopped on a zone. */
export type DiscomfortCause = 'severe' | 'nextMorning' | 'morningWorse' | 'repeated' | 'moderate';

/** What a zone's history means for the next session that loads it. */
export type ZoneState =
    /** No increases. `reduceAfter`: each exercise's first session after it is 20 % lighter. */
    | { kind: 'pause'; since: string; reduceAfter?: string; cause: DiscomfortCause; zone: DiscomfortZone }
    /** No weight increase this once, after moderate discomfort. */
    | { kind: 'hold'; cause: 'moderate'; zone: DiscomfortZone }
    /** Fine again after a reduction: from `from`, back up to the weight from before `since`. */
    | { kind: 'return'; from: string; since: string; zone: DiscomfortZone };

/** A report, saved or made today before training, with the date of its session. */
export type DatedReport = Pick<
    SavedDiscomfortReport,
    'date' | 'kind' | 'exerciseName' | 'intensity' | 'trend' | 'nextMorning' | 'region' | 'side'
>;

/** What to do today on one exercise. */
export type DiscomfortAdvice =
    | { kind: 'reduce'; zone: DiscomfortZone; cause: DiscomfortCause; secondary: boolean; fraction: number }
    | { kind: 'pause'; zone: DiscomfortZone; cause: DiscomfortCause; secondary: boolean }
    | { kind: 'hold'; zone: DiscomfortZone; secondary: boolean }
    | { kind: 'return'; zone: DiscomfortZone; step: number; fraction: number; reference: LastPerformance };

export interface DiscomfortContext {
    /** Reports of the last DISCOMFORT_LOOKBACK_DAYS, with today's answers merged in. */
    reports: DatedReport[];
    /** Exercises logged in the same window. */
    log: LoggedExercise[];
    catalogByName: Map<string, Exercise>;
    /** The date given to reports made today before training, which are not a session of their own. */
    todayKey?: string;
}

/** The signal in one session's reports that asks for 20 % less, if any. */
function badCause(reports: DatedReport[]): DiscomfortCause | null {
    if (reports.some((report) => report.kind === 'exercise' && report.intensity === 'severe')) return 'severe';
    if (reports.some((report) => report.nextMorning === 'same' || report.nextMorning === 'worse')) return 'nextMorning';
    if (reports.some((report) => report.kind === 'morning' && report.trend === 'worse')) return 'morningWorse';
    return null;
}

/**
 * Walks a zone's sessions in order: those that loaded it (`loadedDates`) and
 * those with a report on it.
 * - Severe, not fine the next morning, or morning stiffness worse than last
 *   week: pause, and 20 % less next time.
 * - Reported two sessions in a row: pause.
 * - Moderate: no weight increase next time.
 * - A pause ends after two sessions in a row that loaded the zone with nothing
 *   reported; if it came with a reduction, the weight comes back in two steps.
 */
export function getZoneState(reports: DatedReport[], loadedDates: string[], todayKey?: string): ZoneState | null {
    const sessions = new Map<string, DatedReport[]>();
    for (const date of loadedDates) if (!sessions.has(date)) sessions.set(date, []);
    for (const report of reports) {
        const found = sessions.get(report.date);
        if (found) found.push(report);
        else sessions.set(report.date, [report]);
    }
    const ordered = [...sessions.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    // Typed by assertion: narrowed from `null`, the loop's assignments would not widen them back.
    let pause = null as Extract<ZoneState, { kind: 'pause' }> | null;
    let hold = null as Extract<ZoneState, { kind: 'hold' }> | null;
    let back = null as Extract<ZoneState, { kind: 'return' }> | null;
    let clear = 0;
    let previousReported = false;

    for (const [date, found] of ordered) {
        // A hold is for the next session; what is reported before training today does not use it up.
        if (date !== todayKey) hold = null;

        if (found.length === 0) {
            previousReported = false;
            if (pause && ++clear >= CLEAR_SESSIONS_TO_RESUME) {
                back = pause.reduceAfter ? { kind: 'return', from: date, since: pause.since, zone: pause.zone } : null;
                pause = null;
            }
            continue;
        }

        const latest = found[found.length - 1];
        const zone: DiscomfortZone = { region: latest.region, side: latest.side };
        const cause = badCause(found);
        clear = 0;
        back = null;
        if (cause) pause = { kind: 'pause', since: pause?.since ?? date, reduceAfter: date, cause, zone };
        else if (pause) pause = { ...pause, zone };
        else if (previousReported) pause = { kind: 'pause', since: date, cause: 'repeated', zone };
        else if (found.some((report) => report.kind === 'exercise' && report.intensity === 'moderate')) {
            hold = { kind: 'hold', cause: 'moderate', zone };
        }
        previousReported = true;
    }

    return pause ?? hold ?? back;
}

/** Dates of the sessions where an exercise loading `region` as primary was logged. */
function datesLoading(region: BodyRegion, context: DiscomfortContext): string[] {
    return context.log
        .filter((entry) => context.catalogByName.get(entry.exerciseName)?.zones.primary.includes(region))
        .map((entry) => entry.date);
}

/** What a zone's state means for one exercise, given its sessions (newest first). */
function adviceFrom(state: ZoneState | null, history: LastPerformance[], secondary: boolean): DiscomfortAdvice | null {
    if (!state) return null;
    switch (state.kind) {
        case 'pause': {
            const { reduceAfter } = state;
            const reduced = reduceAfter !== undefined && history.some((session) => session.date > reduceAfter);
            return reduceAfter !== undefined && !reduced
                ? { kind: 'reduce', zone: state.zone, cause: state.cause, secondary, fraction: DISCOMFORT_REDUCTION }
                : { kind: 'pause', zone: state.zone, cause: state.cause, secondary };
        }
        case 'hold':
            return { kind: 'hold', zone: state.zone, secondary };
        case 'return': {
            const step = history.filter((session) => session.date > state.from).length;
            const reference = history.find((session) => session.date <= state.since);
            if (step >= DISCOMFORT_RETURN_FRACTIONS.length || !reference) return null;
            return { kind: 'return', zone: state.zone, step, fraction: DISCOMFORT_RETURN_FRACTIONS[step], reference };
        }
    }
}

const PRIORITY: Record<DiscomfortAdvice['kind'], number> = { reduce: 0, pause: 1, hold: 2, return: 3 };

/**
 * Today's advice for an exercise. A report on one of its primary zones counts
 * wherever it was made; one on any other zone only if it was made on this
 * exercise (a wrist during squats: likely the grip or the bar, not the knees).
 * `history` holds its sessions, newest first.
 */
export function getDiscomfortAdvice(exercise: Exercise, history: LastPerformance[], context: DiscomfortContext): DiscomfortAdvice | null {
    const found: DiscomfortAdvice[] = [];

    for (const region of exercise.zones.primary) {
        const reports = context.reports.filter((report) => report.region === region);
        if (reports.length === 0) continue;
        const advice = adviceFrom(getZoneState(reports, datesLoading(region, context), context.todayKey), history, false);
        if (advice) found.push(advice);
    }

    const ownDates = context.log.filter((entry) => entry.exerciseName === exercise.name).map((entry) => entry.date);
    const elsewhere = new Set(
        context.reports
            .filter((report) => report.kind === 'exercise' && report.exerciseName === exercise.name)
            .map((report) => report.region)
            .filter((region) => region !== 'other' && !exercise.zones.primary.includes(region))
    );
    for (const region of elsewhere) {
        const reports = context.reports.filter(
            (report) => report.kind === 'exercise' && report.exerciseName === exercise.name && report.region === region
        );
        const advice = adviceFrom(getZoneState(reports, ownDates, context.todayKey), history, true);
        if (advice) found.push(advice);
    }

    // The strictest wins; between equals, a primary zone.
    found.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]
        || Number('secondary' in a && a.secondary) - Number('secondary' in b && b.secondary));
    return found[0] ?? null;
}

/**
 * Where each reported region stands today for the exercises that load it as
 * primary: paused, held this once, or on the way back. Regions with nothing
 * in force, and "other", are left out. Discomfort felt on an exercise that
 * does not load the region only changes that exercise, so it is not here.
 */
export function getZoneStates(context: DiscomfortContext): ZoneState[] {
    const regions = [...new Set(context.reports.map((report) => report.region))].filter((region) => region !== 'other');
    return regions.flatMap((region) => {
        const reports = context.reports.filter((report) => report.region === region);
        const state = getZoneState(reports, datesLoading(region, context), context.todayKey);
        return state ? [state] : [];
    });
}

export type PhysioReason = 'persistent' | 'worsening';

/**
 * Zones to see a physiotherapist about: still reported 14 days or more into a
 * pause, or worse (the next morning, or in the morning) twice at least a week
 * apart, the last time in the past two weeks.
 */
export function getPhysioAdvice(context: DiscomfortContext, now: Date): { zone: DiscomfortZone; reason: PhysioReason }[] {
    const regions = [...new Set(context.reports.map((report) => report.region))].filter((region) => region !== 'other');
    const advice: { zone: DiscomfortZone; reason: PhysioReason }[] = [];

    for (const region of regions) {
        const reports = context.reports
            .filter((report) => report.region === region)
            .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        const latest = reports[reports.length - 1];
        const zone: DiscomfortZone = { region, side: latest.side };

        const state = getZoneState(reports, datesLoading(region, context), context.todayKey);
        if (state?.kind === 'pause' && daysBetween(new Date(state.since), new Date(latest.date)) >= PHYSIO_AFTER_DAYS) {
            advice.push({ zone, reason: 'persistent' });
            continue;
        }

        const worse = reports
            .filter((report) => report.nextMorning === 'worse' || (report.kind === 'morning' && report.trend === 'worse'))
            .map((report) => new Date(report.date));
        const last = worse[worse.length - 1];
        const weekApart = last !== undefined && daysBetween(last, now) <= 14
            && worse.some((date) => {
                const gap = daysBetween(date, last);
                return gap >= 7 && gap <= 21;
            });
        if (weekApart) advice.push({ zone, reason: 'worsening' });
    }

    return advice;
}
