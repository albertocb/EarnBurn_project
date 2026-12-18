import { Focus, Mesocycle, SplitStrategy } from '../store/types';
import { HoldProtocol, holdSets } from '../training/holds';
import { formatPrescription, getRepRangeCategory, rirForRange } from '../training/repRanges';

export const DELOAD_EXTRA_WEEKS = 1;
export const DEFAULT_TARGET_RIR = 2;

/** Effort the first work week starts at; later weeks walk down to the target. */
const START_RIR = 3;
const DELOAD_RIR = 4;
const MAX_MAIN_SETS = 6;
const MAX_ACCESSORY_SETS = 4;

export interface ExerciseRef {
    id: string;
    name: string;
    description: string;
    group: string;
    pattern: string;
    /** Prime mover first. Optional so partial catalogs still plan. */
    primaryMuscles?: string[];
    /** Set on holds, counted in seconds: they never fill a slot; see `planHolds`. */
    hold?: HoldProtocol;
}

export interface SplitDay {
    dayIndex: number;
    name: string;
    bodyParts: string;
    focus: string;
}

export interface SplitTemplate {
    id: string;
    name: string;
    daysPerWeek: number;
    days: SplitDay[];
}

export interface WeekScheme {
    isDeload: boolean;
    rir: number;
    targetRpe: number;
    /** Sets added to main lifts on top of the base volume. */
    mainRamp: number;
    /** Sets added to accessories on top of the base volume. */
    accessoryRamp: number;
}

export interface PlannedExerciseDraft {
    order: number;
    exerciseId: string;
    originalExerciseId: string;
    name: string;
    description: string;
    targetRpe?: number;
    numSets: number;
    targetReps: string;
    prescription: string;
}

export interface PlannedSessionDraft {
    dayOfWeek: number;
    name: string;
    focus: string;
    exercises: PlannedExerciseDraft[];
}

export interface PlannedMicrocycleDraft {
    order: number;
    isDeload: boolean;
    sessions: PlannedSessionDraft[];
}

type PlanMesocycle = Pick<Mesocycle, 'weeks' | 'splitStrategy' | 'sessionsPerWeek' | 'volumeRamp'>
    & Partial<Pick<Mesocycle, 'focus' | 'targetRir' | 'exercises'>>;

// --- Calendar ---

export function getCalendarWeekCount(workWeeks: number): number {
    return workWeeks + DELOAD_EXTRA_WEEKS;
}

export function isDeloadWeekIndex(workWeeks: number, weekIndex: number): boolean {
    return weekIndex === workWeeks;
}

// --- Split ---

function normalizeSplit(strategy: string): SplitStrategy {
    if (strategy === 'Upper/Lower') return 'Upper/Lower';
    if (strategy === 'PPL' || strategy === 'Push/Pull/Legs') return 'PPL';
    return 'Full Body';
}

/** Repeats a cycle of focuses over the week: Push A, Pull A, Legs A, Push B… */
function cycleDays(
    cycle: { name: string; bodyParts: string; focus: string }[],
    count: number
): SplitDay[] {
    return Array.from({ length: count }, (_, i) => {
        const item = cycle[i % cycle.length];
        const letter = String.fromCharCode(65 + Math.floor(i / cycle.length));
        return {
            dayIndex: i,
            name: `${item.name} ${letter}`,
            bodyParts: item.bodyParts,
            focus: item.focus,
        };
    });
}

export function getSplitTemplate(meso: Pick<Mesocycle, 'splitStrategy' | 'sessionsPerWeek'>): SplitTemplate {
    const n = Math.max(3, Math.min(7, meso.sessionsPerWeek || 5));
    const strategy = normalizeSplit(meso.splitStrategy);

    if (strategy === 'PPL') {
        return {
            id: 'ppl',
            name: 'Push Pull Legs',
            daysPerWeek: n,
            days: cycleDays([
                { name: 'Push', bodyParts: 'Chest, Shoulders, Triceps', focus: 'Push' },
                { name: 'Pull', bodyParts: 'Back, Biceps, Rear Delt', focus: 'Pull' },
                { name: 'Legs', bodyParts: 'Quads, Hamstrings, Calves', focus: 'Legs' },
            ], n),
        };
    }

    if (strategy === 'Upper/Lower') {
        return {
            id: 'ul',
            name: 'Upper / Lower',
            daysPerWeek: n,
            days: cycleDays([
                { name: 'Upper', bodyParts: 'Chest, Back, Shoulders, Arms', focus: 'Upper' },
                { name: 'Lower', bodyParts: 'Quads, Hamstrings, Glutes, Calves', focus: 'Lower' },
            ], n),
        };
    }

    return {
        id: 'fb',
        name: 'Full Body',
        daysPerWeek: n,
        days: Array.from({ length: n }, (_, i) => ({
            dayIndex: i,
            name: `Day ${i + 1}`,
            bodyParts: 'Full Body',
            focus: 'Full Body',
        })),
    };
}

