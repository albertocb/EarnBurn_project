import { formatDecimal } from './number';

export type Units = 'metric' | 'imperial';

const LB_PER_KG = 2.2046226218;
const CM_PER_INCH = 2.54;

/**
 * Everything is stored in kilograms and centimetres. These helpers convert at
 * the edge: when a value is shown, and when the user types one.
 */

export const weightUnit = (units: Units) => (units === 'imperial' ? 'lb' : 'kg');
export const heightUnit = (units: Units) => (units === 'imperial' ? 'in' : 'cm');

export const kgToDisplay = (kg: number, units: Units) => (units === 'imperial' ? kg * LB_PER_KG : kg);
export const displayToKg = (value: number, units: Units) => (units === 'imperial' ? value / LB_PER_KG : value);

export const cmToDisplay = (cm: number, units: Units) => (units === 'imperial' ? cm / CM_PER_INCH : cm);
export const displayToCm = (value: number, units: Units) => (units === 'imperial' ? value * CM_PER_INCH : value);

/** A stored weight as text in the user's unit, without the unit label. */
export const formatWeight = (kg: number, units: Units) => formatDecimal(kgToDisplay(kg, units));
export const formatHeight = (cm: number, units: Units) => formatDecimal(cmToDisplay(cm, units));
