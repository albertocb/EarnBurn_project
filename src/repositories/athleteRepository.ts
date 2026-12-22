import { desc, eq, like, or } from 'drizzle-orm';
import { db } from '../db/client';
import { athleteProfile, bodyMetrics } from '../db/schema';
import { AthleteStats, MetricEntry } from '../store/types';

export const athleteRepository = {
    getProfile: async (): Promise<AthleteStats | null> => {
        const result = await db.select().from(athleteProfile).limit(1);
        if (result.length === 0) return null;

        const p = result[0];
        return {
            name: p.name,
            age: p.age,
            height: p.height,
            weight: p.weight,
            bodyFat: p.bodyFat ?? 0,
            units: p.units === 'imperial' ? 'imperial' : 'metric',
            sex: p.sex === 'male' || p.sex === 'female' ? p.sex : null,
        };
    },

    /** The profile is a single row: created on first save, updated afterwards. */
    updateProfile: async (stats: AthleteStats) => {
        const values = {
            name: stats.name,
            age: stats.age,
            height: stats.height,
            weight: stats.weight,
            bodyFat: stats.bodyFat,
            units: stats.units,
            sex: stats.sex,
        };

        db.transaction((tx) => {
            const existing = tx.select({ id: athleteProfile.id }).from(athleteProfile).limit(1).get();
            if (existing) {
                tx.update(athleteProfile).set(values).where(eq(athleteProfile.id, existing.id)).run();
            } else {
                tx.insert(athleteProfile).values(values).run();
            }
        });
    },

    /** Newest first. */
    getHistory: async (): Promise<MetricEntry[]> => {
        const result = await db.select().from(bodyMetrics).orderBy(desc(bodyMetrics.date));
        return result.map((r) => ({
            date: r.date,
            weight: r.weight,
            bodyFat: r.bodyFat ?? 0,
        }));
    },

    /**
     * Keeps one entry per calendar day: `entry.date` is a local `YYYY-MM-DD`
     * key and replaces whatever was logged earlier that day.
     */
    saveMetricForDay: async (entry: MetricEntry) => {
        db.transaction((tx) => {
            tx.delete(bodyMetrics)
                .where(or(eq(bodyMetrics.date, entry.date), like(bodyMetrics.date, `${entry.date}T%`)))
                .run();
            tx.insert(bodyMetrics).values({
                date: entry.date,
                weight: entry.weight,
                bodyFat: entry.bodyFat,
            }).run();
        });
    },
};