// --- Weekly progression ---

function clampRir(value: number | undefined): number {
    if (value === undefined || !Number.isFinite(value)) return DEFAULT_TARGET_RIR;
    return Math.max(0, Math.min(4, Math.round(value)));
}

/**
 * Effort and volume for one calendar week.
 *
 * RIR walks from START_RIR down to the mesocycle target, which is reached in
 * the last work week. With volume ramp on, main lifts gain a set in the second
 * half of the block and accessories in its last third. The deload ignores
 * both and backs off.
 */
export function getWeekScheme(
    meso: Pick<PlanMesocycle, 'weeks' | 'volumeRamp' | 'targetRir'>,
    weekIndex: number
): WeekScheme {
    if (isDeloadWeekIndex(meso.weeks, weekIndex)) {
        return { isDeload: true, rir: DELOAD_RIR, targetRpe: 10 - DELOAD_RIR, mainRamp: 0, accessoryRamp: 0 };
    }

    const target = clampRir(meso.targetRir);
    const start = Math.max(target, START_RIR);
    const progress = meso.weeks <= 1 ? 1 : Math.min(1, weekIndex / (meso.weeks - 1));
    const rir = Math.round(start + (target - start) * progress);

    const weeks = Math.max(1, meso.weeks);
    const inSecondHalf = Math.floor((weekIndex * 2) / weeks) >= 1;
    const inLastThird = Math.floor((weekIndex * 3) / weeks) >= 2;

    return {
        isDeload: false,
        rir,
        targetRpe: 10 - rir,
        mainRamp: meso.volumeRamp && inSecondHalf ? 1 : 0,
        accessoryRamp: meso.volumeRamp && inLastThird ? 1 : 0,
    };
}

/** Sets per exercise in week 1, from how often that kind of day comes round. */
function baseSets(sessionsOfFocusPerWeek: number): number {
    if (sessionsOfFocusPerWeek <= 1) return 4;
    if (sessionsOfFocusPerWeek <= 3) return 3;
    return 2;
}

function applyDeloadToScheme(scheme: { numSets: number; targetRpe?: number }) {
    return {
        ...scheme,
        numSets: Math.max(1, Math.floor(scheme.numSets * 0.5)),
        targetRpe: scheme.targetRpe ? Math.max(5, scheme.targetRpe - 2) : undefined,
    };
}

// --- Exercise selection ---

type Predicate = (exercise: ExerciseRef) => boolean;

const CHEST = ['Chest', 'Upper Chest', 'Lower Chest'];
const COMPOUND_PATTERNS = ['Push', 'Pull', 'Squat', 'Hinge', 'Lunge'];

function muscleFamily(muscle: string): string {
    return CHEST.includes(muscle) ? 'Chest' : muscle;
}

function muscles(exercise: ExerciseRef): string[] {
    return (exercise.primaryMuscles ?? []).map(muscleFamily);
}

function prime(exercise: ExerciseRef): string {
    return muscles(exercise)[0] ?? '';
}

/** Multi-joint lift. Exercises without muscle data count on pattern alone. */
function isCompound(exercise: ExerciseRef): boolean {
    if (!COMPOUND_PATTERNS.includes(exercise.pattern)) return false;
    // Face pulls and the like share the Pull pattern but train like an isolation.
    if (prime(exercise) === 'Rear Delts') return false;
    const count = muscles(exercise).length;
    return count === 0 || count >= 2;
}

const isUpper: Predicate = (e) => e.group === 'Upper';
const isLower: Predicate = (e) => e.group === 'Lower';
const hasNoMuscleData: Predicate = (e) => muscles(e).length === 0;

