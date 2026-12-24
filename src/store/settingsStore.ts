import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceLanguage, Language } from '../i18n';
import type { WarmupEffort } from '../training/trainingDays';
import { persistStorage } from './storage';

interface SettingsState {
    /** Language of the interface; the phone's language until the user picks one. */
    language: Language;
    setLanguage: (language: Language) => void;
    /** Whether Pollo y Arroz can read the training days, on this phone. Off until the athlete turns it on. */
    shareTraining: boolean;
    setShareTraining: (shareTraining: boolean) => void;
    /** Whether weight and body fat go through Health Connect. Off until the athlete turns it on. */
    shareBody: boolean;
    setShareBody: (shareBody: boolean) => void;
    /** For the energy estimate of the training days. */
    warmupEffort: WarmupEffort;
    setWarmupEffort: (warmupEffort: WarmupEffort) => void;
    /** Whether to notify when it is time to take the measurements again. */
    measureReminder: boolean;
    setMeasureReminder: (measureReminder: boolean) => void;
    /** Whether a workout left open is asked about, and paused without an answer. */
    sessionCheck: boolean;
    setSessionCheck: (sessionCheck: boolean) => void;
}

/**
 * Preferences of this device. They are kept apart from the database, so
 * resetting the data does not change the language.
 */
export const useSettingsStore = create<SettingsState>()(
    persist(
        (set) => ({
            language: deviceLanguage(),
            setLanguage: (language) => set({ language }),
            shareTraining: false,
            setShareTraining: (shareTraining) => set({ shareTraining }),
            shareBody: false,
            setShareBody: (shareBody) => set({ shareBody }),
            warmupEffort: 'moderate',
            setWarmupEffort: (warmupEffort) => set({ warmupEffort }),
            measureReminder: false,
            setMeasureReminder: (measureReminder) => set({ measureReminder }),
            sessionCheck: true,
            setSessionCheck: (sessionCheck) => set({ sessionCheck }),
        }),
        {
            name: 'earnburn.settings',
            storage: persistStorage,
            partialize: ({ language, shareTraining, shareBody, warmupEffort, measureReminder, sessionCheck }) => ({
                language,
                shareTraining,
                shareBody,
                warmupEffort,
                measureReminder,
                sessionCheck,
            }),
        }
    )
);
