import { useCallback } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import { Language, MessageKey, Params, PluralKey, translate, translatePlural } from './index';

/** Texts in the language chosen in settings; the screen re-renders when it changes. */
export function useT(): {
    t: (key: MessageKey, params?: Params) => string;
    tp: (key: PluralKey, count: number, params?: Params) => string;
    language: Language;
} {
    const language = useSettingsStore((state) => state.language);
    const t = useCallback((key: MessageKey, params?: Params) => translate(language, key, params), [language]);
    const tp = useCallback(
        (key: PluralKey, count: number, params?: Params) => translatePlural(language, key, count, params),
        [language]
    );
    return { t, tp, language };
}