const pushCompound: Predicate = (e) => isUpper(e) && e.pattern === 'Push' && isCompound(e);
const chestPress: Predicate = (e) => pushCompound(e) && prime(e) === 'Chest';
const shoulderPress: Predicate = (e) => pushCompound(e) && prime(e) === 'Shoulders';
const pullCompound: Predicate = (e) => isUpper(e) && e.pattern === 'Pull' && isCompound(e);
/** Lat-led pulls: pull-ups, pulldowns. */
const latPull: Predicate = (e) => pullCompound(e) && prime(e) === 'Lats';
/** Upper-back-led pulls: rows. */
const rowPull: Predicate = (e) => pullCompound(e) && prime(e) === 'Upper Back';

const chestFly: Predicate = (e) => isUpper(e) && prime(e) === 'Chest' && !isCompound(e);
const rearDelts: Predicate = (e) => isUpper(e) && prime(e) === 'Rear Delts';
const sideDelts: Predicate = (e) => isUpper(e) && prime(e) === 'Side Delts';
const triceps: Predicate = (e) => isUpper(e) && e.pattern === 'Isolation' && prime(e) === 'Triceps';
const biceps: Predicate = (e) =>
    isUpper(e) && e.pattern === 'Isolation' && (prime(e) === 'Biceps' || prime(e) === 'Brachialis');
const latIsolation: Predicate = (e) => isUpper(e) && e.pattern === 'Isolation' && prime(e) === 'Lats';
/** Stand-in for the upper accessory slots when the catalog carries no muscle data. */
const upperIsolationUnlabelled: Predicate = (e) =>
    isUpper(e) && e.pattern === 'Isolation' && hasNoMuscleData(e);

const isUnilateral: Predicate = (e) => e.pattern === 'Lunge' || /split squat|lunge/i.test(e.name);
const squatPattern: Predicate = (e) => isLower(e) && e.pattern === 'Squat';
const bilateralSquat: Predicate = (e) => squatPattern(e) && !isUnilateral(e);
const hinge: Predicate = (e) => isLower(e) && e.pattern === 'Hinge';
const singleLeg: Predicate = (e) => isLower(e) && isUnilateral(e);
const quadIsolation: Predicate = (e) => isLower(e) && e.pattern === 'Isolation' && prime(e) === 'Quadriceps';
const hamIsolation: Predicate = (e) => isLower(e) && e.pattern === 'Isolation' && prime(e) === 'Hamstrings';
const calves: Predicate = (e) => isLower(e) && prime(e) === 'Calves';
const lowerIsolationUnlabelled: Predicate = (e) =>
    isLower(e) && e.pattern === 'Isolation' && hasNoMuscleData(e);
const core: Predicate = (e) => e.group === 'Core';

interface Slot {
    /** Main lifts set the session's volume and always get filled. */
    role: 'main' | 'accessory';
    /** What fits the slot, best first. */
    options: Predicate[];
    /** Start from a different option each time the focus comes round. */
    rotate?: boolean;
}

const main = (...options: Predicate[]): Slot => ({ role: 'main', options });
const accessory = (...options: Predicate[]): Slot => ({ role: 'accessory', options });
const rotating = (slot: Slot): Slot => ({ ...slot, rotate: true });

const LEG_SLOTS: Slot[] = [
    main(bilateralSquat, squatPattern),
    main(hinge),
    rotating(accessory(singleLeg, quadIsolation, lowerIsolationUnlabelled)),
    accessory(hamIsolation),
    accessory(calves),
    accessory(core),
];

const SESSION_SLOTS: Record<string, Slot[]> = {
    Push: [
        main(chestPress, pushCompound),
        main(shoulderPress, pushCompound),
        accessory(chestFly, pushCompound),
        accessory(sideDelts, upperIsolationUnlabelled),
        accessory(triceps),
    ],
    Pull: [
        main(latPull, pullCompound),
        main(rowPull, pullCompound),
        accessory(rearDelts),
        accessory(biceps, upperIsolationUnlabelled),
        accessory(latIsolation),
    ],
    Legs: LEG_SLOTS,
    Lower: LEG_SLOTS,
    Upper: [
        main(chestPress, pushCompound),
        main(latPull, pullCompound),
        main(shoulderPress, pushCompound),
        main(rowPull, pullCompound),
        rotating(accessory(sideDelts, rearDelts, upperIsolationUnlabelled)),
        rotating(accessory(biceps, triceps)),
    ],
    'Full Body': [
        rotating(main(squatPattern, hinge)),
        main(pushCompound),
        main(pullCompound),
        rotating(accessory(sideDelts, biceps, triceps, rearDelts, upperIsolationUnlabelled)),
        rotating(accessory(hamIsolation, quadIsolation, calves, lowerIsolationUnlabelled)),
        accessory(core),
    ],
};

