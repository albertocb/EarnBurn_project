import { exercises } from '../data/exercises';
import { Language, translate } from '../i18n';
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

const assistedExercises = exercises.filter((exercise) => exercise.name.startsWith('Assisted '));
const ASSISTED_IDS = new Set(assistedExercises.map((exercise) => exercise.id));
const ASSISTED_NAMES = new Set(assistedExercises.map((exercise) => exercise.name));

/**
 * Whether the logged weight is help from a machine (the assisted pull-up),
 * so less of it means a stronger set. Records and advice run the other way.
 */
export function isAssistedExercise(exerciseId: string): boolean {
    return ASSISTED_IDS.has(exerciseId);
}

/** The same check by name, for logged sets. */
export function isAssistedExerciseName(name: string): boolean {
    return ASSISTED_NAMES.has(name);
}

/** What the logged weight of an exercise is: the load, extra load on the body, or a machine's help. */
export type LoadKind = 'weight' | 'bodyweight' | 'assisted';

export function getLoadKind(exerciseId: string): LoadKind {
    if (isBodyweightExercise(exerciseId)) return 'bodyweight';
    if (isAssistedExercise(exerciseId)) return 'assisted';
    return 'weight';
}

/** "BW", or "BW+10 kg" when extra load was used ("PC" in Spanish). */
export function formatBodyweightLoad(extraKg: number, units: Units, language: Language = 'en'): string {
    const bodyweight = translate(language, 'load.bodyweight');
    return extraKg > 0 ? `${bodyweight}+${formatWeight(extraKg, units)} ${weightUnit(units)}` : bodyweight;
}
