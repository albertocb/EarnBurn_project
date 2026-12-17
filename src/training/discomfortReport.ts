/*
 * The discomfort history as a short report for a physiotherapist: on the
 * first page, each zone still bothering with its numbers, its evolution week
 * by week next to the load of the exercise it shows up in, and the zones
 * already settled in a line each; after it, the reports one by one with what
 * was lifted that day, and the load changes the app made. This file builds
 * the content; src/services/discomfortReportHtml.ts lays it out.
 */
import { Exercise } from '../data/exercises';
import {
    CHECK_IN_DAYS,
    DiscomfortIntensity,
    DiscomfortZone,
    INTENSITY_SCORES,
    NextMorning,
    SavedDiscomfortReport,
    zoneKey,
} from './discomfort';
import { DiscomfortCause, getPhysioAdvice, getZoneState, PhysioReason, ZoneState } from './discomfortRules';
import { LoggedExercise } from './loadRamp';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Periods offered when exporting, in weeks; null is everything. */
export const REPORT_PERIODS = [4, 8, 12, null] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
/** The default: the same window the rules read. */
export const DEFAULT_REPORT_PERIOD: ReportPeriod = 8;
/** A zone reported within this many days is still current; older ones get one line. */
export const ACTIVE_ZONE_DAYS = CHECK_IN_DAYS;
/** Most reports listed one by one; the oldest are left out past it, never the summary. */
export const MAX_REPORT_ENTRIES = 30;
/** Most bars in a zone's chart: longer periods group several weeks in a bar. */
export const MAX_CHART_BARS = 12;

/** A working set of a session in the period. */
export interface ReportSet {
    sessionId: string;
    date: string;
    exerciseName: string;
    setOrder: number;
    weight: number;
    reps: number;
    holdSeconds: number | null;
    setKind: string | null;
}

/** How much, as a score or, for reports from before scores, as the range of the intensity. */
export interface ScoreRange {
    min: number;
    max: number;
}

export interface ChartBar {
    /** ISO timestamp of the first day of the bar. */
    start: string;
    /** The worst score of the reports during an exercise in it; null when none. */
    pain: ScoreRange | null;
    /** Whether anything was reported on the zone in it (with or without a score). */
    reported: boolean;
    /** The heaviest working set of the chart's exercise in it, in kg; null when it was not done. */
    load: number | null;
}

export interface ActiveZone {
    key: string;
    zone: DiscomfortZone;
    /** Exact spots reported, in order of first report. */
    spots: string[];
    firstDate: string;
    lastDate: string;
    /** Sessions with a report on the zone. */
    sessions: number;
    worst: ScoreRange | null;
    /** The score of the latest report during an exercise. */
    latest: ScoreRange | null;
    /** The last bar with a score against the first one; null with fewer than two. */
    trend: 'up' | 'down' | 'flat' | null;
    eased: { yes: number; no: number };
    nextMorning: Record<NextMorning, number>;
    /** Morning stiffness reports, and how many were worse than the week before. */
    mornings: { count: number; worse: number };
    /** Exercises it was felt in, most often first. */
    exercises: { name: string; count: number }[];
    /** The exercise whose load the chart shows: the one it was felt in most. */
    chartExercise: string | null;
    bars: ChartBar[];
}

export interface SettledZone {
    key: string;
    zone: DiscomfortZone;
    count: number;
    firstDate: string;
    lastDate: string;
}

/** A load change the app made on a region, following src/training/discomfortRules.ts. */
export interface LoadChange {
    date: string;
    zone: DiscomfortZone;
    kind: 'pause' | 'reduce' | 'hold' | 'return' | 'resume';
    cause?: DiscomfortCause;
}

export interface ReportEntry {
    report: SavedDiscomfortReport;
    /** The working sets of its exercise that session, in order (MyoReps mini-sets left out). */
    sets: ReportSet[];
}

export interface DiscomfortReportData {
    /** ISO timestamps of the period. */
    from: string;
    to: string;
    /** Days in each chart bar. */
    barDays: number;
    active: ActiveZone[];
    settled: SettledZone[];
    physio: { zone: DiscomfortZone; reason: PhysioReason }[];
    changes: LoadChange[];
    /** Reports on the active zones, oldest first. */
    entries: ReportEntry[];
    /** Reports on the active zones left out of `entries`, the oldest. */
    omitted: number;
    /** Whether some reports only have an intensity, from before scores. */
    hasRanges: boolean;
}

const byDate = (a: { date: string }, b: { date: string }) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** A report's score as a range: one number, or the range of its intensity. */
export function scoreRange(report: { score?: number; intensity?: DiscomfortIntensity }): ScoreRange | null {
    if (report.score !== undefined) return { min: report.score, max: report.score };
    return report.intensity ? { ...INTENSITY_SCORES[report.intensity] } : null;
}