/**
 * Picks an exercise for a slot. `variant` counts how many earlier days in the
 * week share this focus, so the A and B days of a split differ.
 */
function pickForSlot(
    slot: Slot,
    pool: ExerciseRef[],
    variant: number,
    used: Set<string>
): ExerciseRef | undefined {
    const optionCount = slot.options.length;
    const offset = slot.rotate ? variant % optionCount : 0;
    // A rotating slot only returns to the same option every `optionCount`
    // visits, so that is when it should move on to the next exercise.
    const turn = slot.rotate ? Math.floor(variant / optionCount) : variant;

    for (let i = 0; i < optionCount; i++) {
        const fits = slot.options[(offset + i) % optionCount];
        const matches = pool.filter((exercise) => fits(exercise) && !used.has(exercise.id));
        if (matches.length > 0) return matches[turn % matches.length];
    }
    return undefined;
}

// --- Focus ---

/** How a focus plans. Peaking is no longer offered; older blocks that carry it plan like Strength. */
type FocusProfile = 'Hypertrophy' | 'HighRep' | 'Strength';

function profileOf(focus: Focus | undefined): FocusProfile {
    if (focus === 'Strength' || focus === 'Peaking') return 'Strength';
    if (focus === 'HighRep') return 'HighRep';
    return 'Hypertrophy';
}

/**
 * Free-weight squats and hinges on both legs: barbell squat, deadlift, RDL.
 * Past 12 reps breathing and the lower back give out before the legs, and
 * technique slips. Hip thrusts rest the back on a bench, so they are left out.
 * Exercises outside the catalog count when they are compound squats or hinges.
 */
function isHeavyAxial(exercise: ExerciseRef): boolean {
    if (exercise.pattern !== 'Squat' && exercise.pattern !== 'Hinge') return false;
    if (isUnilateral(exercise) || /hip thrust/i.test(exercise.name)) return false;
    const category = getRepRangeCategory(exercise.id);
    return category === 'freeCompound' || (category === null && isCompound(exercise));
}

/**
 * High-rep hypertrophy: 15-30 reps, within the limits of `repRanges`. Free-weight
 * compounds stop at 15-20, machines, cables and isolation lifts go to 20-30, and
 * heavy squats and hinges stay at 8-12 (see `isHeavyAxial`).
 */
function highRepRange(exercise: ExerciseRef): string {
    if (isHeavyAxial(exercise)) return '8-12';
    const category = getRepRangeCategory(exercise.id) ?? (isCompound(exercise) ? 'freeCompound' : 'isolation');
    return category === 'freeCompound' ? '15-20' : '20-30';
}

/** Reps of an accessory that is not a compound, and of the slot a hold stands in for. */
function isolationReps(profile: FocusProfile): string {
    if (profile === 'Strength') return '8-12';
    if (profile === 'HighRep') return '20-30';
    return '10-20';
}

function repsFor(slot: Slot, exercise: ExerciseRef, profile: FocusProfile): string {
    if (profile === 'HighRep') return highRepRange(exercise);
    if (slot.role === 'main') return profile === 'Strength' ? '4-6' : '8-12';
    if (isCompound(exercise)) return '8-12';
    return isolationReps(profile);
}

/**
 * High-rep blocks pick stable lifts first (leg press over barbell squat), so
 * the slot gets its full rep range. A heavy squat or hinge is still used when
 * nothing else fits, at 8-12.
 */
function preferStable(pool: ExerciseRef[], profile: FocusProfile): ExerciseRef[] {
    if (profile !== 'HighRep') return pool;
    return [...pool.filter((e) => !isHeavyAxial(e)), ...pool.filter(isHeavyAxial)];
}

/** Effort of one exercise: long sets of 20+ reps are taken to 2 RIR at most. */
function effortFor(scheme: WeekScheme, targetReps: string): { rir: number; targetRpe: number } {
    const rir = rirForRange(scheme.rir, scheme.isDeload, targetReps);
    return { rir, targetRpe: 10 - rir };
}

function setsFor(
    slot: Slot,
    profile: FocusProfile,
    scheme: WeekScheme,
    sessionsOfFocusPerWeek: number
): number {
    const base = baseSets(sessionsOfFocusPerWeek);
    const weekOne = slot.role === 'main'
        ? base + (profile === 'Strength' ? 1 : 0)
        : Math.max(2, base - 1);

    if (scheme.isDeload) return applyDeloadToScheme({ numSets: weekOne }).numSets;
    return slot.role === 'main'
        ? Math.min(MAX_MAIN_SETS, weekOne + scheme.mainRamp)
        : Math.min(MAX_ACCESSORY_SETS, weekOne + scheme.accessoryRamp);
}

