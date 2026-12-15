import { DraftWorkout, useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { MYO_PROTOCOL } from '../../src/training/myoReps';

const draft = (): DraftWorkout => ({
    title: 'Push',
    week: '1',
    dayId: 'd1',
    dayName: 'Day A',
    mesocycleId: 'm1',
    exercises: [
        {
            key: 'p1', id: 'bench-press', name: 'Bench Press', description: '', prescription: '3 sets',
            numSets: 3, targetReps: '8-12', restSeconds: 120, plannedExerciseId: 'p1',
        },
        {
            key: 'p2', id: 'lateral-raise', name: 'Lateral Raise', description: '', prescription: '3 sets',
            numSets: 3, targetReps: '12-15', restSeconds: 75, plannedExerciseId: 'p2',
        },
    ],
});

const dumbbellPress = { id: 'db-press', name: 'Dumbbell Press', description: 'Flat', restSeconds: 120 };
const store = () => useWorkoutDraftStore.getState();

describe('workout draft: swaps, skips and rests', () => {
    beforeEach(() => store().setDraft(draft()));

    it('swaps an exercise in place for today when none of its sets is done', () => {
        store().updateSet('p1', 0, { weight: '80', reps: '8' });
        store().swapExercise('p1', dumbbellPress);

        const exercises = store().draft!.exercises;
        expect(exercises.map((exercise) => exercise.key)).toEqual(['p1', 'p2']);
        expect(exercises[0]).toMatchObject({ id: 'db-press', name: 'Dumbbell Press', plannedId: 'bench-press', numSets: 3 });
        // Numbers typed for the bench press mean nothing for the new exercise.
        expect(store().sets.p1).toEqual(Array(3).fill({ weight: '', reps: '', completed: false }));
    });

    it('undoes a swap by swapping back to the planned exercise', () => {
        store().swapExercise('p1', dumbbellPress);
        store().swapExercise('p1', { id: 'bench-press', name: 'Bench Press', description: '', restSeconds: 120 });

        expect(store().draft!.exercises[0]).toMatchObject({ id: 'bench-press', plannedId: undefined });
    });

    it('keeps the sets already done with the old exercise and moves the rest to the new one', () => {
        store().updateSet('p1', 0, { weight: '80', reps: '8', completed: true });
        store().updateSet('p1', 1, { weight: '80', reps: '7', completed: true });
        store().swapExercise('p1', dumbbellPress);

        const exercises = store().draft!.exercises;
        expect(exercises.map((exercise) => [exercise.key, exercise.name, exercise.plannedExerciseId])).toEqual([
            ['p1', 'Bench Press', 'p1'],
            ['p1~db-press', 'Dumbbell Press', 'p1'],
            ['p2', 'Lateral Raise', 'p2'],
        ]);
        expect(store().sets.p1.map((log) => log.completed)).toEqual([true, true]);
        expect(store().sets['p1~db-press']).toHaveLength(1);
    });

    it('marks an exercise as not done, with a reason, and back', () => {
        store().skipExercise('p2', 'time');
        expect(store().draft!.exercises[1].skipReason).toBe('time');

        store().unskipExercise('p2');
        expect(store().draft!.exercises[1].skipReason).toBeUndefined();
    });

    it('counts a rest up from now, towards the suggested rest', () => {
        const before = Date.now();
        store().startRest(90);
        const { rest } = store();
        expect(rest?.goalMs).toBe(90_000);
        expect(rest!.startedAtMs).toBeGreaterThanOrEqual(before);

        store().clearRest();
        expect(store().rest).toBeNull();
    });
});

describe('workout draft: discomfort and the check-in', () => {
    beforeEach(() => store().setDraft(draft()));

    it('adds a report, replaces it by id and removes it', () => {
        store().saveDiscomfort({ id: 'r1', kind: 'exercise', exerciseKey: 'p1', exerciseName: 'Bench Press', region: 'elbow', side: 'left', intensity: 'mild' });
        store().saveDiscomfort({ id: 'r2', kind: 'morning', region: 'knee', side: 'right' });
        store().saveDiscomfort({ id: 'r1', kind: 'exercise', exerciseKey: 'p1', exerciseName: 'Bench Press', region: 'elbow', side: 'left', intensity: 'severe' });

        expect(store().discomfort.map((report) => [report.id, report.intensity])).toEqual([['r1', 'severe'], ['r2', undefined]]);
        store().removeDiscomfort('r1');
        expect(store().discomfort.map((report) => report.id)).toEqual(['r2']);
    });

    it('keeps the check-in answers, the same one for every report of a zone', () => {
        store().answerFollowUp(['old1', 'old2'], 'worse');
        store().answerCheckIn({ noMorning: true });
        expect(store().checkIn).toEqual({ followUps: { old1: 'worse', old2: 'worse' }, noMorning: true });
    });

    it('starts every workout with no reports and no answers', () => {
        store().saveDiscomfort({ id: 'r1', kind: 'spot', region: 'lowerBack' });
        store().answerCheckIn({ dismissed: true });
        store().setDraft(draft());
        expect(store().discomfort).toEqual([]);
        expect(store().checkIn).toEqual({ followUps: {} });
    });
});

describe('workout draft: MyoReps', () => {
    beforeEach(() => store().setDraft(draft()));

    const empty = { weight: '', reps: '', completed: false };

    it('turns three straight sets into two MyoReps sets, and back', () => {
        store().updateSet('p2', 0, { weight: '8' });
        store().setMyo('p2', MYO_PROTOCOL);

        expect(store().draft!.exercises[1].myo).toEqual(MYO_PROTOCOL);
        expect(store().draft!.exercises[1].numSets).toBe(3);
        expect(store().sets.p2).toEqual([empty, empty]);

        store().setMyo('p2', undefined);
        expect(store().draft!.exercises[1].myo).toBeUndefined();
        expect(store().sets.p2).toEqual([empty, empty, empty]);
    });

    it('changes nothing once a set of the exercise is ticked', () => {
        store().updateSet('p2', 0, { weight: '8', reps: '15', completed: true });
        store().setMyo('p2', MYO_PROTOCOL);

        expect(store().draft!.exercises[1].myo).toBeUndefined();
        expect(store().sets.p2).toHaveLength(3);
    });

    it('keeps the mini-sets with their set', () => {
        store().setMyo('p2', MYO_PROTOCOL);
        store().updateSet('p2', 0, { weight: '8', reps: '18', completed: true });
        store().updateSet('p2', 0, { minis: ['6', '5'], nextMini: '4' });

        expect(store().sets.p2[0]).toEqual({ weight: '8', reps: '18', completed: true, minis: ['6', '5'], nextMini: '4' });
    });

    it('a swap ends MyoReps and gives back the straight sets left', () => {
        store().setMyo('p2', MYO_PROTOCOL);
        store().swapExercise('p2', { id: 'cable-raise', name: 'Cable Lateral Raise', description: '', restSeconds: 75 });

        expect(store().draft!.exercises[1]).toMatchObject({ name: 'Cable Lateral Raise', myo: undefined });
        expect(store().sets.p2).toHaveLength(3);

        // One MyoReps set done stands for two of the three straight sets.
        store().setDraft(draft());
        store().setMyo('p2', MYO_PROTOCOL);
        store().updateSet('p2', 0, { weight: '8', reps: '18', completed: true, minis: ['6'] });
        store().swapExercise('p2', { id: 'cable-raise', name: 'Cable Lateral Raise', description: '', restSeconds: 75 });

        expect(store().draft!.exercises[1]).toMatchObject({ key: 'p2', myo: MYO_PROTOCOL });
        expect(store().sets.p2).toHaveLength(1);
        expect(store().draft!.exercises[2]).toMatchObject({ key: 'p2~cable-raise', myo: undefined });
        expect(store().sets['p2~cable-raise']).toEqual([empty]);
    });
});
