import { getCalendarWeekCount, getSplitTemplate } from '../services/planningService';
import type { Macrocycle } from '../store/types';
import { toLocalDayKey } from '../utils/date';
import { isDayOff } from './daysOff';

/** When the athlete trains, and how long getting there takes. */
export interface GymSchedule {
    enabled: boolean;
    /** Days of the week with a session: 0 is Sunday, as in `Date.getDay()`. */
    weekdays: number[];
    /** The athlete picked those days, so they count even with the reminders off. */
    daysChosen: boolean;
    /** Time the session starts, in minutes after midnight (10:00 is 600). */
    sessionStart: number;
    /** Door to gym. */
    travelMinutes: number;
    /** Packing the bag and getting changed, before leaving. */
    prepMinutes: number;
    /** The day the athlete said they would not train (`YYYY-MM-DD`). Only today's matters. */
    skippedDay: string | null;
    /** Days marked ahead of time as not training (`YYYY-MM-DD`, sorted). */
    daysOff: string[];
}

/** A start time nobody has chosen yet: shown as 00:00, and nothing is planned around it. */
export const NO_START_TIME = 0;

export const DEFAULT_GYM_SCHEDULE: GymSchedule = {
    enabled: false,
    weekdays: [1, 3, 5],
    daysChosen: false,
    sessionStart: NO_START_TIME,
    travelMinutes: 15,
    prepMinutes: 15,
    skippedDay: null,
    daysOff: [],
};

export type ReminderKind = 'prepare' | 'leave';

export interface PlannedReminder {
    /** Stable for a day and kind, so rescheduling replaces rather than duplicates. */
    id: string;
    kind: ReminderKind;
    at: Date;
    /** Session the athlete is going to, as the plan names it ("Push B"); null past the end of the plan. */
    dayName: string | null;
}

const MINUTES_PER_DAY = 24 * 60;
/** Hours after the start with nothing logged, the day counts as skipped. */
const SKIPPED_AFTER_MS = 3 * 60 * 60 * 1000;

