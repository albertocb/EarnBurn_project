import { getCalendarWeekCount, getSplitTemplate } from '../services/planningService';
import type { Macrocycle } from '../store/types';

/** When the athlete trains, and how long getting there takes. */
export interface GymSchedule {
    enabled: boolean;
    /** Days of the week with a session: 0 is Sunday, as in `Date.getDay()`. */
    weekdays: number[];
    /** Time the session starts, in minutes after midnight (12:30 is 750). */
    sessionStart: number;
    /** Door to gym. */
    travelMinutes: number;
    /** Packing the bag and getting changed, before leaving. */
    prepMinutes: number;
}

export const DEFAULT_GYM_SCHEDULE: GymSchedule = {
    enabled: false,
    weekdays: [1, 3, 5],
    sessionStart: 12 * 60 + 30,
    travelMinutes: 20,
    prepMinutes: 20,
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
export const SKIPPED_AFTER_MS = 3 * 60 * 60 * 1000;

/** Minutes after midnight, kept within one day. */
function wrap(minutes: number): number {
    return ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** The time to leave and the time to start getting ready, in minutes after midnight. */
export function reminderTimes(schedule: Pick<GymSchedule, 'sessionStart' | 'travelMinutes' | 'prepMinutes'>) {
    const leave = schedule.sessionStart - schedule.travelMinutes;
    return { prepare: wrap(leave - schedule.prepMinutes), leave: wrap(leave) };
}

/** "11:50". */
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

/**
 * The reminders for the next `days` days, from `now`. Each gym day takes the
 * next session of the plan, so a missed day moves its session to the next
 * one. A day already trained, and reminders whose time has gone, are left out.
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
    if (!schedule.enabled || schedule.weekdays.length === 0) return [];

    const times = reminderTimes(schedule);
    // Getting ready before midnight for a session after it: the reminder falls the day before.
    const prepareDayBefore = times.prepare > times.leave;
    const leaveDayBefore = times.leave > wrap(schedule.sessionStart);

    const reminders: PlannedReminder[] = [];
    let next = 0;
    for (let offset = 0; offset < days; offset++) {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
        if (!schedule.weekdays.includes(day.getDay())) continue;
        if (offset === 0 && trainedToday) continue;
        // Hours after today's start with nothing logged: the session was skipped and its
        // place in the plan goes to the next gym day.
        const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, schedule.sessionStart);
        if (offset === 0 && now.getTime() - start.getTime() > SKIPPED_AFTER_MS) continue;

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
