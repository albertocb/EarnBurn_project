import { parseLocalDay } from '../utils/date';
import { en, MessageKey, Messages } from './en';
import { es } from './es';

export type { MessageKey } from './en';

export type Language = 'en' | 'es';

/** The languages offered in settings, each named in its own language. */
export const LANGUAGES: { value: Language; label: string }[] = [
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' },
];

const MESSAGES: Record<Language, Messages> = { en, es };

export type Params = Record<string, string | number>;

/** A key that has `_one` and `_other` forms, without the suffix. */
export type PluralKey = {
    [K in MessageKey]: K extends `${infer Base}_one` ? Base : never;
}[MessageKey];

function fill(template: string, params?: Params): string {
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in params ? String(params[name]) : match
    );
}

/** The text for `key` in `language`, with `{name}` placeholders filled from `params`. */
export function translate(language: Language, key: MessageKey, params?: Params): string {
    return fill(MESSAGES[language][key] ?? en[key], params);
}

/** A plural text: the `_one` form for exactly 1, the `_other` form otherwise. `{n}` is the count. */
export function translatePlural(language: Language, key: PluralKey, count: number, params?: Params): string {
    const form = `${key}_${count === 1 ? 'one' : 'other'}` as MessageKey;
    return translate(language, form, { n: count, ...params });
}

/** Like `translate`, for keys built at run time; null when the key does not exist. */
export function translateIfKnown(language: Language, key: string, params?: Params): string | null {
    return key in en ? translate(language, key as MessageKey, params) : null;
}

/** Locale for dates. English keeps the device's own format, as it did before translations. */
export function dateLocale(language: Language): string | undefined {
    return language === 'es' ? 'es-ES' : undefined;
}

/** "vie, 5 feb" or "5 feb – 12 feb", with the year when it is not this one; once if both days share it. */
export function formatDayRange(range: { start: string; end: string }, now: Date, language: Language): string {
    const single = range.start === range.end;
    const endYear = parseLocalDay(range.end).getFullYear();
    const format = (key: string) => {
        const date = parseLocalDay(key);
        const isYearAtTheEnd = key !== range.end && date.getFullYear() === endYear;
        return date.toLocaleDateString(dateLocale(language), {
            ...(single && { weekday: 'short' }),
            day: 'numeric',
            month: 'short',
            ...(date.getFullYear() !== now.getFullYear() && !isYearAtTheEnd && { year: 'numeric' }),
        });
    };
    return single ? format(range.start) : `${format(range.start)} – ${format(range.end)}`;
}

/** The phone's language if the app has it, else English. */
export function deviceLanguage(): Language {
    try {
        const locale = Intl.DateTimeFormat().resolvedOptions().locale;
        return locale.toLowerCase().startsWith('es') ? 'es' : 'en';
    } catch {
        return 'en';
    }
}
