import type { Exercise } from '../data/exercises';
import { Language, MessageKey, Params, translate, translatePlural } from '../i18n';
import type { LoadKind } from './bodyweight';
import type { PerformedSet } from './lastPerformance';

/*
 * MyoReps: an activation set close to failure, then a few deep breaths and
 * mini-sets with the same weight until a total of reps. The rules, and which
 * of them are studied and which are design choices: docs/myo-reps.md.
 *
 * A MyoReps set is stored as one row per part, in order: the activation
 * (`set_kind` 'myo-activation') and each mini-set ('myo-mini'). Read back,
 * the mini-sets fold into their activation (`PerformedSet.minis`), so code
 * that compares sets by position sees one set per MyoReps set, with the
 * activation's weight and reps.
 */

/** How a stored set row was done; none for a straight set or a hold. */
export type SetKind = 'myo-activation' | 'myo-mini';

export interface MyoProtocol {
    /** Reps of the activation set, taken close to failure. */
    activation: { min: number; max: number };
    /** A mini-set under this ends the set: fatigue has won. */
    miniMin: number;
    /** What a mini-set usually comes to: a guide, not a limit. */
    miniMax: number;
    /** Total reps (activation and mini-sets) an exercise starts from. */
    total: number;
    /** The total grows up to this before the weight goes up. */
    maxTotal: number;
    /** The total grows by this much at a time. */
    totalStep: number;
    /** After this many mini-sets the set ends, whatever the total. */
    maxMiniSets: number;
    /** Suggested pause before each mini-set: a few deep breaths. */
    pauseSeconds: number;
}

export const MYO_PROTOCOL: MyoProtocol = {
    activation: { min: 15, max: 20 },
    miniMin: 3,
    miniMax: 8,
    total: 40,
    maxTotal: 50,
    totalStep: 5,
    maxMiniSets: 8,
    pauseSeconds: 15,
};

/** A MyoReps set takes the place of about two straight sets (a design choice). */
export const STRAIGHT_SETS_PER_MYO_SET = 2;

/** MyoReps only in weeks that already ask for this close to failure, in reps in reserve. */
export const MYO_MAX_RIR = 2;

/** MyoReps sets that take the place of `straightSets` planned sets. */
export function myoSetCount(straightSets: number): number {
    return Math.max(1, Math.ceil(straightSets / STRAIGHT_SETS_PER_MYO_SET));
}

/** Straight sets still to do of `planned`, once `doneMyoSets` MyoReps sets are done. */
export function straightSetsLeft(planned: number, doneMyoSets: number): number {
    return Math.max(1, planned - doneMyoSets * STRAIGHT_SETS_PER_MYO_SET);
}

/**
 * Patterns never done as MyoReps: tired and close to failure, a hinge loads
 * the lower back and a lunge loses its balance. Carries and cardio have no reps.
 */
const EXCLUDED_PATTERNS: ReadonlySet<Exercise['pattern']> = new Set(['Hinge', 'Lunge', 'Carry', 'Cardio']);

/**
 * Nordic curls are slow lowerings: failing one is a fall with the tendon at
 * full stretch, and 15–20 of them are out of reach anyway.
 */
const EXCLUDED_NAMES: ReadonlySet<string> = new Set(['Nordic Hamstring Curl', 'Reverse Nordic Curl']);

/**
 * Whether an exercise can be done as MyoReps: isolation work, and compound
 * lifts on a machine or a cable, where failing a rep is safe. Free-weight
 * compounds (a squat, a bench press, a pull-up) and holds are left out.
 */
export function isMyoRepsExercise(exercise: Pick<Exercise, 'name' | 'pattern' | 'equipment' | 'hold'>): boolean {
    if (exercise.hold || EXCLUDED_PATTERNS.has(exercise.pattern) || EXCLUDED_NAMES.has(exercise.name)) return false;
    return exercise.pattern === 'Isolation' || exercise.equipment === 'Machine' || exercise.equipment === 'Cable';
}

