import type { Macrocycle } from '../store/types';
import { getCalendarWeekCount } from '../services/planningService';
import { isDayOff } from './daysOff';
import { GymSchedule, isGymDay, isTodaySkipped, LoggedDay, trainedOn } from './gymReminders';
import { completedDays, DayDone, sessionsPerWeekOf } from './season';

/**
 * When each block of a season will end, if the athlete keeps training as
 * planned. Informative only: the plan advances by sessions done, never by
 * date. Nothing is stored; it is worked out again from today every time, so a
 * missed session moves the dates later.
 */

export interface EndEstimate {
    /** Day of the last session, by block id. Blocks already done are not listed. */
    blocks: Record<string, Date>;
    /** Day of the season's last session; null once every block is done. */
    season: Date | null;
    /** False when the athlete has not said which days they train and the sessions are spread evenly over the week. */
    fromSchedule: boolean;
}

export function estimateEndDates(
    macro: Pick<Macrocycle, 'mesocycles'>,
    statuses: (DayDone & LoggedDay)[],
    schedule: GymSchedule,
    now: Date
): EndEstimate {
    // Turning the reminders on also vouches for the days.
    const fromSchedule = (schedule.enabled || schedule.daysChosen) && schedule.weekdays.length > 0;
    const dayFromToday = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);

    // Today still counts while it has no session logged and was not given up.
    // Without reminders nobody is asked about today, and the start time may never have been set.
    const todayTaken = trainedOn(now, statuses) || (schedule.enabled && isTodaySkipped(schedule, now));
    let offset = todayTaken ? 0 : -1;

    /** The day of the next `count`th gym day after the last one handed out. */
    const takeGymDays = (count: number) => {
        let left = count;
        while (left > 0) {
            offset++;
            if (isGymDay(schedule, dayFromToday(offset))) left--;
        }
        return dayFromToday(offset);
    };

    /** The day `count` days from today, passing over the days off. Today counts if it was already used. */
    const dayPassingDaysOff = (count: number) => {
        let day = -1;
        for (let left = count + 1; left > 0;) {
            day++;
            if ((day === 0 && todayTaken) || !isDayOff(schedule.daysOff, dayFromToday(day))) left--;
        }
        return dayFromToday(day);
    };

    /** Without a schedule: a block's sessions a week, evenly. */
    let days = todayTaken ? 1 : 0;
    const spreadOver = (count: number, perWeek: number) => {
        days += (count * 7) / perWeek;
        return dayPassingDaysOff(Math.ceil(days - 1e-9) - 1);
    };

    const result: EndEstimate = { blocks: {}, season: null, fromSchedule };
    for (const meso of macro.mesocycles) {
        const perWeek = sessionsPerWeekOf(meso);
        let remaining = 0;
        for (let week = 1; week <= getCalendarWeekCount(meso.weeks); week++) {
            remaining += Math.max(0, perWeek - completedDays(statuses, meso.id, week));
        }
        if (remaining === 0) continue;

        const end = fromSchedule ? takeGymDays(remaining) : spreadOver(remaining, perWeek);
        result.blocks[meso.id] = end;
        result.season = end;
    }
    return result;
}
