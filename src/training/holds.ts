import { Language, MessageKey, Params, translate, translatePlural } from '../i18n';
import { formatDecimal } from '../utils/number';
import { formatWeight, Units, weightUnit } from '../utils/units';
import type { LoadKind } from './bodyweight';
import type { PerformedSet } from './lastPerformance';

/*
 * Timed sets: holds counted in seconds instead of reps. Protocols, effort and
 * progression come from docs/tendon-load.md, sections 5 to 7.
 *
 * A set is `contractions` holds of `seconds` each, with `pauseSeconds`
 * between them: "4 × 20 s" is four sets of one 20-s hold, and the calf
 * protocol is five sets of four 3-s contractions. A logged set keeps the
 * contractions in `reps` and the seconds of each in `hold_seconds`.
 */

/** How to pick the load: section 7. */
export type HoldEffort =
    /** About 70 % of max: a load that could be held for about 40 s, twice the set. */
    | 'hold40'
    /** About 90 %: near-maximal, keeping the angle. */
    | 'nearMax'
    /** Grip holds: build the time up, then add weight. */
    | 'grip';

export interface HoldProtocol {
    /** Seconds of each contraction; with `maxSeconds`, where the time starts from. */
    seconds: number;
    /**
     * The time a grip hold builds up to before weight is added. Without it the
     * time stays fixed and only the weight goes up.
     */
    maxSeconds?: number;
    contractions: number;
    /** Rest between the contractions of a set. */
    pauseSeconds: number;
    sets: number;
    /** Rest between sets. */
    restSeconds: number;
    effort: HoldEffort;
    /** Studied on the tendons of healthy adults, or carried over from those studies. */
    evidence: 'studied' | 'extrapolated';
}

/** Sets of a hold for the week: a deload halves them and keeps the seconds. */
export function holdSets(protocol: HoldProtocol, isDeload = false): number {
    return isDeload ? Math.max(1, Math.floor(protocol.sets / 2)) : protocol.sets;
}

/** The longest a contraction lasts: the top of a grip hold's range, or the fixed time. */
export function holdLength(protocol: HoldProtocol): number {
    return protocol.maxSeconds ?? protocol.seconds;
}

/**
 * The seconds offered for a set. A fixed hold always asks for its own time. A
 * grip hold asks for last time's, to beat it, or for the bottom of its range
 * once last time reached the top (the weight goes up instead).
 */
export function suggestHoldSeconds(protocol: HoldProtocol, previous?: number): number {
    if (!protocol.maxSeconds || previous === undefined) return protocol.seconds;
    return previous >= protocol.maxSeconds ? protocol.seconds : previous;
}

/** "20 s", "4 × 3 s" or "20–40 s": what one set asks for. */
export function formatHoldTarget(protocol: HoldProtocol): string {
    const seconds = protocol.maxSeconds ? `${protocol.seconds}–${protocol.maxSeconds}` : String(protocol.seconds);
    return protocol.contractions > 1 ? `${protocol.contractions} × ${seconds} s` : `${seconds} s`;
}

/** The seconds and contractions of a logged hold: "× 20 s", or "× 4 × 3 s". */
export function formatHoldSet(set: Pick<PerformedSet, 'reps' | 'seconds'>): string {
    const seconds = `${set.seconds ?? 0} s`;
    return set.reps > 1 ? `× ${set.reps} × ${seconds}` : `× ${seconds}`;
}

/** "4 sets • 20 s hold", in the chosen language. */
export function describeHoldPrescription(protocol: HoldProtocol, sets: number, language: Language): string {
    const params = {
        sets: translatePlural(language, 'prescription.sets', sets),
        seconds: protocol.seconds,
        max: protocol.maxSeconds ?? protocol.seconds,
        contractions: protocol.contractions,
        pause: protocol.pauseSeconds,
    };
    if (protocol.maxSeconds) return translate(language, 'hold.prescription.range', params);
    if (protocol.contractions > 1) return translate(language, 'hold.prescription.multi', params);
    return translate(language, 'hold.prescription.single', params);
}

/** How to pick the load, shown with the prescription. */
export function describeHoldEffort(protocol: HoldProtocol, language: Language): string {
    return translate(language, `hold.effort.${protocol.effort}`, {
        min: protocol.seconds,
        max: holdLength(protocol),
    });
}

/**
 * What to change from last time, when there is a last time. The time of a
 * fixed hold never changes: the weight goes up once the effort allows it. A
 * grip hold adds seconds until every set reaches the top, then weight.
 */
