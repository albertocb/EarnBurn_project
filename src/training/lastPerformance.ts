import type { SetKind } from './myoReps';

export interface LoggedSetRow {
    exerciseName: string;
    sessionId: string;
    /** ISO timestamp of the session. */
    date: string;
    setOrder: number;
    weight: number;
    reps: number;
    /** Seconds of each contraction of a hold (src/training/holds.ts); null for a set of reps. */
    holdSeconds?: number | null;
    /** Part of a MyoReps set (src/training/myoReps.ts); null for a straight set or a hold. */
    setKind?: string | null;
}

export interface PerformedSet {
    weight: number;
    /** Reps, or the contractions of a hold; on a MyoReps set, the activation's. */
    reps: number;
    /** Only on holds: the seconds of each contraction. */
    seconds?: number;
    /** Only on MyoReps sets: the reps of each mini-set after the activation, possibly none. */
    minis?: number[];
}

export interface LastPerformance {
    date: string;
    sets: PerformedSet[];
}

/** For each exercise, its sessions newest first (at most `limit`), each with its sets in order. */
export function pickRecentPerformances(rows: LoggedSetRow[], limit: number): Record<string, LastPerformance[]> {
    const sessions = new Map<string, Map<string, LastPerformance & { rows: LoggedSetRow[] }>>();
    for (const row of rows) {
        let byExercise = sessions.get(row.exerciseName);
        if (!byExercise) sessions.set(row.exerciseName, (byExercise = new Map()));
        let session = byExercise.get(row.sessionId);
        if (!session) byExercise.set(row.sessionId, (session = { date: row.date, sets: [], rows: [] }));
        session.rows.push(row);
    }

    const result: Record<string, LastPerformance[]> = {};
    for (const [exerciseName, byExercise] of sessions) {
        result[exerciseName] = [...byExercise.values()]
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
            .slice(0, limit)
            .map(({ date, rows: sessionRows }) => ({
                date,
                sets: toPerformedSets(sessionRows.sort((a, b) => a.setOrder - b.setOrder)),
            }));
    }
    return result;
}

const MYO_ACTIVATION: SetKind = 'myo-activation';
const MYO_MINI: SetKind = 'myo-mini';

/**
 * One session's rows of an exercise, in order, as sets: the mini-sets of a
 * MyoReps set fold into its activation, so positions count whole sets.
 */
function toPerformedSets(rows: LoggedSetRow[]): PerformedSet[] {
    const sets: PerformedSet[] = [];
    for (const row of rows) {
        const previous = sets[sets.length - 1];
        if (row.setKind === MYO_MINI && previous?.minis) {
            previous.minis.push(row.reps);
            continue;
        }
        if (row.holdSeconds != null) sets.push({ weight: row.weight, reps: row.reps, seconds: row.holdSeconds });
        else if (row.setKind === MYO_ACTIVATION) sets.push({ weight: row.weight, reps: row.reps, minis: [] });
        // A mini-set without its activation is read as a set of its own.
        else sets.push({ weight: row.weight, reps: row.reps });
    }
    return sets;
}
