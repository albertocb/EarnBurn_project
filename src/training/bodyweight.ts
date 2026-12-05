import { exercises } from '../data/exercises';
import { formatWeight, Units, weightUnit } from '../utils/units';

const bodyweightExercises = exercises.filter((exercise) => exercise.equipment === 'Bodyweight');
const BODYWEIGHT_IDS = new Set(bodyweightExercises.map((exercise) => exercise.id));
const BODYWEIGHT_NAMES = new Set(bodyweightExercises.map((exercise) => exercise.name));

/**
 * Whether the athlete's own body is the load (pull-ups, dips, leg drops).
 * For these the logged weight is only extra load such as a dip belt, so it
 * can stay empty. Assisted machines are not bodyweight: their weight is typed.
 */
export function isBodyweightExercise(exerciseId: string): boolean {
    return BODYWEIGHT_IDS.has(exerciseId);
}

/** The same check by name, for logged sets, which store the exercise name. */
export function isBodyweightExerciseName(name: string): boolean {
    return BODYWEIGHT_NAMES.has(name);
}

/** "BW", or "BW+10 kg" when extra load was used. */
export function formatBodyweightLoad(extraKg: number, units: Units): string {
    return extraKg > 0 ? `BW+${formatWeight(extraKg, units)} ${weightUnit(units)}` : 'BW';
}
