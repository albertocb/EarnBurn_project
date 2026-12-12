import { Language, MessageKey, Params, translate, translatePlural } from '../i18n';
import { displayToKg, kgToDisplay, Units } from '../utils/units';
import type { LoadKind } from './bodyweight';
import type { LastPerformance } from './lastPerformance';

/*
 * Tendons lose stiffness without load and take longer than muscle to get used
 * to a new one, while strength comes back within days. So after a break the
 * first sessions start lighter and build back, and an exercise never done
 * before starts further from failure. Rules and sources: docs/tendon-load.md.
 */

export interface RampStep {
    /** Share of the weight lifted before the break. */
    fraction: number;
    /** Reps in reserve to add to the plan's target. */
    extraRir: number;
}

/** Longest break first. A break shorter than the last entry changes nothing. */
export const RETURN_RAMPS: { minDays: number; steps: RampStep[] }[] = [
    { minDays: 56, steps: [{ fraction: 0.7, extraRir: 2 }, { fraction: 0.85, extraRir: 0 }, { fraction: 1, extraRir: 0 }] },
    { minDays: 28, steps: [{ fraction: 0.8, extraRir: 0 }, { fraction: 0.9, extraRir: 0 }, { fraction: 1, extraRir: 0 }] },
    { minDays: 14, steps: [{ fraction: 0.9, extraRir: 0 }, { fraction: 1, extraRir: 0 }] },
];

/** Extra reps in reserve for the first sessions of an exercise never done before. */
export const NEW_EXERCISE_EXTRA_RIR = [2, 1];

/** Sessions of each exercise's history needed to tell which step comes today. */
export const RAMP_HISTORY_SESSIONS = Math.max(
    NEW_EXERCISE_EXTRA_RIR.length,
    ...RETURN_RAMPS.map((ramp) => ramp.steps.length)
);

export type LoadRamp =
    | { kind: 'new'; step: number; extraRir: number }
    | {
        kind: 'return';
        /** 0 for the first session after the break. */
        step: number;
        steps: number;
        daysOff: number;
        fraction: number;
        extraRir: number;
        /** The last session before the break. */
        reference: LastPerformance;
    };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar days from one moment to a later one, in local time. */
function daysBetween(earlier: Date, later: Date): number {
    const start = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
    const end = new Date(later.getFullYear(), later.getMonth(), later.getDate());
    return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/**
 * Where today's session of an exercise falls: on the way back from a break,
 * among the first sessions of a new exercise, or neither (null).
 * `history` holds its last sessions, newest first.
 */
export function getLoadRamp(history: LastPerformance[], now: Date): LoadRamp | null {
    const shortestBreak = RETURN_RAMPS[RETURN_RAMPS.length - 1].minDays;
    let newer = now;

    for (let step = 0; step < RAMP_HISTORY_SESSIONS; step++) {
        const session = history[step];
        if (!session) {
            return step < NEW_EXERCISE_EXTRA_RIR.length
                ? { kind: 'new', step, extraRir: NEW_EXERCISE_EXTRA_RIR[step] }
                : null;
        }

        const sessionDate = new Date(session.date);
        const daysOff = daysBetween(sessionDate, newer);
        if (daysOff >= shortestBreak) {
            const ramp = RETURN_RAMPS.find((candidate) => daysOff >= candidate.minDays)!;
            if (step >= ramp.steps.length) return null;
            return { kind: 'return', step, steps: ramp.steps.length, daysOff, ...ramp.steps[step], reference: session };
        }
        newer = sessionDate;
    }
    return null;
}

/** Rounds down to what a gym can load: 2.5 kg (5 lb) steps, or 0.5 kg (1 lb) for light weights. */
function roundDownToLoadable(kg: number, units: Units): number {
    const value = kgToDisplay(kg, units);
    const light = units === 'imperial' ? value < 45 : value < 20;
    const step = units === 'imperial' ? (light ? 1 : 5) : (light ? 0.5 : 2.5);
    return displayToKg(Math.floor(value / step + 1e-9) * step, units);
}

/**
 * Today's weight in kg for one set on the way back from a break: that set's
 * weight before the break (or its last set's, for an extra set), reduced.
 */
export function getRampWeight(ramp: Extract<LoadRamp, { kind: 'return' }>, setIndex: number, units: Units): number | null {
    const sets = ramp.reference.sets;
    const before = sets[setIndex] ?? sets[sets.length - 1];
    if (!before) return null;
    return ramp.fraction >= 1 ? before.weight : roundDownToLoadable(before.weight * ramp.fraction, units);
}

/** One line of advice for a ramp. `formatLoad` shows kilograms in the user's unit, with the unit. */
export function getLoadRampHint(
    ramp: LoadRamp,
    load: LoadKind,
    units: Units,
    formatLoad: (kg: number) => string,
    language: Language = 'en'
): string {
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);
    const extra = ramp.extraRir > 0 ? ` ${translatePlural(language, 'hint.extraRir', ramp.extraRir)}` : '';

    if (ramp.kind === 'new') {
        return t(ramp.step === 0 ? 'hint.new.first' : 'hint.new.second') + extra;
    }

    const heaviest = Math.max(...ramp.reference.sets.map((_, index) => getRampWeight(ramp, index, units) ?? 0));
    const params = {
        weeks: Math.floor(ramp.daysOff / 7),
        sessions: ramp.steps,
        percent: Math.round((1 - ramp.fraction) * 100),
        weight: formatLoad(heaviest),
    };
    const stage = ramp.step === 0 ? 'start' : ramp.fraction >= 1 ? 'back' : 'step';
    return t(`hint.return.${stage}.${load}`, params) + extra;
}