function buildSessionExercises(
    day: SplitDay,
    variant: number,
    sessionsOfFocusPerWeek: number,
    allCatalog: ExerciseRef[],
    meso: PlanMesocycle,
    scheme: WeekScheme,
    holds: ExerciseRef[] = []
): PlannedExerciseDraft[] {
    // Slots are counted in reps. Holds have their own sets and seconds: `planHolds` places them.
    const profile = profileOf(meso.focus);
    const plannable = preferStable(allCatalog.filter((exercise) => !exercise.hold), profile);
    const selectedIds = meso.exercises ?? [];
    // With nothing chosen, or only holds, everything counted in reps may be planned.
    const chosen = plannable.filter((exercise) => selectedIds.includes(exercise.id));
    const selected = chosen.length > 0 ? chosen : plannable;
    const slots = SESSION_SLOTS[day.focus] ?? SESSION_SLOTS['Full Body'];
    const used = new Set<string>();
    const exercises: PlannedExerciseDraft[] = [];
    let mainCount = 0;

    for (const slot of slots) {
        // Accessories respect the user's selection; a main lift is too
        // important to drop, so it may come from the rest of the catalog.
        const picked = pickForSlot(slot, selected, variant, used)
            ?? (slot.role === 'main' ? pickForSlot(slot, plannable, variant, used) : undefined);
        if (!picked) continue;
        used.add(picked.id);

        const numSets = setsFor(slot, profile, scheme, sessionsOfFocusPerWeek);
        const targetReps = repsFor(slot, picked, profile);
        const effort = effortFor(scheme, targetReps);
        if (slot.role === 'main') mainCount++;

        exercises.push({
            order: exercises.length,
            exerciseId: picked.id,
            originalExerciseId: picked.id,
            name: picked.name,
            description: picked.description,
            targetRpe: effort.targetRpe,
            numSets,
            targetReps,
            prescription: formatPrescription(numSets, targetReps, effort.rir),
        });
    }

    // Holds go after the main lifts, before the accessories: a heavy hold would tire
    // the muscle the main lift needs, and at the very end a tired muscle pulls less.
    const held = holds.flatMap((exercise): PlannedExerciseDraft[] => {
        if (!exercise.hold) return [];
        const numSets = holdSets(exercise.hold, scheme.isDeload);
        // The hold brings its own seconds. The reps are an accessory's, for when the
        // slot is swapped for an exercise counted in reps.
        const targetReps = isolationReps(profile);
        const effort = effortFor(scheme, targetReps);
        return [{
            order: 0,
            exerciseId: exercise.id,
            originalExerciseId: exercise.id,
            name: exercise.name,
            description: exercise.description,
            targetRpe: effort.targetRpe,
            numSets,
            targetReps,
            prescription: formatPrescription(numSets, targetReps, effort.rir),
        }];
    });
    exercises.splice(mainCount, 0, ...held);

    return exercises.map((exercise, order) => ({ ...exercise, order }));
}

// --- Holds ---

/** Tendon holds (knee, Achilles) have studies behind them; grip holds are extrapolated. */
export type HoldKind = 'tendon' | 'grip';

export function holdKind(hold: HoldProtocol): HoldKind {
    return hold.effort === 'grip' ? 'grip' : 'tendon';
}

/**
 * The days that carry holds: the leg days. They train the knee and the
 * Achilles, and their hinge is the main lift that loads the grip. Pulling days
 * are left out on purpose: grip work piled on a lot of pulling loads the
 * elbow, its weak point.
 */
const HOLD_FOCUSES = ['Legs', 'Lower', 'Full Body'];
/** The studies held 4 days a week; no more than that. */
const MAX_HOLD_DAYS = 4;

/**
 * The days of the week (`dayIndex`) that carry holds. With 5 or more sessions a
 * week some of them fall on consecutive days, so on Full Body, where every
 * session qualifies, the holds take every other session: one rest day between
 * holds for the same tendon where the week allows. The other splits never put
 * two leg days next to each other.
 */