/** Minutes after midnight, kept within one day. */
function wrap(minutes: number): number {
    return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** Whether a session falls on that day: one of the chosen weekdays, and not marked as a day off. */
export function isGymDay(schedule: Pick<GymSchedule, 'weekdays' | 'daysOff'>, date: Date): boolean {
    return schedule.weekdays.includes(date.getDay()) && !isDayOff(schedule.daysOff, date);
}

/** Whether the athlete has said at what time they train. */
export function hasStartTime(schedule: Pick<GymSchedule, 'sessionStart'>): boolean {
    return schedule.sessionStart !== NO_START_TIME;
}

/** The time to leave and the time to start getting ready, in minutes after midnight. */
export function reminderTimes(schedule: Pick<GymSchedule, 'sessionStart' | 'travelMinutes' | 'prepMinutes'>) {
    const leave = schedule.sessionStart - schedule.travelMinutes;
    return { prepare: wrap(leave - schedule.prepMinutes), leave: wrap(leave) };
}

/** "09:30". */
export function formatClock(minutes: number): string {
    const m = wrap(Math.round(minutes));
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Shape of a day's logged status that matters here. */
export interface LoggedDay {
    mesocycleId: string;
    week: string;
    dayId: string;
    completedAt: string;
}

/** A session of the plan and where it falls. */
export interface PlanDay {
    /** As the plan names it ("Push B"). */
    name: string;
    mesocycleId: string;
    /** 1-based calendar week inside the mesocycle. */
    week: number;
}

/**
 * The sessions of the plan still to do, in order: block by block, week by
 * week, day by day. A day counts as done once anything was logged for it.
 */
export function upcomingPlanDays(macro: Macrocycle | undefined, logged: LoggedDay[]): PlanDay[] {
    if (!macro) return [];
    const done = new Set(logged.map((day) => `${day.mesocycleId}|${day.week}|${day.dayId}`));
    const pending: PlanDay[] = [];
    for (const meso of macro.mesocycles) {
        const split = getSplitTemplate(meso);
        const weeks = getCalendarWeekCount(meso.weeks);
        for (let week = 1; week <= weeks; week++) {
            for (const day of split.days) {
                if (!done.has(`${meso.id}|${week}|day-${day.dayIndex + 1}`)) {
                    pending.push({ name: day.name, mesocycleId: meso.id, week });
                }
            }
        }
    }
    return pending;
}

/** The names of the sessions still to do, in order. */
export function upcomingSessions(macro: Macrocycle | undefined, logged: LoggedDay[]): string[] {
    return upcomingPlanDays(macro, logged).map((day) => day.name);
}

function localDayKey(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Whether a session was logged on the same calendar day as `now`. */
export function trainedOn(now: Date, logged: LoggedDay[]): boolean {
    const today = localDayKey(now);
    return logged.some((day) => localDayKey(new Date(day.completedAt)) === today);
}

/** Hours after today's start: whoever has not trained by now is not going. */
function isTooLate(schedule: GymSchedule, now: Date): boolean {
    if (!hasStartTime(schedule)) return false;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, schedule.sessionStart);
    return now.getTime() - start.getTime() > SKIPPED_AFTER_MS;
}

/** Whether today's session was given up: the athlete said so, or it is too late for it. */
export function isTodaySkipped(schedule: GymSchedule, now: Date): boolean {
    return schedule.skippedDay === toLocalDayKey(now) || isTooLate(schedule, now);
}

export interface TodaySession {
    /** As the plan names it; null past the end of the plan. */
    dayName: string | null;
    /** The athlete said they are not going. */
    skipped: boolean;
    /** The gym day that takes the session when it is skipped. */
    nextGymDay: Date;
}

/**
 * Today's session while the athlete can still decide about it: null on other
 * days, on days off, once trained, and when it is too late to go.
 */
export function todaySession(input: {
    schedule: GymSchedule;
    now: Date;
    upcoming: string[];
    trainedToday: boolean;
}): TodaySession | null {
    const { schedule, now, upcoming, trainedToday } = input;
    if (!schedule.enabled || !isGymDay(schedule, now)) return null;
    if (trainedToday || isTooLate(schedule, now)) return null;

    const dayFromToday = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    let offset = 1;
    while (!isGymDay(schedule, dayFromToday(offset))) offset++;
    return {
        dayName: upcoming[0] ?? null,
        skipped: isTodaySkipped(schedule, now),
        nextGymDay: dayFromToday(offset),
    };
}

/**
 * The reminders for the next `days` days, from `now`. Each gym day takes the
 * next session of the plan, so a missed day moves its session to the next
 * one, and so does a day off. A day already trained, and reminders whose time has gone, are left out.
 * Times are local: a day is built from its date, so a clock change in between
 * does not move a reminder.
 */
export function planReminders(input: {
    schedule: GymSchedule;
    now: Date;
    upcoming: string[];
    trainedToday: boolean;
    days?: number;
}): PlannedReminder[] {
    const { schedule, now, upcoming, trainedToday, days = 14 } = input;
    if (!schedule.enabled || !hasStartTime(schedule) || schedule.weekdays.length === 0) return [];

    const times = reminderTimes(schedule);
    // Getting ready before midnight for a session after it: the reminder falls the day before.
    const prepareDayBefore = times.prepare > times.leave;
    const leaveDayBefore = times.leave > wrap(schedule.sessionStart);

    const reminders: PlannedReminder[] = [];
    let next = 0;
    for (let offset = 0; offset < days; offset++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
        if (!isGymDay(schedule, day)) continue;
        if (offset === 0 && trainedToday) continue;
        // A skipped session gives its place in the plan to the next gym day.
        if (offset === 0 && isTodaySkipped(schedule, now)) continue;

        const dayName = upcoming[next] ?? null;
        const at = (minutes: number, dayBefore: boolean) =>
            new Date(day.getFullYear(), day.getMonth(), day.getDate() - (dayBefore ? 1 : 0), 0, minutes);
        const candidates: [ReminderKind, Date][] = [
            ['prepare', at(times.prepare, prepareDayBefore)],
            ['leave', at(times.leave, leaveDayBefore)],
        ];
        const key = localDayKey(day);
        const future = candidates.filter(([, when]) => when.getTime() > now.getTime());
        for (const [kind, when] of future) {
            reminders.push({ id: `gym-${kind}-${key}`, kind, at: when, dayName });
        }
        // Today's session keeps its place while the athlete may still be at the gym,
        // even once both reminders have passed.
        next++;
    }
    return reminders;
}
