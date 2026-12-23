import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { bodyMeasurements } from '../db/schema';
import { MeasurementEntry, MeasurementPlace } from '../training/measurements';

export const measurementRepository = {
    /** Everything measured, oldest first. */
    getAll: async (): Promise<MeasurementEntry[]> => {
        const rows = await db.select().from(bodyMeasurements).orderBy(asc(bodyMeasurements.date));
        return rows.map((row) => ({ ...row, place: row.place as MeasurementPlace }));
    },

    /** Saves the places given for one local day: a value replaces that day's, null removes it. */
    saveDay: async (date: string, values: Partial<Record<MeasurementPlace, number | null>>) => {
        db.transaction((tx) => {
            for (const [place, valueCm] of Object.entries(values)) {
                if (valueCm === null) {
                    tx.delete(bodyMeasurements)
                        .where(and(eq(bodyMeasurements.date, date), eq(bodyMeasurements.place, place)))
                        .run();
                } else {
                    tx.insert(bodyMeasurements)
                        .values({ date, place, valueCm })
                        .onConflictDoUpdate({
                            target: [bodyMeasurements.date, bodyMeasurements.place],
                            set: { valueCm },
                        })
                        .run();
                }
            }
        });
    },
};
