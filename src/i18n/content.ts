import { Language, translate, translateIfKnown, translatePlural } from './index';

/**
 * Plan content is stored in English: exercise names (logged sets are matched
 * by them), descriptions, day names and prescriptions. These helpers translate
 * it when it is shown and leave the stored text alone. Anything they do not
 * recognise, such as a name typed by the user, is shown as it is.
 */

/** Spanish names for the catalog, as they are said in Spanish gyms. */
export const ES_EXERCISE_NAMES: Record<string, string> = {
    'Barbell Squat': 'Sentadilla con barra',
    'Bench Press': 'Press de banca',
    'Deadlift': 'Peso muerto',
    'Overhead Press': 'Press militar',
    'Pull Up': 'Dominadas',
    'Dumbbell Row': 'Remo con mancuerna',
    'Leg Press': 'Prensa de piernas',
    'Romanian Deadlift': 'Peso muerto rumano',
    'Incline Dumbbell Press': 'Press inclinado con mancuernas',
    'Lat Pulldown': 'Jalón al pecho',
    'Leg Extension': 'Extensión de cuádriceps',
    'Leg Curl': 'Curl femoral',
    'Lateral Raise': 'Elevaciones laterales',
    'Triceps Pushdown': 'Extensión de tríceps en polea',
    'Bicep Curl': 'Curl de bíceps',
    'Face Pull': 'Face pull',
    'Calf Raise': 'Elevación de gemelos',
    'Bulgarian Split Squat': 'Sentadilla búlgara',
    'Hip Thrust': 'Hip thrust',
    'Cable Fly': 'Aperturas en polea',
    'Lat Prayer': 'Lat prayer en polea',
    'Pendulum Squat': 'Sentadilla péndulo',
    'Assisted Pull-Up Machine': 'Dominadas asistidas en máquina',
    'Incline Bench Press': 'Press de banca inclinado',
    'Decline Bench Press': 'Press de banca declinado',
    'Double Leg Drop (Abs)': 'Descenso de piernas (abdominales)',
    'Barbell Row': 'Remo con barra',
    'Pendlay Row': 'Remo Pendlay',
    'Front Squat': 'Sentadilla frontal',
    'Close-Grip Bench Press': 'Press de banca con agarre cerrado',
    'Barbell Lunge': 'Zancadas con barra',
    'Good Morning': 'Buenos días',
    'Barbell Shrug': 'Encogimientos con barra',
    'Smith Machine Squat': 'Sentadilla en Smith',
    'Smith Machine Split Squat': 'Sentadilla split en Smith',
    'Smith Machine Hip Thrust': 'Hip thrust en Smith',
    'Smith Machine Calf Raise': 'Elevación de gemelos en Smith',
    'Belt Squat': 'Belt squat',
    'Nordic Hamstring Curl': 'Curl nórdico',
    'Reverse Nordic Curl': 'Curl nórdico inverso',
    'Sled Push': 'Empuje de trineo',
    'Backward Sled Drag': 'Arrastre de trineo hacia atrás',
    'Seated Cable Row': 'Remo sentado en polea',
    'One-Arm Cable Row': 'Remo a una mano en polea',
    'Cable Pullover': 'Pullover en polea',
    'Cable Lateral Raise': 'Elevación lateral en polea',
    'Cable Rear Delt Fly': 'Pájaro en polea',
    'Cable Triceps Overhead Extension': 'Extensión de tríceps sobre la cabeza en polea',
    'Cable Hammer Curl (Rope)': 'Curl martillo en polea (cuerda)',
    'Cable Crunch': 'Crunch en polea',
    'Pallof Press': 'Press Pallof',
    'Cable Pull-Through': 'Pull-through en polea',
    'Machine Preacher Curl': 'Curl predicador en máquina',
    'Machine Triceps Extension': 'Extensión de tríceps en máquina',
    'Dips': 'Fondos',
    'Chin Up': 'Dominadas supinas',
    'Hanging Leg Raise': 'Elevación de piernas colgado',
    'Concept2 SkiErg': 'Concept2 SkiErg',
    'Concept2 BikeErg': 'Concept2 BikeErg',
    'Treadmill Run': 'Carrera en cinta',
    'Stair Stepper': 'Escaladora',
    'Elliptical': 'Elíptica',
    'Row Machine': 'Remoergómetro',
    'Isometric Knee Extension': 'Extensión de cuádriceps isométrica',
    'Isometric Calf Raise': 'Elevación de gemelos isométrica',
    'Dead Hang': 'Colgarse de la barra',
    'Farmer Carry': 'Paseo del granjero',
    'Deadlift Top Hold': 'Sostén arriba en peso muerto',
    'Shallow Decline Weighted Sit-Ups': 'Abdominales con peso en banco poco declinado',
};

/**
 * Words used in descriptions, groups, equipment, muscles and day focuses.
 * A description such as "Compound • Back/Biceps • Barbell" is translated part by part.
 */
