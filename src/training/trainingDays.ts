import type { TrainingDaysRow } from 'shared-health-contract';
import { getCalendarWeekCount, getSplitTemplate, isDeloadWeekIndex } from '../services/planningService';
import type { AthleteStats, Focus, Macrocycle, Mesocycle } from '../store/types';
import { WARMUP_MS } from '../constants/timer';
import { toLocalDayKey } from '../utils/date';
import { formatClock, GymSchedule, hasStartTime, isGymDay as isGymDayOf, isTodaySkipped, LoggedDay, upcomingPlanDays } from './gymReminders';

/**
 * The `training_days` dataset shared with Pollo y Arroz: one row per calendar
 * day, from what was logged, the plan and the gym schedule. Pure logic; see
 * docs/training-days-sharing.md.
 */

export const DAYS_BACK = 7;
export const DAYS_AHEAD = 28;
/** How far back sessions are read, to know how long one usually takes. */
export const DURATION_LOOKBACK_DAYS = 56;

/** A clock left running, or a session opened and closed at once, says nothing about its length. */
const MIN_SESSION_MIN = 10;
const MAX_SESSION_MIN = 240;

/** Resistance training, multiple exercises, 8-15 reps (Compendium of Physical Activities, 02054). */
const LIFTING_MET = 3.5;
/** How hard the athlete warms up; the app cannot tell, so they say it in Profile. */
export type WarmupEffort = 'light' | 'moderate' | 'hard';
export const WARMUP_EFFORTS: WarmupEffort[] = ['light', 'moderate', 'hard'];
/**
 * From the same Compendium: light or moderate calisthenics (02030), elliptical
 * or rowing under 100 W (02048, 02071), and rowing at 100-149 W (02072).
 */
const WARMUP_MET: Record<WarmupEffort, number> = { light: 3.5, moderate: 5, hard: 7.5 };
/** The app's own countdown, for sessions whose warm-up was not stored. */
const DEFAULT_WARMUP_MIN = WARMUP_MS / 60_000;

/** A logged workout, with its place in the plan when it came from one. */
export interface LoggedSession {
    /** ISO timestamp. */
    date: string;
    durationMin: number | null;
    /** The warm-up, part of the duration; null when it was not stored. */
    warmupMin: number | null;
    mesocycleId: string | null;
    /** 1-based calendar week inside the mesocycle. */
    week: number | null;
    /** 0-based day of the split. */
    dayIndex: number | null;
}

/** What the energy estimate needs from the profile: kg, cm and years. */
export type Athlete = Pick<AthleteStats, 'weight' | 'height' | 'age' | 'sex'>;

export interface TrainingDaysInput {
    now: Date;
    schedule: GymSchedule;
    macrocycles: Macrocycle[];
    activeMacrocycleId: string | null;
    statuses: (LoggedDay & { status: 'completed' | 'partial' })[];
    /** Sessions of the last DURATION_LOOKBACK_DAYS days. */
    sessions: LoggedSession[];
    /** Null when the athlete never saved a profile: then no energy is estimated. */
    athlete: Athlete | null;
    warmupEffort: WarmupEffort;
    /** Day name in the app's language. */
    localizeName: (name: string) => string;
}

const BLOCK_FOCUS: Record<Focus, NonNullable<TrainingDaysRow['block_focus']>> = {
    Hypertrophy: 'hypertrophy',
    HighRep: 'high_rep',
    Strength: 'strength',
    Peaking: 'peaking',
};

type Position = Pick<TrainingDaysRow, 'block_focus' | 'is_deload' | 'block_week' | 'season_week'>;

const NO_POSITION: Position = { block_focus: null, is_deload: false, block_week: null, season_week: null };

function findBlock(macrocycles: Macrocycle[], mesocycleId: string | null): { meso: Mesocycle; weeksBefore: number } | null {
    for (const macro of macrocycles) {
        let weeksBefore = 0;
        for (const meso of macro.mesocycles) {
            if (meso.id === mesocycleId) return { meso, weeksBefore };
            weeksBefore += getCalendarWeekCount(meso.weeks);
        }
    }
    return null;
}

