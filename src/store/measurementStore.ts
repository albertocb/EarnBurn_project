import { create } from 'zustand';
import { measurementRepository } from '../repositories/measurementRepository';
import { MeasurementEntry, MeasurementPlace } from '../training/measurements';

interface MeasurementState {
    /** False until the first load from SQLite has finished. */
    isLoaded: boolean;
    /** Everything measured, oldest first. */
    entries: MeasurementEntry[];
    init: () => Promise<void>;
    /** Saves one local day; null removes a value. Rejects when the write fails. */
    saveDay: (date: string, values: Partial<Record<MeasurementPlace, number | null>>) => Promise<void>;
    reset: () => void;
}

export const useMeasurementStore = create<MeasurementState>((set, get) => ({
    isLoaded: false,
    entries: [],

    init: async () => {
        try {
            set({ entries: await measurementRepository.getAll(), isLoaded: true });
        } catch (e) {
            console.error('Failed to load the measurements', e);
        }
    },

    saveDay: async (date, values) => {
        await measurementRepository.saveDay(date, values);
        await get().init();
    },

    reset: () => set({ entries: [] }),
}));
