import { MeasurementChange } from '../training/measurements';
import { cmToDisplay, heightUnit, Units } from '../utils/units';
import { formatDecimal } from '../utils/number';
import { parseLocalDay } from '../utils/date';
import { dateLocale, Language, translate } from './index';

/** "3 Dec", with the year when it is not this one. */
export function shortDay(day: string, language: Language, now = new Date()): string {
    const date = parseLocalDay(day);
    return date.toLocaleDateString(dateLocale(language), {
        day: 'numeric',
        month: 'short',
        ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    });
}

/** "+0.6 cm since 3 Dec". */
export function describeChange(change: MeasurementChange, units: Units, language: Language): string {
    const date = shortDay(change.from.date, language);
    const delta = formatDecimal(cmToDisplay(change.delta, units));
    if (Number(delta) === 0) return translate(language, 'measure.noChange', { date });
    return translate(language, 'measure.since', {
        delta: change.delta > 0 ? `+${delta}` : delta.replace('-', '−'),
        unit: heightUnit(units),
        date,
    });
}