export function getHoldDays(split: SplitTemplate): number[] {
    const fitting = split.days.filter((day) => HOLD_FOCUSES.includes(day.focus));
    const spaced = split.id === 'fb' && split.daysPerWeek >= 5
        ? fitting.filter((_, index) => index % 2 === 0)
        : fitting;
    return spaced.slice(0, MAX_HOLD_DAYS).map((day) => day.dayIndex);
}

/**
 * The holds of each day in one week, from those chosen for the block. Every
 * tendon hold goes on each of its days, as in the studies. Grip holds have no
 * studies to follow: one a day, taking turns that carry on from week to week.
 */
export function planHolds(split: SplitTemplate, chosen: ExerciseRef[], weekOrder: number): Map<number, ExerciseRef[]> {
    const ofKind = (kind: HoldKind) => chosen.filter((exercise) => exercise.hold && holdKind(exercise.hold) === kind);
    const tendon = ofKind('tendon');
    const grip = ofKind('grip');
    const byDay = new Map<number, ExerciseRef[]>();
    const add = (day: number, exercise: ExerciseRef) => byDay.set(day, [...(byDay.get(day) ?? []), exercise]);

    const days = getHoldDays(split);
    for (const day of days) tendon.forEach((exercise) => add(day, exercise));
    if (grip.length > 0) {
        days.forEach((day, index) => add(day, grip[(weekOrder * days.length + index) % grip.length]));
    }
    return byDay;
}

/**
 * Substitutes for a planned exercise, closest first. Candidates must train at
 * least one of the same prime movers, so a curl is never offered for a raise.
 */
function findAlternatives<T extends ExerciseRef>(pool: T[], primary: ExerciseRef, limit = 4): T[] {
    const primaryMuscles = muscles(primary);

    const scored = pool
        .filter((exercise) => exercise.id !== primary.id)
        .filter((exercise) => exercise.group === primary.group || primary.group === 'Full Body')
        .map((exercise, index) => {
            const samePattern = exercise.pattern === primary.pattern;
            const overlap = muscles(exercise).filter((muscle) => primaryMuscles.includes(muscle)).length;
            const samePrime = primaryMuscles.length > 0 && prime(exercise) === primaryMuscles[0];
            const comparable = primaryMuscles.length > 0 && muscles(exercise).length > 0;
            // Without muscle data on either side, pattern is all there is to go on.
            const eligible = comparable ? overlap > 0 : samePattern;
            return {
                exercise,
                index,
                eligible,
                score: (samePattern ? 2 : 0) + (samePrime ? 2 : 0) + overlap,
            };
        })
        .filter((candidate) => candidate.eligible);

    return scored
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, limit)
        .map((candidate) => candidate.exercise);
}

export const PlanningService = {
    getCalendarWeekCount,
    isDeloadWeekIndex,
    getSplitTemplate,
    getWeekScheme,
    findAlternatives,
    applyDeloadToScheme,

    generateMicrocycles: (meso: Pick<Mesocycle, 'weeks'>) => {
        const totalWeeks = getCalendarWeekCount(meso.weeks);
        return Array.from({ length: totalWeeks }, (_, order) => ({
            order,
            isDeload: isDeloadWeekIndex(meso.weeks, order),
        }));
    },

    buildPersistedPlan: (meso: PlanMesocycle, catalog: ExerciseRef[]): PlannedMicrocycleDraft[] => {
        const split = getSplitTemplate(meso);
        const chosenHolds = catalog.filter((exercise) => exercise.hold && (meso.exercises ?? []).includes(exercise.id));

        const sessionsPerFocus = new Map<string, number>();
        const variants = split.days.map((day) => {
            const variant = sessionsPerFocus.get(day.focus) ?? 0;
            sessionsPerFocus.set(day.focus, variant + 1);
            return variant;
        });

        return PlanningService.generateMicrocycles(meso).map((micro) => {
            const scheme = getWeekScheme(meso, micro.order);
            const holdsByDay = planHolds(split, chosenHolds, micro.order);
            const sessions = split.days.map((day, index) => ({
                dayOfWeek: day.dayIndex,
                name: day.name + (micro.isDeload ? ' (Deload)' : ''),
                focus: day.focus,
                exercises: buildSessionExercises(
                    day,
                    variants[index],
                    sessionsPerFocus.get(day.focus) ?? 1,
                    catalog,
                    meso,
                    scheme,
                    holdsByDay.get(day.dayIndex)
                ),
            }));

            return {
                order: micro.order,
                isDeload: micro.isDeload,
                sessions,
            };
        });
    },
};