export function getHoldHint(
    protocol: HoldProtocol,
    previous: PerformedSet[],
    isDeload = false,
    load: LoadKind = 'weight',
    language: Language = 'en'
): string | null {
    if (previous.length === 0) return null;
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);
    if (isDeload) return t('hint.hold.deload');

    if (protocol.maxSeconds) {
        const max = protocol.maxSeconds;
        const topped = previous.every((set) => (set.seconds ?? 0) >= max);
        if (!topped) return t('hint.hold.range.short', { max });
        return t(load === 'bodyweight' ? 'hint.hold.range.toppedBodyweight' : 'hint.hold.range.topped', {
            max,
            min: protocol.seconds,
        });
    }
    if (protocol.effort === 'nearMax') return t('hint.hold.nearMax', { contractions: protocol.contractions });
    return t('hint.hold.fixed', { seconds: protocol.seconds });
}

/** The first sessions of a hold never done before: the same steps as section 2, in points of RPE. */
export function getNewHoldHint(kind: 'new' | 'variant', step: number, extraRpe: number, language: Language = 'en'): string {
    const key: MessageKey = kind === 'variant' ? 'hint.variant' : step === 0 ? 'hint.new.first' : 'hint.new.second';
    return `${translate(language, key)} ${translatePlural(language, 'hint.extraRpe', extraRpe)}`;
}

/** Today's best against last time's: the heaviest weight, and the longest hold. */
export interface HoldComparison {
    weightKg: number;
    seconds: number;
}

export function compareHolds(today: PerformedSet[], last: PerformedSet[]): HoldComparison | null {
    if (today.length === 0 || last.length === 0) return null;
    const heaviest = (sets: PerformedSet[]) => Math.max(...sets.map((set) => set.weight));
    const longest = (sets: PerformedSet[]) => Math.max(...sets.map((set) => set.seconds ?? 0));
    return {
        weightKg: heaviest(today) - heaviest(last),
        seconds: longest(today) - longest(last),
    };
}

/** "+2.5 kg" or "+0 kg"; seconds too for a grip hold, whose time moves: "+0 kg, +5 s". */
export function describeHoldComparison(
    comparison: HoldComparison,
    protocol: HoldProtocol,
    units: Units,
    language: Language = 'en'
): string {
    const signed = (value: string, negative: boolean) => `${negative ? '−' : '+'}${value}`;
    const weight = `${signed(formatWeight(Math.abs(comparison.weightKg), units), comparison.weightKg < -1e-9)} ${weightUnit(units)}`;
    if (!protocol.maxSeconds) return translate(language, 'hold.vsLast', { change: weight });
    const seconds = `${signed(formatDecimal(Math.abs(comparison.seconds)), comparison.seconds < 0)} s`;
    return translate(language, 'hold.vsLast', { change: `${weight}, ${seconds}` });
}

// ── The countdown ──────────────────────────────────────────────

/** Time to get into position after tapping start. */
export const HOLD_LEAD_IN_SECONDS = 3;

export type HoldPhase =
    | { kind: 'ready'; remainingMs: number }
    /** `contraction` counts from 0. */
    | { kind: 'hold'; contraction: number; elapsedMs: number; remainingMs: number }
    /** Between contraction `contraction` (just finished) and the next. */
    | { kind: 'pause'; contraction: number; remainingMs: number }
    | { kind: 'done' };

/** Where a set is, `elapsedMs` after its start was tapped. */
export function getHoldPhase(protocol: HoldProtocol, elapsedMs: number): HoldPhase {
    const leadIn = HOLD_LEAD_IN_SECONDS * 1000;
    if (elapsedMs < leadIn) return { kind: 'ready', remainingMs: leadIn - elapsedMs };

    const hold = holdLength(protocol) * 1000;
    const pause = protocol.pauseSeconds * 1000;
    let at = elapsedMs - leadIn;
    for (let contraction = 0; contraction < protocol.contractions; contraction++) {
        if (at < hold) return { kind: 'hold', contraction, elapsedMs: at, remainingMs: hold - at };
        at -= hold;
        if (contraction === protocol.contractions - 1) break;
        if (at < pause) return { kind: 'pause', contraction, remainingMs: pause - at };
        at -= pause;
    }
    return { kind: 'done' };
}

/** What a set comes to when it ends at `phase`: null if no contraction was held. */
export function getHoldResult(protocol: HoldProtocol, phase: HoldPhase): { seconds: number; contractions: number } | null {
    switch (phase.kind) {
        case 'ready':
            return null;
        case 'done':
            return { seconds: holdLength(protocol), contractions: protocol.contractions };
        case 'pause':
            return { seconds: protocol.seconds, contractions: phase.contraction + 1 };
        case 'hold': {
            // A single hold stopped early counts what was held; of several, only the whole ones count.
            if (protocol.contractions === 1) {
                const seconds = Math.floor(phase.elapsedMs / 1000);
                return seconds > 0 ? { seconds, contractions: 1 } : null;
            }
            return phase.contraction > 0 ? { seconds: protocol.seconds, contractions: phase.contraction } : null;
        }
    }
}
