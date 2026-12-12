import type { Exercise } from '../data/exercises';
import { Language, MessageKey, Params, translate, translatePlural } from '../i18n';
import { displayToKg, kgToDisplay, Units } from '../utils/units';
import type { LoadKind } from './bodyweight';
import type { LastPerformance, PerformedSet } from './lastPerformance';

/*
 * Tendons lose stiffness without load and take longer than muscle to get used
 * to a new one, while strength holds for weeks. So after a break the first
 * sessions start lighter and build back, and an exercise never done before
 * starts further from failure. Rules and sources: docs/tendon-load.md,
 * sections 1 and 2.
 */

/** Longest break first: the share of the weight before the break for each session back. */
export const RETURN_RAMPS: { minDays: number; fractions: number[] }[] = [
    { minDays: 56, fractions: [0.7, 0.8, 0.9, 1] },
    { minDays: 28, fractions: [0.8, 0.9, 1] },
    { minDays: 14, fractions: [0.9, 1] },
];

/** A break shorter than this changes nothing. */
const SHORTEST_BREAK_DAYS = RETURN_RAMPS[RETURN_RAMPS.length - 1].minDays;

/** After this many days without it, an exercise's old numbers no longer apply: it starts again as new. */
export const START_OVER_DAYS = 180;

/** Extra reps in reserve for the first sessions of an exercise never done before. */
export const NEW_EXERCISE_EXTRA_RIR = [2, 1];

/** The same, for a variant of a movement trained in the last few days. */
export const VARIANT_EXTRA_RIR = [1];

/** How recent a similar exercise must be, before an exercise's first session, for it to count as a variant. */
export const VARIANT_WINDOW_DAYS = 14;

/** Sessions of each exercise's history needed to tell which step comes today. */
export const RAMP_HISTORY_SESSIONS = Math.max(
    NEW_EXERCISE_EXTRA_RIR.length,
    ...RETURN_RAMPS.map((ramp) => ramp.fractions.length)
);

/**
 * How far back to look for similar exercises: the first session of a new
 * exercise can be up to a short break ago, and the window runs back from it.
 */
export const VARIANT_LOOKBACK_DAYS = SHORTEST_BREAK_DAYS + VARIANT_WINDOW_DAYS;

export interface ReturnRamp {
    kind: 'return';
    /** 0 for the first session after the break. */
    step: number;
    steps: number;
    daysOff: number;
    fraction: number;
    /** The last session before the break. */
    reference: LastPerformance;
}

export type LoadRamp = ReturnRamp | { kind: 'new' | 'variant'; step: number; extraRir: number };

