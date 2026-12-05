export interface LoggedSetRow {
    exerciseName: string;
    sessionId: string;
    /** ISO timestamp of the session. */
    date: string;
    setOrder: number;
    weight: number;
    reps: number;
}

export interface PerformedSet {
    weight: number;
    reps: number;
}

export interface LastPerformance {
    date: string;
    sets: PerformedSet[];
}

/** For each exercise, the sets of the most recent session that included it. */
export function pickLastPerformance(rows: LoggedSetRow[]): Record<string, LastPerformance> {
    const latest = new Map<string, { sessionId: string; date: string }>();
    for (const row of rows) {
        const current = latest.get(row.exerciseName);
        if (!current || row.date > current.date) {
            latest.set(row.exerciseName, { sessionId: row.sessionId, date: row.date });
        }
    }

    const result: Record<string, LastPerformance> = {};
    for (const [exerciseName, { sessionId, date }] of latest) {
        const sets = rows
            .filter((row) => row.exerciseName === exerciseName && row.sessionId === sessionId)
            .sort((a, b) => a.setOrder - b.setOrder)
            .map((row) => ({ weight: row.weight, reps: row.reps }));
        result[exerciseName] = { date, sets };
    }
    return result;
}