export const ES_TERMS: Record<string, string> = {
    // Kind of exercise
    'Compound': 'Compuesto',
    'Isolation': 'Aislamiento',
    'Isometric': 'Isométrico',
    'Core': 'Core',
    'Carry': 'Acarreo',
    'Cardio': 'Cardio',
    // Groups, patterns and day focuses
    'Upper': 'Torso',
    'Lower': 'Pierna',
    'Full Body': 'Cuerpo completo',
    'Push': 'Empuje',
    'Pull': 'Tirón',
    'Legs': 'Piernas',
    'Squat': 'Sentadilla',
    'Hinge': 'Bisagra de cadera',
    'Lunge': 'Zancada',
    // Muscles and body parts
    'Abs': 'Abdominales',
    'Anti-rotation': 'Antirrotación',
    'Back': 'Espalda',
    'Biceps': 'Bíceps',
    'Brachialis': 'Braquial',
    'Calves': 'Gemelos',
    'Chest': 'Pecho',
    'Conditioning': 'Acondicionamiento',
    'Forearms': 'Antebrazos',
    'Front Delts': 'Deltoides anterior',
    'Glutes': 'Glúteos',
    'Grip': 'Agarre',
    'Hamstrings': 'Isquiotibiales',
    'Hip Flexors': 'Flexores de cadera',
    'Lats': 'Dorsales',
    'Lower Back': 'Lumbares',
    'Lower Chest': 'Pecho inferior',
    'Obliques': 'Oblicuos',
    'Posterior Chain': 'Cadena posterior',
    'Quadriceps': 'Cuádriceps',
    'Quads': 'Cuádriceps',
    'Rear Delts': 'Deltoides posterior',
    'Rotator Cuff': 'Manguito rotador',
    'Shoulders': 'Hombros',
    'Side Delts': 'Deltoides lateral',
    'Traps': 'Trapecios',
    'Triceps': 'Tríceps',
    'Unilateral Legs': 'Piernas (unilateral)',
    'Upper Back': 'Espalda alta',
    'Upper Chest': 'Pecho superior',
    // Equipment
    'Assisted Machine': 'Máquina asistida',
    'Barbell': 'Barra',
    'Barbell (from floor)': 'Barra (desde el suelo)',
    'Belt Squat': 'Belt squat',
    'Bodyweight': 'Peso corporal',
    'Cable': 'Polea',
    'Dumbbell': 'Mancuerna',
    'Machine': 'Máquina',
    'Nordic Bench': 'Banco nórdico',
    'Sled': 'Trineo',
    'Smith Machine': 'Máquina Smith',
    // Cardio machines and how they are used
    'Climb': 'Subida',
    'Cycling': 'Bicicleta',
    'Elliptical': 'Elíptica',
    'Erg': 'Ergómetro',
    'Row': 'Remo',
    'Run': 'Carrera',
    'Ski pull': 'Tirón de esquí',
    'Step machine': 'Escaladora',
    'Steady': 'Ritmo constante',
    'Treadmill': 'Cinta',
};

/** A catalog exercise name in the chosen language. */
export function localizeExerciseName(name: string, language: Language): string {
    return language === 'es' ? ES_EXERCISE_NAMES[name] ?? name : name;
}

/** One word or phrase of the catalog: a group, piece of equipment, muscle or day focus. */
export function localizeTerm(term: string, language: Language): string {
    return language === 'es' ? ES_TERMS[term] ?? term : term;
}

/** "Compound • Back/Biceps • Barbell" → "Compuesto • Espalda/Bíceps • Barra". */
export function localizeDescription(description: string, language: Language): string {
    if (language === 'en') return description;
    return description
        .split(' • ')
        .map((part) => ES_TERMS[part] ?? part.split('/').map((piece) => localizeTerm(piece, language)).join('/'))
        .join(' • ');
}

const DELOAD_SUFFIX = ' (Deload)';

/** Planned day names: "Day 2", "Push B", "Day 1 (Deload)". */
export function localizeDayName(name: string, language: Language): string {
    const isDeload = name.endsWith(DELOAD_SUFFIX);
    const base = isDeload ? name.slice(0, -DELOAD_SUFFIX.length) : name;
    const suffix = isDeload ? translate(language, 'day.deloadSuffix') : '';

    const numbered = /^Day (\d+)$/.exec(base);
    if (numbered) return translate(language, 'day.n', { n: numbered[1] }) + suffix;

    const lettered = /^(.+) ([A-Z])$/.exec(base);
    if (lettered) return `${localizeTerm(lettered[1], language)} ${lettered[2]}${suffix}`;

    return localizeTerm(base, language) + suffix;
}

const PRESCRIPTION = /^(\d+) sets? • (.+) reps @ (\d+) RIR$/;

/**
 * "3 sets • 8-12 reps @ 2 RIR" in the chosen language. Rebuilt from its numbers,
 * so a deload's single set reads "1 set", not "1 sets".
 */
export function localizePrescription(prescription: string, language: Language): string {
    const match = PRESCRIPTION.exec(prescription);
    if (!match) return prescription;
    const [, sets, reps, rir] = match;
    return translate(language, 'prescription.line', {
        sets: translatePlural(language, 'prescription.sets', Number(sets)),
        reps,
        rir,
    });
}

/** A training focus, split or progression model, as stored on a mesocycle. */
export function localizeFocus(focus: string, language: Language): string {
    return translateIfKnown(language, `focus.${focus}`) ?? focus;
}

export function localizeSplit(split: string, language: Language): string {
    return translateIfKnown(language, `split.${split}`) ?? split;
}

export function localizeProgression(model: string, language: Language): string {
    return translateIfKnown(language, `progression.${model}`) ?? model;
}