/** Why an exercise that can be done as MyoReps cannot be today. */
export type MyoBlock =
    /** A set of it is already ticked: the change applies before the first one. */
    | 'started'
    /** A deload stays well short of failure. */
    | 'deload'
    /** New, or back after a break: the planned reps are a ceiling (docs/tendon-load.md, sections 1 and 2). */
    | 'ramp'
    /** Reported discomfort holds its progression back. */
    | 'discomfort'
    /** The week asks for more reps in reserve than MyoReps leaves. */
    | 'rir';

export function getMyoBlock(context: {
    started: boolean;
    isDeload?: boolean;
    ramp: boolean;
    discomfort: boolean;
    /** The week's planned reps in reserve, when known. */
    rir?: number;
}): MyoBlock | null {
    if (context.isDeload) return 'deload';
    if (context.ramp) return 'ramp';
    if (context.discomfort) return 'discomfort';
    if (context.rir !== undefined && context.rir > MYO_MAX_RIR) return 'rir';
    if (context.started) return 'started';
    return null;
}

/** Reps of a MyoReps set: the activation and every mini-set. */
export function myoTotal(set: { reps: number; minis?: readonly number[] }): number {
    return set.reps + (set.minis ?? []).reduce((sum, reps) => sum + reps, 0);
}

/** Whether a set reached the top of the total with the activation at the top of its range. */
export function isMyoTopped(protocol: MyoProtocol, set: PerformedSet): boolean {
    return set.minis !== undefined && myoTotal(set) >= protocol.maxTotal && set.reps >= protocol.activation.max;
}

/** Whether the weight goes up today: every MyoReps set last session was topped. */
export function isMyoWeightUp(protocol: MyoProtocol, previous: readonly PerformedSet[]): boolean {
    const myoSets = previous.filter((set) => set.minis !== undefined);
    return myoSets.length > 0 && myoSets.every((set) => isMyoTopped(protocol, set));
}

/**
 * The total to reach in set `index`, from the same set last session: the next
 * step above what was done (40, 45, 50), so a total missed is tried again. A
 * set at the top stays there until every set gets there; then the weight goes
 * up and every total starts over.
 */
export function getMyoTarget(protocol: MyoProtocol, previous: readonly PerformedSet[], index: number): number {
    const set = previous[index];
    if (!set?.minis || isMyoWeightUp(protocol, previous)) return protocol.total;
    const next = (Math.floor(myoTotal(set) / protocol.totalStep) + 1) * protocol.totalStep;
    return Math.min(protocol.maxTotal, Math.max(protocol.total, next));
}

/**
 * The activation reps to offer: one more than last time up to the top of the
 * range. Where the weight goes up, last time's reps stand. Null when the set
 * last session was not a MyoReps set: its weight was picked for other reps.
 */
export function getMyoActivationReps(protocol: MyoProtocol, previous?: PerformedSet): number | null {
    if (!previous?.minis) return null;
    if (isMyoTopped(protocol, previous) || previous.reps >= protocol.activation.max) return previous.reps;
    return previous.reps + 1;
}

/** Whether last session's sets were MyoReps sets. */
export function wasMyoReps(previous: readonly PerformedSet[]): boolean {
    return previous.some((set) => set.minis !== undefined);
}

/**
 * Straight sets after a MyoReps session: an activation of 15–20 close to
 * failure says nothing about the weight for the planned reps, as a straight
 * set says nothing about an activation. Nothing is offered; the hint says why.
 */
export function getAfterMyoHint(targetReps: string, load: LoadKind = 'weight', language: Language = 'en'): string {
    return translate(language, `hint.afterMyo.${load}`, { range: targetReps });
}

/** Where a MyoReps set stands. */
export type MyoStage =
    | { kind: 'activation' }
    /** Mini-set `next` (from 1) is to do. */
    | { kind: 'mini'; total: number; next: number }
    | { kind: 'done'; total: number; reason: 'target' | 'short' | 'limit' | 'stopped' };