function worstRange(ranges: (ScoreRange | null)[]): ScoreRange | null {
    let worst: ScoreRange | null = null;
    for (const range of ranges) {
        if (range && (!worst || range.max > worst.max || (range.max === worst.max && range.min > worst.min))) worst = range;
    }
    return worst;
}

/** Where a range sits, to compare two: the middle of it. */
const middle = (range: ScoreRange) => (range.min + range.max) / 2;

/** The first moment of the period: `weeks` weeks before `now`, from midnight; or the oldest report. */
export function periodStart(reports: SavedDiscomfortReport[], now: Date, weeks: ReportPeriod): Date {
    if (weeks !== null) {
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() - weeks * 7 + 1);
    }
    const oldest = reports.reduce<string | null>((found, report) => (!found || report.date < found ? report.date : found), null);
    const date = oldest ? new Date(oldest) : now;
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Exercises loading a region as primary, by the date of each session they were done. */
function datesLoading(region: string, log: LoggedExercise[], catalogByName: Map<string, Exercise>): string[] {
    return log
        .filter((entry) => (catalogByName.get(entry.exerciseName)?.zones.primary as string[] | undefined)?.includes(region))
        .map((entry) => entry.date);
}

/**
 * The load changes on a region, replaying the rules session by session: each
 * pause (and the 20 % less that may come with it), hold, way back after a
 * reduction, and the end of a pause without one.
 */
export function replayLoadChanges(reports: SavedDiscomfortReport[], loadedDates: string[]): LoadChange[] {
    const dates = [...new Set([...loadedDates, ...reports.map((report) => report.date)])].sort();
    const changes: LoadChange[] = [];
    let previous: ZoneState | null = null;

    for (const date of dates) {
        const state = getZoneState(
            reports.filter((report) => report.date <= date),
            loadedDates.filter((loaded) => loaded <= date)
        );
        if (state?.kind === 'pause') {
            if (state.reduceAfter === date) changes.push({ date, zone: state.zone, kind: 'reduce', cause: state.cause });
            else if (previous?.kind !== 'pause' || previous.since !== state.since) {
                changes.push({ date, zone: state.zone, kind: 'pause', cause: state.cause });
            }
        } else if (state?.kind === 'hold') {
            changes.push({ date, zone: state.zone, kind: 'hold', cause: 'moderate' });
        } else if (state?.kind === 'return' && previous?.kind !== 'return') {
            changes.push({ date, zone: state.zone, kind: 'return' });
        } else if (!state && previous?.kind === 'pause') {
            changes.push({ date, zone: previous.zone, kind: 'resume' });
        }
        previous = state;
    }
    return changes;
}

function chartBars(
    reports: SavedDiscomfortReport[],
    sets: ReportSet[],
    exercise: string | null,
    from: Date,
    now: Date,
    barDays: number
): ChartBar[] {
    const bars: ChartBar[] = [];
    for (let start = from.getTime(); start <= now.getTime(); start += barDays * DAY_MS) {
        const end = start + barDays * DAY_MS;
        const inBar = <T extends { date: string }>(item: T) => {
            const time = new Date(item.date).getTime();
            return time >= start && time < end;
        };
        const found = reports.filter(inBar);
        const loads = exercise ? sets.filter((set) => set.exerciseName === exercise && set.setKind !== 'myo-mini' && inBar(set)) : [];
        bars.push({
            start: new Date(start).toISOString(),
            pain: worstRange(found.filter((report) => report.kind === 'exercise').map(scoreRange)),
            reported: found.length > 0,
            load: loads.length > 0 ? Math.max(...loads.map((set) => set.weight)) : null,
        });
    }
    return bars;
}

/**
 * The report's content. `reports` holds the whole history and `sets` every
 * working set since the start of the period; `now` is when it is made.
 */
