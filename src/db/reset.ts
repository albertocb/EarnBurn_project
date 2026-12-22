import { db } from './client';
import {
    athleteProfile,
    bodyMeasurements,
    bodyMetrics,
    discomfortReports,
    macrocycles,
    mesocycles,
    microcycles,
    plannedExercises,
    plannedSessions,
    plannedSetSchemes,
    setEntries,
    skippedExercises,
    workoutDayStatus,
    workoutSessions
} from './schema';

/** Empties every table. Throws if anything fails; nothing is deleted in that case. */
export const resetDatabase = async () => {
    db.transaction((tx) => {
        // Children before parents, so the order holds with foreign keys on.
        tx.delete(setEntries).run();
        tx.delete(discomfortReports).run();
        tx.delete(skippedExercises).run();
        tx.delete(workoutSessions).run();
        tx.delete(workoutDayStatus).run();

        tx.delete(plannedSetSchemes).run();
        tx.delete(plannedExercises).run();
        tx.delete(plannedSessions).run();

        tx.delete(microcycles).run();
        tx.delete(mesocycles).run();
        tx.delete(macrocycles).run();

        tx.delete(bodyMeasurements).run();
        tx.delete(bodyMetrics).run();
        tx.delete(athleteProfile).run();
    });
};
