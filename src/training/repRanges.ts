import { exercises } from '../data/exercises';
import { parseRepRange } from './rest';

/**
 * Rep ranges the user can pick for a planned exercise instead of the one the
 * plan chose: for sore joints, an injury, variety or plain boredom.
 */

/** What a range mostly trains, shown next to it. */
export type RepGoal = 'strength' | 'strengthHypertrophy' | 'hypertrophy' | 'light' | 'metabolic';

export interface RepRangeOption {
    targetReps: string;
    goal: RepGoal;
}

const GOALS: Record<string, RepGoal> = {
    '4-6': 'strength',
    '6-8': 'strengthHypertrophy',
    '8-12': 'hypertrophy',
    '12-15': 'hypertrophy',
    '15-20': 'light',
    '20-30': 'light',
    '30-40': 'metabolic',
};

/**
 * Free-weight compounds stop at 15-20: past that, breathing and technique give
 * out before the muscles do. Machines and cables keep the lift stable, so they
 * go to 20-30, and small isolation lifts to 30-40.
 */
export type RepRangeCategory = 'freeCompound' | 'machineCompound' | 'isolation';

const RANGES: Record<RepRangeCategory, string[]> = {
    freeCompound: ['4-6', '6-8', '8-12', '12-15', '15-20'],
    machineCompound: ['6-8', '8-12', '12-15', '15-20', '20-30'],
    isolation: ['8-12', '12-15', '15-20', '20-30', '30-40'],
};

const COMPOUND_PATTERNS = ['Push', 'Pull', 'Squat', 'Hinge', 'Lunge', 'Carry'];
const FREE_EQUIPMENT = ['Barbell', 'Dumbbell', 'Bodyweight'];
const catalog = new Map(exercises.map((exercise) => [exercise.id, exercise]));

/** Null for cardio, which is not counted in reps, and for exercises outside the catalog. */
export function getRepRangeCategory(exerciseId: string): RepRangeCategory | null {
    const exercise = catalog.get(exerciseId);
    if (!exercise || exercise.group === 'Cardio') return null;
    if (exercise.group === 'Core' || !COMPOUND_PATTERNS.includes(exercise.pattern)) return 'isolation';
    return FREE_EQUIPMENT.includes(exercise.equipment) ? 'freeCompound' : 'machineCompound';
}

/**
 * The preset ranges for an exercise; every preset when the catalog does not
 * know it, none for cardio or for holds, which are counted in seconds.
 */
export function getRepRangeOptions(exerciseId: string): RepRangeOption[] {
    const exercise = catalog.get(exerciseId);
    if (exercise?.group === 'Cardio' || exercise?.hold) return [];
    const category = getRepRangeCategory(exerciseId);
    const ranges = category ? RANGES[category] : Object.keys(GOALS);
    return ranges.map((targetReps) => ({ targetReps, goal: GOALS[targetReps] }));
}

export const MAX_CUSTOM_REPS = 100;

/** "12" and "15" → "12-15"; "10" and "10" → "10"; null unless 1 ≤ min ≤ max ≤ 100. */
export function parseCustomRange(minText: string, maxText: string): string | null {
    const whole = /^\d+$/;
    if (!whole.test(minText.trim()) || !whole.test(maxText.trim())) return null;
    const min = Number(minText);
    const max = Number(maxText);
    if (min < 1 || max > MAX_CUSTOM_REPS || min > max) return null;
    return min === max ? String(min) : `${min}-${max}`;
}

/**
 * Long sets, of 20 reps or more: so far from failure reps in reserve are hard
 * to judge, so they are taken closer to it. 15-20 still counts as a normal set.
 */
export const HIGH_REP_THRESHOLD = 20;
export const HIGH_REP_MAX_RIR = 2;

export function isHighRepRange(targetReps: string): boolean {
    const range = parseRepRange(targetReps);
    return range !== null && (range.min >= HIGH_REP_THRESHOLD || range.max > HIGH_REP_THRESHOLD);
}

/** The week's RIR, capped at 2 for long sets. A deload keeps its own RIR. */
export function rirForRange(weekRir: number, isDeload: boolean, targetReps: string): number {
    return !isDeload && isHighRepRange(targetReps) ? Math.min(weekRir, HIGH_REP_MAX_RIR) : weekRir;
}

/** The stored prescription, in English: "3 sets • 8-12 reps @ 2 RIR". Screens translate it when shown. */
export function formatPrescription(numSets: number, targetReps: string, rir: number): string {
    return `${numSets} sets • ${targetReps} reps @ ${rir} RIR`;
}