/** An exercise logged in some session, and when. */
export interface LoggedExercise {
    exerciseName: string;
    date: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar days from one moment to a later one, in local time. */
export function daysBetween(earlier: Date, later: Date): number {
    const start = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
    const end = new Date(later.getFullYear(), later.getMonth(), later.getDate());
    return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/** Whether two catalog exercises are the same movement: same pattern and plane, and same prime mover. */
export function isVariantOf(exercise: Exercise, other: Exercise): boolean {
    return exercise.id !== other.id
        && exercise.pattern === other.pattern
        && exercise.plane === other.plane
        && exercise.primaryMuscles[0] === other.primaryMuscles[0];
}

/** When variants of `exercise` were logged, from a log of exercises by name. */
export function getVariantDates(exercise: Exercise, log: LoggedExercise[], catalogByName: Map<string, Exercise>): string[] {
    return log
        .filter((entry) => {
            const other = catalogByName.get(entry.exerciseName);
            return other !== undefined && isVariantOf(exercise, other);
        })
        .map((entry) => entry.date);
}

/**
 * Where today's session of an exercise falls: on the way back from a break,
 * among the first sessions of a new exercise or of a variant, or neither
 * (null). `history` holds its last sessions, newest first; `variantDates` when
 * variants of it were logged.
 */
export function getLoadRamp(history: LastPerformance[], now: Date, variantDates: string[] = []): LoadRamp | null {
    /** The exercise starts over at its session `step`, which was first done at `firstSession`. */
    const startOver = (step: number, firstSession: Date): LoadRamp | null => {
        const isVariant = variantDates.some((date) => {
            const logged = new Date(date);
            return logged < firstSession && daysBetween(logged, firstSession) <= VARIANT_WINDOW_DAYS;
        });
        const steps = isVariant ? VARIANT_EXTRA_RIR : NEW_EXERCISE_EXTRA_RIR;
        return step < steps.length ? { kind: isVariant ? 'variant' : 'new', step, extraRir: steps[step] } : null;
    };

    let newer = now;
    for (let step = 0; step < RAMP_HISTORY_SESSIONS; step++) {
        const session = history[step];
        if (!session) return startOver(step, newer);

        const sessionDate = new Date(session.date);
        const daysOff = daysBetween(sessionDate, newer);
        if (daysOff >= START_OVER_DAYS) return startOver(step, newer);
        if (daysOff >= SHORTEST_BREAK_DAYS) {
            const { fractions } = RETURN_RAMPS.find((ramp) => daysOff >= ramp.minDays)!;
            if (step >= fractions.length) return null;
            return { kind: 'return', step, steps: fractions.length, daysOff, fraction: fractions[step], reference: session };
        }
        newer = sessionDate;
    }
    return null;
}

/** Rounds to what a gym can load: 2.5 kg (5 lb) steps, or 0.5 kg (1 lb) for light weights. */
function roundToLoadable(kg: number, units: Units, direction: 'down' | 'up'): number {
    const value = kgToDisplay(kg, units);
    const light = units === 'imperial' ? value < 45 : value < 20;
    const step = units === 'imperial' ? (light ? 1 : 5) : (light ? 0.5 : 2.5);
    const round = direction === 'down' ? Math.floor : Math.ceil;
    const epsilon = direction === 'down' ? 1e-9 : -1e-9;
    return displayToKg(round(value / step + epsilon) * step, units);
}

/**
 * Today's numbers for one set on the way back from a break, from that set
 * before the break (or its last set, for an extra one). Weight comes off a
 * loaded exercise; an assisted one gets the same share of extra assistance; a
 * bodyweight one drops any extra load first, else does fewer reps.
 */
export function getRampSet(ramp: ReturnRamp, setIndex: number, load: LoadKind, units: Units): PerformedSet | null {
    return scaleSet(ramp.reference, setIndex, ramp.fraction, load, units);
}

/**
 * One set of `reference` (or its last set, for an extra one) at a share of its
 * load, rounded to what a gym can load. See getRampSet. A hold keeps its
 * seconds, except a bodyweight one with no extra load, which is held for less.
 */
export function scaleSet(reference: LastPerformance, setIndex: number, fraction: number, load: LoadKind, units: Units): PerformedSet | null {
    const sets = reference.sets;
    const before = sets[setIndex] ?? sets[sets.length - 1];
    if (!before) return null;

    if (fraction >= 1) return before;
    switch (load) {
        case 'weight':
            return { ...before, weight: roundToLoadable(before.weight * fraction, units, 'down') };
        case 'assisted':
            return { ...before, weight: roundToLoadable(before.weight * (2 - fraction), units, 'up') };
        case 'bodyweight':
            if (before.weight > 0) return { ...before, weight: 0 };
            return before.seconds === undefined
                ? { ...before, reps: Math.max(1, Math.floor(before.reps * fraction)) }
                : { ...before, seconds: Math.max(1, Math.floor(before.seconds * fraction)) };
    }
}

/**
 * One line of advice for a ramp. `formatLoad` shows kilograms in the user's
 * unit, with the unit. `timed` is for holds, which count seconds, not reps.
 */
export function getLoadRampHint(
    ramp: LoadRamp,
    load: LoadKind,
    units: Units,
    formatLoad: (kg: number) => string,
    language: Language = 'en',
    timed = false
): string {
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);

    if (ramp.kind !== 'return') {
        const key = ramp.kind === 'variant' ? 'hint.variant' : ramp.step === 0 ? 'hint.new.first' : 'hint.new.second';
        return `${t(key)} ${translatePlural(language, 'hint.extraRir', ramp.extraRir)}`;
    }

    const weights = ramp.reference.sets.map((_, index) => getRampSet(ramp, index, load, units)?.weight ?? 0);
    const params = {
        weeks: Math.floor(ramp.daysOff / 7),
        sessions: ramp.steps,
        percent: Math.round((1 - ramp.fraction) * 100),
        weight: formatLoad(Math.max(...weights)),
    };
    const stage = ramp.step === 0 ? 'start' : ramp.fraction >= 1 ? 'back' : 'step';
    const key: MessageKey = timed && stage === 'start' && load === 'bodyweight'
        ? 'hint.return.start.bodyweightTime'
        : `hint.return.${stage}.${load}`;
    return `${t(key, params)} ${t(timed ? 'hint.return.ceilingTime' : 'hint.return.ceiling')}`;
}
