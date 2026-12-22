import { create } from 'zustand';
import { athleteRepository } from '../repositories/athleteRepository';
import { toLocalDayKey } from '../utils/date';
import { useSettingsStore } from './settingsStore';
import { useSharedBodyStore } from './sharedBodyStore';
import { AthleteStats, MetricEntry } from './types';

interface UserState {
    profile: AthleteStats;
    /** Body metrics, newest first, one entry per day. */
    history: MetricEntry[];
    /** Whether the saved profile was read; until then the example one shows. */
    isLoaded: boolean;
    init: () => Promise<void>;
    /** Saves the profile. A change of weight or body fat is also logged as today's metric. */
    updateProfile: (updates: Partial<AthleteStats>) => Promise<void>;
    /** Brings in values measured in other apps: they are saved, and not shared again. */
    applySharedBody: (changes: Partial<Pick<AthleteStats, 'weight' | 'bodyFat'>>, entries: MetricEntry[]) => Promise<void>;
    reset: () => void;
}

/** Example values, until the athlete saves their own. */
export const DEFAULT_PROFILE: AthleteStats = {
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
    isLoaded: false,

    init: async () => {
        try {
            const profile = await athleteRepository.getProfile();
            const history = await athleteRepository.getHistory();
            set({ profile: profile || DEFAULT_PROFILE, history, isLoaded: true });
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

        if (bodyChanged && useSettingsStore.getState().shareBody) {
            const at = new Date().toISOString();
            useSharedBodyStore.getState().addPending({
                ...(next.weight !== previous.weight && { weight: { at, value: next.weight } }),
                ...(next.bodyFat !== previous.bodyFat && { bodyFat: { at, value: next.bodyFat } }),
            });
        }

        try {
            await athleteRepository.updateProfile(next);
            if (bodyChanged) await athleteRepository.saveMetricForDay(metric);
        } catch (e) {
            console.error('Failed to save profile', e);
            await get().init();
        }
    },

    applySharedBody: async (changes, entries) => {
        const profileChanged = Object.keys(changes).length > 0;
        if (!profileChanged && entries.length === 0) return;

        const next = { ...get().profile, ...changes };
        const days = new Set(entries.map((entry) => entry.date));
        set((state) => ({
            profile: profileChanged ? next : state.profile,
            history: [...entries, ...state.history.filter((entry) => !days.has(entry.date.slice(0, 10)))]
                .sort((a, b) => b.date.localeCompare(a.date)),
        }));

        try {
            if (profileChanged) await athleteRepository.updateProfile(next);
            for (const entry of entries) await athleteRepository.saveMetricForDay(entry);
        } catch (e) {
            console.error('Failed to save the shared weight', e);
            await get().init();
        }
    },

    reset: () => {
        useSharedBodyStore.getState().clearPending();
        set({ profile: DEFAULT_PROFILE, history: [] });
    },
}));
