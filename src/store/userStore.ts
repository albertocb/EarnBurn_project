import { create } from 'zustand';
import { athleteRepository } from '../repositories/athleteRepository';
import { toLocalDayKey } from '../utils/date';
import { AthleteStats, MetricEntry } from './types';

interface UserState {
    profile: AthleteStats;
    /** Body metrics, newest first, one entry per day. */
    history: MetricEntry[];
    init: () => Promise<void>;
    /** Saves the profile. A change of weight or body fat is also logged as today's metric. */
    updateProfile: (updates: Partial<AthleteStats>) => Promise<void>;
    reset: () => void;
}

const DEFAULT_PROFILE: AthleteStats = {
    name: 'Campeón',
    age: 25,
    height: 175,
    weight: 75,
    bodyFat: 15,
    units: 'metric',
    sex: null,
};

export const useUserStore = create<UserState>((set, get) => ({
    profile: DEFAULT_PROFILE,
    history: [],

    init: async () => {
        try {
            const profile = await athleteRepository.getProfile();
            const history = await athleteRepository.getHistory();
            set({ profile: profile || DEFAULT_PROFILE, history });
        } catch (e) {
            console.error('Failed to init user store', e);
        }
    },

    updateProfile: async (updates) => {
        const previous = get().profile;
        const next = { ...previous, ...updates };
        const bodyChanged = next.weight !== previous.weight || next.bodyFat !== previous.bodyFat;
        const metric: MetricEntry = {
            date: toLocalDayKey(new Date()),
            weight: next.weight,
            bodyFat: next.bodyFat,
        };

        set((state) => ({
            profile: next,
            history: bodyChanged
                ? [metric, ...state.history.filter((entry) => !entry.date.startsWith(metric.date))]
                : state.history,
        }));

        try {
            await athleteRepository.updateProfile(next);
            if (bodyChanged) await athleteRepository.saveMetricForDay(metric);
        } catch (e) {
            console.error('Failed to save profile', e);
            await get().init();
        }
    },

    reset: () => {
        set({ profile: DEFAULT_PROFILE, history: [] });
    },
}));