export function buildDiscomfortReport(input: {
    reports: SavedDiscomfortReport[];
    sets: ReportSet[];
    catalogByName: Map<string, Exercise>;
    now: Date;
    weeks: ReportPeriod;
}): DiscomfortReportData {
    const { sets, catalogByName, now, weeks } = input;
    const from = periodStart(input.reports, now, weeks);
    const reports = input.reports.filter((report) => new Date(report.date) >= from && new Date(report.date) <= now).sort(byDate);
    const totalDays = Math.max(1, Math.ceil((now.getTime() - from.getTime()) / DAY_MS));
    const barDays = 7 * Math.max(1, Math.ceil(totalDays / 7 / MAX_CHART_BARS));

    const log: LoggedExercise[] = [];
    const seen = new Set<string>();
    for (const set of sets) {
        const key = `${set.exerciseName}|${set.date}`;
        if (!seen.has(key)) {
            seen.add(key);
            log.push({ exerciseName: set.exerciseName, date: set.date });
        }
    }

    // Rules act on regions; what is still in force keeps a zone current however long ago it was reported.
    const regions = [...new Set(reports.map((report) => report.region))].filter((region) => region !== 'other');
    const inForce = new Set<string>();
    const changes: LoadChange[] = [];
    for (const region of regions) {
        const regionReports = reports.filter((report) => report.region === region);
        const loaded = datesLoading(region, log, catalogByName);
        if (getZoneState(regionReports, loaded)) inForce.add(region);
        changes.push(...replayLoadChanges(regionReports, loaded));
    }
    changes.sort(byDate);

    const zones = new Map<string, SavedDiscomfortReport[]>();
    for (const report of reports) {
        const key = zoneKey(report);
        zones.set(key, [...(zones.get(key) ?? []), report]);
    }

    const activeSince = now.getTime() - ACTIVE_ZONE_DAYS * DAY_MS;
    const active: ActiveZone[] = [];
    const settled: SettledZone[] = [];
    for (const [key, found] of zones) {
        const first = found[0];
        const last = found[found.length - 1];
        const zone: DiscomfortZone = { region: first.region, side: first.side };
        if (new Date(last.date).getTime() < activeSince && !inForce.has(first.region)) {
            settled.push({ key, zone, count: found.length, firstDate: first.date, lastDate: last.date });
            continue;
        }

        const duringExercise = found.filter((report) => report.kind === 'exercise');
        const counts = new Map<string, number>();
        for (const report of duringExercise) {
            if (report.exerciseName) counts.set(report.exerciseName, (counts.get(report.exerciseName) ?? 0) + 1);
        }
        const exercises = [...counts.entries()]
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
        const chartExercise = exercises[0]?.name ?? null;
        const bars = chartBars(found, sets, chartExercise, from, now, barDays);
        const scored = bars.filter((bar) => bar.pain !== null);
        let trend: ActiveZone['trend'] = null;
        if (scored.length >= 2) {
            const change = middle(scored[scored.length - 1].pain!) - middle(scored[0].pain!);
            trend = change >= 1 ? 'up' : change <= -1 ? 'down' : 'flat';
        }
        const latestScored = [...duringExercise].reverse().find((report) => scoreRange(report) !== null);

        active.push({
            key,
            zone,
            spots: [...new Set(found.map((report) => report.spot).filter((spot): spot is string => !!spot))],
            firstDate: first.date,
            lastDate: last.date,
            sessions: new Set(found.map((report) => report.sessionId)).size,
            worst: worstRange(duringExercise.map(scoreRange)),
            latest: latestScored ? scoreRange(latestScored) : null,
            trend,
            eased: {
                yes: duringExercise.filter((report) => report.easedWithWarmup === true).length,
                no: duringExercise.filter((report) => report.easedWithWarmup === false).length,
            },
            nextMorning: {
                fine: found.filter((report) => report.nextMorning === 'fine').length,
                same: found.filter((report) => report.nextMorning === 'same').length,
                worse: found.filter((report) => report.nextMorning === 'worse').length,
            },
            mornings: {
                count: found.filter((report) => report.kind === 'morning').length,
                worse: found.filter((report) => report.kind === 'morning' && report.trend === 'worse').length,
            },
            exercises,
            chartExercise,
            bars,
        });
    }
    active.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : a.key.localeCompare(b.key)));
    settled.sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : a.key.localeCompare(b.key)));

    const activeKeys = new Set(active.map((zone) => zone.key));
    const listed = reports.filter((report) => activeKeys.has(zoneKey(report)));
    const omitted = Math.max(0, listed.length - MAX_REPORT_ENTRIES);
    const entries = listed.slice(omitted).map((report) => ({
        report,
        sets: report.kind === 'exercise' && report.exerciseName
            ? sets
                .filter((set) => set.sessionId === report.sessionId && set.exerciseName === report.exerciseName && set.setKind !== 'myo-mini')
                .sort((a, b) => a.setOrder - b.setOrder)
            : [],
    }));

    return {
        from: from.toISOString(),
        to: now.toISOString(),
        barDays,
        active,
        settled,
        physio: getPhysioAdvice({ reports, log, catalogByName }, now),
        // Changes on regions with a zone still current: the rest is history the summary already sums up.
        changes: changes.filter((change) => active.some((zone) => zone.zone.region === change.zone.region)),
        entries,
        omitted,
        hasRanges: reports.some((report) => report.kind === 'exercise' && report.score === undefined && report.intensity !== undefined),
    };
}
