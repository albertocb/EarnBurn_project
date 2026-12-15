import { MetricEntry } from '../store/types';
import { isAssistedExerciseName, isBodyweightExerciseName } from '../training/bodyweight';
import { parseLocalDay, startOfWeekKey } from '../utils/date';

export interface OneRepMax {
    exerciseName: string;
    /** Estimated 1RM, or on an assisted machine the least assistance used. */
    weight: number;
    date: string;
    estimated: boolean;
    /** Only on assisted machines: the reps done with that assistance. */
    assistedReps?: number;
}

export interface VolumeStat {
    /** Monday of the week, as a local `YYYY-MM-DD` key. */
    date: string;
    /** Tonnage: weight × reps summed over the week. */
    volume: number;
}

export interface BodyCompStat {
    date: string;
    weight: number;
    leanMass: number;
    fatMass: number;
    bodyFat: number;
}

export interface MetricChange {
    /** Latest value minus the baseline. */
    delta: number;
    latest: number;
    baseline: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const AnalyticsService = {
    /**
     * Estimated 1RM with the Epley formula: weight × (1 + reps / 30).
     * A set without a full rep is not a lift, so it estimates nothing.
     */
    calculate1RM: (weight: number, reps: number): number => {
        if (reps < 1) return 0;
        if (reps === 1) return weight;
        return Math.round(weight * (1 + reps / 30));
    },

    /**
     * Best estimated 1RM per exercise, most recent record first. Bodyweight
     * exercises are left out: their logged weight is only the extra load, so
     * an estimate from it (a "6 kg" pull-up) would not be a 1RM. On an assisted
     * machine the weight is help, so the record is the least of it, and at the
     * same assistance the most reps. Holds are left out too: a 20-s hold is not
     * a single rep. So are the mini-sets of a MyoReps set, done tired a few
     * seconds after the activation: its activation stands for the set.
     */
    getPRs: (sets: { exerciseName: string; weight: number; reps: number; date: string; holdSeconds?: number | null; setKind?: string | null }[]): OneRepMax[] => {
        const prs: Record<string, OneRepMax> = {};

        sets.forEach((set) => {
            if (isBodyweightExerciseName(set.exerciseName) || set.holdSeconds != null || set.setKind === 'myo-mini') return;

            if (isAssistedExerciseName(set.exerciseName)) {
                if (set.reps < 1) return;
                const best = prs[set.exerciseName];
                const better =
                    !best ||
                    set.weight < best.weight ||
                    (set.weight === best.weight && set.reps > (best.assistedReps ?? 0));
                if (better) {
                    prs[set.exerciseName] = {
                        exerciseName: set.exerciseName,
                        weight: set.weight,
                        date: set.date,
                        estimated: false,
                        assistedReps: set.reps,
                    };
                }
                return;
            }

            const e1rm = AnalyticsService.calculate1RM(set.weight, set.reps);
            if (e1rm <= 0) return;

            if (!prs[set.exerciseName] || e1rm > prs[set.exerciseName].weight) {
                prs[set.exerciseName] = {
                    exerciseName: set.exerciseName,
                    weight: e1rm,
                    date: set.date,
                    estimated: set.reps > 1,
                };
            }
        });

        return Object.values(prs).sort((a, b) => b.date.localeCompare(a.date));
    },

    /** Lean and fat mass for every body-metric entry, oldest first. */
    getBodyCompTrends: (history: MetricEntry[]): BodyCompStat[] => {
        return [...history]
            .sort((a, b) => parseLocalDay(a.date).getTime() - parseLocalDay(b.date).getTime())
            .map((entry) => {
                const fatMass = entry.bodyFat ? entry.weight * (entry.bodyFat / 100) : 0;
                const leanMass = entry.weight - fatMass;
                return {
                    date: entry.date,
                    weight: entry.weight,
                    bodyFat: entry.bodyFat,
                    fatMass: parseFloat(fatMass.toFixed(1)),
                    leanMass: parseFloat(leanMass.toFixed(1)),
                };
            });
    },

    /**
     * Change of a metric over the last `days`. The baseline is the last entry
     * recorded on or before the start of that window, or failing that the
     * first entry inside it. Needs two entries to say anything.
     */
    getChange: (points: { date: string; value: number }[], days = 30): MetricChange | null => {
        const sorted = [...points].sort(
            (a, b) => parseLocalDay(a.date).getTime() - parseLocalDay(b.date).getTime()
        );
        if (sorted.length < 2) return null;

        const latest = sorted[sorted.length - 1];
        const windowStart = parseLocalDay(latest.date).getTime() - days * DAY_MS;
        const earlier = sorted.slice(0, -1);
        const beforeWindow = earlier.filter((point) => parseLocalDay(point.date).getTime() <= windowStart);
        const baseline = beforeWindow.length > 0 ? beforeWindow[beforeWindow.length - 1] : earlier[0];

        return {
            delta: parseFloat((latest.value - baseline.value).toFixed(1)),
            latest: latest.value,
            baseline: baseline.value,
        };
    },

    /**
     * Tonnage per calendar week (Monday to Sunday, device time zone), oldest first.
     * An assisted machine's weight is help, not load, so it adds nothing; nor
     * does a hold, whose weight is never lifted. Mini-sets of MyoReps count:
     * their reps are lifted like any other.
     */
    getWeeklyVolume: (sets: { date: string; weight: number; reps: number; exerciseName?: string; holdSeconds?: number | null }[]): VolumeStat[] => {
        const weekly: Record<string, number> = {};

        sets.forEach((set) => {
            if (set.holdSeconds != null) return;
            const weekStart = startOfWeekKey(new Date(set.date));
            const load = set.exerciseName && isAssistedExerciseName(set.exerciseName) ? 0 : set.weight;
            weekly[weekStart] = (weekly[weekStart] ?? 0) + load * set.reps;
        });

        return Object.entries(weekly)
            .map(([date, volume]) => ({ date, volume }))
            .sort((a, b) => a.date.localeCompare(b.date));
    },
};