function positionOf(macrocycles: Macrocycle[], mesocycleId: string | null, week: number | null): Position {
    const block = findBlock(macrocycles, mesocycleId);
    if (!block || week === null) return NO_POSITION;
    return {
        block_focus: BLOCK_FOCUS[block.meso.focus] ?? null,
        is_deload: isDeloadWeekIndex(block.meso.weeks, week - 1),
        block_week: week,
        season_week: block.weeksBefore + week,
    };
}

export function plausibleDuration(minutes: number | null): number | null {
    return minutes !== null && minutes >= MIN_SESSION_MIN && minutes <= MAX_SESSION_MIN ? minutes : null;
}

export function median(values: number[]): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Energy at rest, in kcal per hour (Mifflin-St Jeor). Without the sex, the
 * usual 1 kcal per kg and hour.
 */
export function restingKcalPerHour({ weight, height, age, sex }: Athlete): number {
    if (sex === null) return weight;
    return (10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161)) / 24;
}

/**
 * Energy a session adds to the day, in kcal: warm-up and lifting, each at its
 * own rate, minus what this athlete would have burned resting, so adding it to
 * a day's needs does not count the resting part twice.
 */
export function estimateSessionKcal(
    durationMin: number | null,
    warmupMin: number,
    warmupEffort: WarmupEffort,
    athlete: Athlete | null
): number | null {
    if (durationMin === null || athlete === null) return null;
    const warmup = Math.min(Math.max(0, warmupMin), durationMin);
    const spent = athlete.weight * (WARMUP_MET[warmupEffort] * warmup + LIFTING_MET * (durationMin - warmup)) / 60;
    return Math.max(0, Math.round(spent - restingKcalPerHour(athlete) * durationMin / 60));
}

/**
 * One row per day from DAYS_BACK days ago to DAYS_AHEAD ahead, oldest first.
 *
 * Without a gym schedule nobody knows which days come next, so the days ahead
 * (and today, until it is trained) are left out instead of passing as rest.
 */
