import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceLanguage, Language } from '../i18n';
import { persistStorage } from './storage';

interface SettingsState {
    /** Language of the interface; the phone's language until the user picks one. */
    language: Language;
    setLanguage: (language: Language) => void;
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
        }),
        {
            name: 'earnburn.settings',
            storage: persistStorage,
            partialize: (state) => ({ language: state.language }),
        }
    )
);