/**
 * A set ends when it reaches its total, when a mini-set falls under the
 * minimum, after the most mini-sets, or by hand (technique broke).
 */
export function getMyoStage(
    protocol: MyoProtocol,
    target: number,
    activation: number | null,
    minis: readonly number[],
    stopped = false
): MyoStage {
    if (activation === null) return { kind: 'activation' };
    const total = myoTotal({ reps: activation, minis });
    if (total >= target) return { kind: 'done', total, reason: 'target' };
    const last = minis[minis.length - 1];
    if (last !== undefined && last < protocol.miniMin) return { kind: 'done', total, reason: 'short' };
    if (minis.length >= protocol.maxMiniSets) return { kind: 'done', total, reason: 'limit' };
    if (stopped) return { kind: 'done', total, reason: 'stopped' };
    return { kind: 'mini', total, next: minis.length + 1 };
}

/** A set as the "Previous" column shows it: "× 18+23" for 18 in the activation and 23 in mini-sets. */
export function formatMyoSet(set: PerformedSet): string {
    const minis = myoTotal(set) - set.reps;
    return minis > 0 ? `× ${set.reps}+${minis}` : `× ${set.reps}`;
}

/** "2 MyoReps sets • 15–20 + mini-sets to 40". */
export function describeMyoPrescription(protocol: MyoProtocol, sets: number, targets: readonly number[], language: Language): string {
    return translate(language, 'myo.prescription', {
        sets: translatePlural(language, 'myo.sets', sets),
        min: protocol.activation.min,
        max: protocol.activation.max,
        total: formatMyoTargets(protocol, targets),
    });
}

/**
 * The totals sets aim at, for a line about the whole exercise: one number, or
 * the range when the sets climb apart (40–45: each set follows its own ladder).
 */
export function formatMyoTargets(protocol: MyoProtocol, targets: readonly number[]): string {
    if (targets.length === 0) return String(protocol.total);
    const low = Math.min(...targets);
    const high = Math.max(...targets);
    return low === high ? String(low) : `${low}–${high}`;
}

/** How to do one set, shown under the prescription. */
export function describeMyoGuide(protocol: MyoProtocol, language: Language): string {
    return translate(language, 'myo.guide', {
        min: protocol.activation.min,
        max: protocol.activation.max,
        pause: protocol.pauseSeconds,
        miniMin: protocol.miniMin,
        miniMax: protocol.miniMax,
    });
}

/** Where a set stands, under its row once the activation is done. */
export function describeMyoStage(protocol: MyoProtocol, stage: MyoStage, target: number, language: Language): string | null {
    if (stage.kind === 'activation') return null;
    const params = { total: stage.total, target, n: stage.kind === 'mini' ? stage.next : 0, min: protocol.miniMin, max: protocol.maxMiniSets };
    return translate(language, stage.kind === 'mini' ? 'myo.stage.mini' : `myo.stage.${stage.reason}`, params);
}

/**
 * What to change from last time. The weight stays while the activation and
 * the total grow; once every set reaches the top of both, the weight goes up
 * (or the assistance comes off) and the total starts over.
 */
export function getMyoHint(
    protocol: MyoProtocol,
    previous: PerformedSet[],
    targets: readonly number[],
    load: LoadKind = 'weight',
    language: Language = 'en'
): string {
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);
    const myoSets = previous.filter((set) => set.minis !== undefined);
    if (myoSets.length === 0) {
        return t(`hint.myo.first.${load}`, { min: protocol.activation.min, max: protocol.activation.max });
    }
    if (isMyoWeightUp(protocol, previous)) {
        return t(`hint.myo.topped.${load}`, { max: protocol.maxTotal, top: protocol.activation.max, total: protocol.total });
    }
    return t('hint.myo.progress', { total: formatMyoTargets(protocol, targets), top: protocol.activation.max });
}