export function buildTrainingDays(input: TrainingDaysInput): TrainingDaysRow[] {
    const { now, schedule, macrocycles, activeMacrocycleId, statuses, sessions, athlete, warmupEffort, localizeName } = input;
    const hasSchedule = schedule.enabled && schedule.weekdays.length > 0;
    const startTime = hasStartTime(schedule) ? formatClock(schedule.sessionStart) : null;
    const macro = macrocycles.find((item) => item.id === activeMacrocycleId);
    const upcoming = upcomingPlanDays(macro, statuses);
    const planStart = macro ? toLocalDayKey(new Date(macro.startDate)) : null;

    const durationsOf = (deload: boolean | null) => sessions
        .filter((s) => deload === null || positionOf(macrocycles, s.mesocycleId, s.week).is_deload === deload)
        .map((s) => plausibleDuration(s.durationMin))
        .filter((minutes) => minutes !== null);
    /** A deload session is shorter, so it is compared with other deloads when there are any. */
    const usualDuration = (deload: boolean) => {
        const minutes = median(durationsOf(deload)) ?? median(durationsOf(null));
        return minutes === null ? null : Math.round(minutes);
    };

    const usualWarmup = median(sessions.map((s) => s.warmupMin).filter((minutes) => minutes !== null)) ?? DEFAULT_WARMUP_MIN;

    const sessionsByDay = new Map<string, LoggedSession[]>();
    for (const session of sessions) {
        const key = toLocalDayKey(new Date(session.date));
        sessionsByDay.set(key, [...(sessionsByDay.get(key) ?? []), session]);
    }

    const trainedRow = (date: string, done: LoggedSession[]): TrainingDaysRow => {
        // Several sessions on one day: the longest one names it.
        const main = done.reduce((best, s) => ((s.durationMin ?? 0) > (best.durationMin ?? 0) ? s : best));
        const block = findBlock(macrocycles, main.mesocycleId);
        const name = block && main.dayIndex !== null ? getSplitTemplate(block.meso).days[main.dayIndex]?.name : undefined;
        const position = positionOf(macrocycles, main.mesocycleId, main.week);
        // The status of a plan day keeps only its best attempt: a session it does not point to was a partial one.
        const isCompleted = done.some((s) => s.mesocycleId === null || statuses.some((status) =>
            status.status === 'completed'
            && status.mesocycleId === s.mesocycleId
            && status.week === String(s.week)
            && toLocalDayKey(new Date(status.completedAt)) === date));
        const known = done.filter((s) => plausibleDuration(s.durationMin) !== null);
        const duration = known.length > 0
            ? Math.round(known.reduce((sum, s) => sum + (s.durationMin ?? 0), 0))
            : usualDuration(position.is_deload);
        const warmup = known.length > 0
            ? known.reduce((sum, s) => sum + (s.warmupMin ?? DEFAULT_WARMUP_MIN), 0)
            : usualWarmup;
        return {
            date,
            is_training_day: true,
            planned_start_time: null,
            session_name: name ? localizeName(name) : null,
            ...position,
            status: isCompleted ? 'completed' : 'partial',
            estimated_duration_min: duration,
            estimated_kcal: estimateSessionKcal(duration, warmup, warmupEffort, athlete),
        };
    };

    const rows: TrainingDaysRow[] = [];
    /** Rows of days without a session of their own, placed in the season afterwards. */
    const unplaced = new Set<TrainingDaysRow>();
    const pushIdle = (date: string, status: 'rest' | 'skipped') => {
        const row: TrainingDaysRow = {
            date,
            is_training_day: status === 'skipped',
            planned_start_time: null,
            session_name: null,
            ...NO_POSITION,
            status,
            estimated_duration_min: null,
            estimated_kcal: null,
        };
        rows.push(row);
        unplaced.add(row);
    };

    let next = 0;
    for (let offset = -DAYS_BACK; offset <= DAYS_AHEAD; offset++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
        const date = toLocalDayKey(day);
        // A day off passes as rest, like any other day without a session.
        const isGymDay = hasSchedule && isGymDayOf(schedule, day);

        const done = sessionsByDay.get(date);
        if (done) {
            const row = trainedRow(date, done);
            rows.push(isGymDay ? { ...row, planned_start_time: startTime } : row);
            continue;
        }

        if (offset < 0) {
            // A gym day before the plan began was not a session missed.
            pushIdle(date, isGymDay && planStart !== null && date >= planStart ? 'skipped' : 'rest');
            continue;
        }
        if (!hasSchedule) continue;
        if (!isGymDay) {
            pushIdle(date, 'rest');
            continue;
        }

        if (offset === 0 && isTodaySkipped(schedule, now)) {
            pushIdle(date, 'skipped');
            continue;
        }

        // Past the end of the plan the athlete still trains, without a session to name.
        const planned = upcoming[next++];
        const position = planned ? positionOf(macrocycles, planned.mesocycleId, planned.week) : NO_POSITION;
        const duration = usualDuration(position.is_deload);
        const row: TrainingDaysRow = {
            date,
            is_training_day: true,
            planned_start_time: startTime,
            session_name: planned ? localizeName(planned.name) : null,
            ...position,
            status: 'planned',
            estimated_duration_min: duration,
            estimated_kcal: estimateSessionKcal(duration, usualWarmup, warmupEffort, athlete),
        };
        rows.push(row);
    }

    // A day without a session stays in the week of the last one; before any, in the week of the next.
    const placed = rows.filter((row) => !unplaced.has(row));
    return rows.map((row) => {
        if (!unplaced.has(row)) return row;
        const near = placed.filter((other) => other.date < row.date).at(-1) ?? placed.find((other) => other.date > row.date);
        if (!near) return row;
        const { block_focus, is_deload, block_week, season_week } = near;
        return { ...row, block_focus, is_deload, block_week, season_week };
    });
}
