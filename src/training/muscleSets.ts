import { exercises } from '../data/exercises';
import { parseLocalDay, startOfWeekKey, toLocalDayKey } from '../utils/date';
import { STRAIGHT_SETS_PER_MYO_SET } from './myoReps';

/** Muscles grouped the way a tape sees them. */
export type MuscleGroup =
    | 'shoulders' | 'chest' | 'back' | 'biceps' | 'triceps'
    | 'forearms' | 'glutes' | 'quads' | 'hamstrings' | 'calves';

/** The catalog's muscles, by group. The core, the traps and the hip flexors are under no tape. */
const GROUP_OF: Record<string, MuscleGroup> = {
    'Shoulders': 'shoulders',
    'Front Delts': 'shoulders',
    'Side Delts': 'shoulders',
    'Rear Delts': 'shoulders',
    'Chest': 'chest',
    'Upper Chest': 'chest',
    'Lower Chest': 'chest',
    'Lats': 'back',
    'Upper Back': 'back',
    'Biceps': 'biceps',
    'Brachialis': 'biceps',
    'Triceps': 'triceps',
    'Forearms': 'forearms',
    'Glutes': 'glutes',
    'Quadriceps': 'quads',
    'Hamstrings': 'hamstrings',
    'Calves': 'calves',
};

/** A set counts in full for the muscle the exercise is for, and half for those that help. */
const HELPER_SHARE = 0.5;

/** The share of a set each group gets, by exercise. The catalog names the main muscle first. */
const SHARES = new Map(
    exercises
        // Cardio is not counted in sets.
        .filter((exercise) => exercise.pattern !== 'Cardio')
        .map((exercise) => {
            const shares: Partial<Record<MuscleGroup, number>> = {};
            exercise.primaryMuscles.forEach((muscle, index) => {
                const group = GROUP_OF[muscle];
                // Two muscles of one group in an exercise are still one set for it.
                if (group) shares[group] = Math.max(shares[group] ?? 0, index === 0 ? 1 : HELPER_SHARE);
            });
            return [exercise.name, shares] as const;
        })
);

export interface LoggedSet {
    exerciseName: string;
    /** ISO timestamp of the session. */
    date: string;
    setKind?: string | null;
}

/** What one logged row adds to a group. A MyoReps set counts on its activation, for the straight sets it replaces. */
function setsFor(set: LoggedSet, group: MuscleGroup): number {
    if (set.setKind === 'myo-mini') return 0;
    const share = SHARES.get(set.exerciseName)?.[group] ?? 0;
    return set.setKind === 'myo-activation' ? share * STRAIGHT_SETS_PER_MYO_SET : share;
}

export interface WeekSets {
    /** Monday of the week, `YYYY-MM-DD`. */
    week: string;
    sets: number;
}

/** Sets of a group in every calendar week from `from` to `to` (local days), empty weeks included. */
export function weeklySets(log: LoggedSet[], group: MuscleGroup, from: string, to: string): WeekSets[] {
    const totals = new Map<string, number>();
    for (const set of log) {
        const sets = setsFor(set, group);
        if (sets === 0) continue;
        const week = startOfWeekKey(new Date(set.date));
        totals.set(week, (totals.get(week) ?? 0) + sets);
    }

    const weeks: WeekSets[] = [];
    const last = startOfWeekKey(parseLocalDay(to));
    let week = startOfWeekKey(parseLocalDay(from));
    while (week <= last) {
        weeks.push({ week, sets: totals.get(week) ?? 0 });
        const monday = parseLocalDay(week);
        week = toLocalDayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7));
    }
    return weeks;
}

/**
 * Sets a week of a group between two measurements: what was trained from the
 * day of the first up to, not including, the day of the second. Null when
 * they are less than a week apart, too short for a weekly figure.
 */
export function averageWeeklySets(log: LoggedSet[], group: MuscleGroup, from: string, to: string): number | null {
    const days = Math.round((parseLocalDay(to).getTime() - parseLocalDay(from).getTime()) / 86_400_000);
    if (days < 7) return null;
    let total = 0;
    for (const set of log) {
        const day = toLocalDayKey(new Date(set.date));
        if (day >= from && day < to) total += setsFor(set, group);
    }
    return Math.round((total / (days / 7)) * 10) / 10;
}
