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
                sets: sessionRows
                    .sort((a, b) => a.setOrder - b.setOrder)
                    .map((row) => ({ weight: row.weight, reps: row.reps })),
            }));
    }
    return result;
}
