import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { exercises } from '../../src/data/exercises';
import { useTimerStore } from '../../src/store/timerStore';
import { DraftExercise, useWorkoutDraftStore } from '../../src/store/workoutDraftStore';

const mockNavigate = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate, push: mockPush }) }));

const mockSaveWorkout = jest.fn((_workout: unknown) => Promise.resolve());
const mockDiscomfortSince = jest.fn((): Promise<unknown[]> => Promise.resolve([]));
const mockLoggedExercises = jest.fn((): Promise<{ exerciseName: string; date: string }[]> => Promise.resolve([]));
const mockRecentPerformance = jest.fn((_names: string[]): Promise<Record<string, unknown>> => Promise.resolve({}));
const mockBestMaxes = jest.fn((): Promise<Record<string, number>> => Promise.resolve({}));
jest.mock('../../src/repositories/workoutRepository', () => ({
    workoutRepository: {
        getRecentPerformance: (names: string[]) => mockRecentPerformance(names),
        getBestEstimatedMaxes: () => mockBestMaxes(),
        getLoggedExercisesSince: () => mockLoggedExercises(),
        getDiscomfortSince: () => mockDiscomfortSince(),
        saveWorkout: (workout: unknown) => mockSaveWorkout(workout),
    },
}));
jest.mock('../../src/store/userStore', () => ({
    useUserStore: (selector: (state: unknown) => unknown) => selector({ profile: { units: 'metric' } }),
}));

jest.mock('@expo/vector-icons', () => {
    const { Text } = require('react-native');
    return { Ionicons: (props: { name: string }) => <Text>{props.name}</Text> };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('expo-haptics', () => ({
    impactAsync: jest.fn(() => Promise.resolve()),
    notificationAsync: jest.fn(() => Promise.resolve()),
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
    NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('expo-keep-awake', () => ({
    activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
    deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));

import WorkoutScreen from '../../app/(tabs)/workout';
import * as dialog from '../../src/store/dialogStore';

const byName = (name: string) => exercises.find((exercise) => exercise.name === name)!;

const exercise = (key: string, name: string): DraftExercise => ({
    key,
    id: byName(name).id,
    name,
    description: '',
    prescription: '',
    numSets: 2,
    targetReps: '8-12',
    restSeconds: 120,
    plannedExerciseId: key,
});

/** Presses the button of the last dialog with this label. */
const pressAlertButton = (label: string) => {
    const calls = (dialog.showDialog as jest.Mock).mock.calls;
    const buttons = calls[calls.length - 1][2] as { text: string; onPress?: () => void }[];
    act(() => {
        buttons.find((button) => button.text === label)?.onPress?.();
    });
};

type SavedWorkout = {
    skipped: { exerciseName: string; reason: string }[];
    discomfort: Record<string, unknown>[];
    followUps: { reportId: string; nextMorning: string }[];
    dayStatus: { status: string; totalExercises: number; completedExercises: number; skippedExercises: number };
};
const saved = () => mockSaveWorkout.mock.calls[0][0] as SavedWorkout;

/** Renders the screen and lets last session's numbers load. */
const renderScreen = async () => {
    const screen = render(<WorkoutScreen />);
    await act(async () => { });
    return screen;
};

describe('WorkoutScreen: exercises not done and swaps', () => {
    beforeEach(() => {
        jest.spyOn(dialog, 'showDialog').mockImplementation(() => { });
        mockSaveWorkout.mockClear();
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 40 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        useWorkoutDraftStore.getState().setDraft({
            title: 'Push',
            week: '1',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [exercise('p1', 'Bench Press'), exercise('p2', 'Lateral Raise')],
        });
        useWorkoutDraftStore.getState().updateSet('p1', 0, { weight: '80', reps: '8', completed: true });
    });

    it('asks about exercises left untouched, and saves them as out of time in one tap', async () => {
        const { getByText } = await renderScreen();
        fireEvent.press(getByText('Finish Workout'));

        expect(dialog.showDialog).toHaveBeenLastCalledWith('1 exercise not done', expect.any(String), expect.any(Array));
        pressAlertButton('Out of time');

        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(saved().skipped).toEqual([expect.objectContaining({ exerciseName: 'Lateral Raise', reason: 'time' })]);
        expect(saved().dayStatus).toMatchObject({ status: 'completed', totalExercises: 2, completedExercises: 1, skippedExercises: 1 });
    });

    it('can still save the day as incomplete, with no reason', async () => {
        const { getByText } = await renderScreen();
        fireEvent.press(getByText('Finish Workout'));
        pressAlertButton('Save Without Reason');

        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(saved().skipped).toEqual([]);
        expect(saved().dayStatus).toMatchObject({ status: 'partial', skippedExercises: 0 });
    });

    it('marks an exercise as not done from its options, with the reason picked', async () => {
        const { getByTestId, getByText } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-p2'));
        fireEvent.press(getByTestId('skip-unwell'));

        expect(getByText('Not done · Discomfort or low energy')).toBeTruthy();

        fireEvent.press(getByText('Finish Workout'));
        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(saved().skipped).toEqual([expect.objectContaining({ exerciseName: 'Lateral Raise', reason: 'unwell' })]);
        expect(saved().dayStatus.status).toBe('completed');
    });

    it('once done, saves the time up to the last set unless all of it is picked', async () => {
        const session = () => (mockSaveWorkout.mock.calls.at(-1)![0] as { session: { durationMs: number } }).session;
        const end = () => act(() => {
            useTimerStore.setState({ lastSetMs: 25 * 60_000 });
            useTimerStore.getState().beginReview();
        });
        const { getByText, getByTestId, queryByTestId } = await renderScreen();
        expect(queryByTestId('review-finish')).toBeNull();
        end();
        expect(getByText('25 min')).toBeTruthy();
        fireEvent.press(getByTestId('review-full'));
        expect(Math.round(useTimerStore.getState().getElapsedMs() / 60_000)).toBe(40);
        fireEvent.press(getByTestId('review-proposed'));
        fireEvent.press(getByTestId('review-finish'));
        pressAlertButton('Out of time');
        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(session().durationMs).toBe(25 * 60_000);
    });

    it('swaps an exercise for today from its options', async () => {
        const { getByTestId, getByLabelText, getByText } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-p2'));
        fireEvent.press(getByLabelText(/^Swap for /));
        // Last session's numbers load again, for the new exercise.
        await act(async () => { });

        const swapped = useWorkoutDraftStore.getState().draft!.exercises[1];
        expect(swapped.name).not.toBe('Lateral Raise');
        expect(getByText('Swapped today, instead of Lateral Raise')).toBeTruthy();
    });
});

describe('WorkoutScreen: coming back from a break', () => {
    beforeEach(() => {
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 10 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            'Bench Press': [{ date: monthAgo, sets: [{ weight: 100, reps: 8 }, { weight: 100, reps: 7 }] }],
        }));
        useWorkoutDraftStore.getState().setDraft({
            title: 'Push',
            week: '2',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [exercise('p1', 'Bench Press'), exercise('p2', 'Lateral Raise')],
        });
    });

    afterEach(() => {
        mockRecentPerformance.mockImplementation(() => Promise.resolve({}));
    });

    it('offers a lighter weight, and logs it when a blank set is ticked', async () => {
        const { getByText, getAllByPlaceholderText, getAllByText, getByLabelText } = await renderScreen();

        expect(getByText(/^4 weeks without this exercise: start around 80 kg, 20% under your last weight/)).toBeTruthy();
        expect(getAllByPlaceholderText('80')).toHaveLength(2);
        // "Previous" still shows what was really lifted.
        expect(getAllByText(/^100 kg × [78]$/)).toHaveLength(2);
        // An exercise never logged starts further from failure.
        expect(getByText(/^New exercise: .* Stop 2 more reps short of failure than planned\.$/)).toBeTruthy();

        fireEvent.press(getByLabelText('Bench Press set 1 done'));
        expect(useWorkoutDraftStore.getState().sets.p1[0]).toMatchObject({ weight: '80', reps: '8', completed: true });
    });

    it('starts over after half a year, and spots a variant of a movement trained lately', async () => {
        const longAgo = new Date(Date.now() - 200 * 86_400_000).toISOString();
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            'Bench Press': [{ date: longAgo, sets: [{ weight: 100, reps: 8 }] }],
        }));
        mockLoggedExercises.mockImplementation(() => Promise.resolve([
            { exerciseName: 'Cable Lateral Raise', date: new Date(Date.now() - 4 * 86_400_000).toISOString() },
        ]));
        const { getByText, queryAllByPlaceholderText } = await renderScreen();

        expect(getByText(/^New exercise: .* Stop 2 more reps short of failure than planned\.$/)).toBeTruthy();
        // The old weight no longer applies, so it is not offered.
        expect(queryAllByPlaceholderText('100')).toHaveLength(0);
        expect(getByText('New variant of a movement you already train. Stop 1 more rep short of failure than planned.')).toBeTruthy();
        mockLoggedExercises.mockImplementation(() => Promise.resolve([]));
    });

    it('keeps the deload advice on a deload week', async () => {
        useWorkoutDraftStore.setState((state) => ({ draft: { ...state.draft!, isDeload: true } }));
        const { getByText, getAllByPlaceholderText } = await renderScreen();

        expect(getByText(/^Deload: go lighter than last time/)).toBeTruthy();
        expect(getAllByPlaceholderText('100')).toHaveLength(2);
    });
});

describe('WorkoutScreen: the reps progression asks for', () => {
    beforeEach(() => {
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 10 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        // Two sessions back: past the easing-in of a new exercise.
        const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            'Pull Up': [
                { date: daysAgo(4), sets: [{ weight: 0, reps: 10 }, { weight: 0, reps: 9 }] },
                { date: daysAgo(8), sets: [{ weight: 0, reps: 9 }, { weight: 0, reps: 8 }] },
            ],
            'Bench Press': [
                { date: daysAgo(4), sets: [{ weight: 80, reps: 10 }, { weight: 80, reps: 12 }] },
                { date: daysAgo(8), sets: [{ weight: 77.5, reps: 10 }, { weight: 77.5, reps: 10 }] },
            ],
        }));
        useWorkoutDraftStore.getState().setDraft({
            title: 'Upper',
            week: '2',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            progressionModel: 'Linear',
            exercises: [exercise('u1', 'Pull Up'), exercise('u2', 'Bench Press')],
        });
    });

    afterEach(() => {
        mockRecentPerformance.mockImplementation(() => Promise.resolve({}));
    });

    it('offers one more rep a set on a bodyweight exercise, and logs it when the set is ticked', async () => {
        const { getByLabelText, getByText } = await renderScreen();

        expect(getByText('Add a rep per set over last session.')).toBeTruthy();
        expect(getByLabelText('Pull Up set 1 reps').props.placeholder).toBe('11');
        expect(getByLabelText('Pull Up set 2 reps').props.placeholder).toBe('10');

        fireEvent.press(getByLabelText('Pull Up set 1 done'));
        expect(useWorkoutDraftStore.getState().sets.u1[0]).toMatchObject({ reps: '11', completed: true });
    });

    it('keeps last time\'s reps while a new exercise eases in', async () => {
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            'Pull Up': [{ date: new Date(Date.now() - 4 * 86_400_000).toISOString(), sets: [{ weight: 0, reps: 10 }] }],
        }));
        const { getByLabelText, getAllByText } = await renderScreen();

        expect(getAllByText(/^Second session with this exercise\./).length).toBeGreaterThan(0);
        expect(getByLabelText('Pull Up set 1 reps').props.placeholder).toBe('10');
    });

    it('keeps last time\'s reps where the weight goes up instead', async () => {
        const { getByLabelText, getByText } = await renderScreen();

        expect(getByText('Add a small jump in weight over last session.')).toBeTruthy();
        expect(getByLabelText('Bench Press set 1 reps').props.placeholder).toBe('10');
        expect(getByLabelText('Bench Press set 2 reps').props.placeholder).toBe('12');
    });
});

describe('WorkoutScreen: numbers that cannot be right', () => {
    beforeEach(() => {
        jest.spyOn(dialog, 'showDialog').mockImplementation(() => { });
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 10 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        useWorkoutDraftStore.getState().setDraft({
            title: 'Lower',
            week: '1',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [exercise('l1', 'Leg Curl')],
        });
        useWorkoutDraftStore.getState().updateSet('l1', 0, { weight: '15', reps: '10', completed: true });
    });

    it('refuses what no set can hold, and says why', async () => {
        const { getByLabelText, getByText } = await renderScreen();

        fireEvent.changeText(getByLabelText('Leg Curl set 2 weight in kg'), '1500');
        fireEvent.changeText(getByLabelText('Leg Curl set 2 reps'), '10');
        fireEvent.press(getByLabelText('Leg Curl set 2 done'));

        expect(getByText('No set goes past 1000 kg or 300 reps: check the numbers.')).toBeTruthy();
        expect(useWorkoutDraftStore.getState().sets.l1[1].completed).toBe(false);
    });

    it('asks about a likely typo, and logs it only when confirmed', async () => {
        const { getByLabelText } = await renderScreen();

        fireEvent.changeText(getByLabelText('Leg Curl set 2 weight in kg'), '150');
        fireEvent.changeText(getByLabelText('Leg Curl set 2 reps'), '10');
        fireEvent.press(getByLabelText('Leg Curl set 2 done'));

        const calls = (dialog.showDialog as jest.Mock).mock.calls;
        expect(calls[calls.length - 1].slice(0, 2)).toEqual([
            'Is this right?',
            '150 kg is 10 times your heaviest set of this exercise, today or last time (15 kg).',
        ]);
        pressAlertButton('Fix it');
        expect(useWorkoutDraftStore.getState().sets.l1[1].completed).toBe(false);

        fireEvent.press(getByLabelText('Leg Curl set 2 done'));
        pressAlertButton('Yes, it is right');
        expect(useWorkoutDraftStore.getState().sets.l1[1]).toMatchObject({ weight: '150', reps: '10', completed: true });
    });
});

describe('WorkoutScreen: discomfort', () => {
    beforeEach(() => {
        jest.spyOn(dialog, 'showDialog').mockImplementation(() => { });
        mockSaveWorkout.mockClear();
        mockPush.mockClear();
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 20 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        useWorkoutDraftStore.getState().setDraft({
            title: 'Push',
            week: '1',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [exercise('p1', 'Bench Press'), exercise('p2', 'Lateral Raise')],
        });
        useWorkoutDraftStore.getState().updateSet('p1', 0, { weight: '80', reps: '8', completed: true });
        useWorkoutDraftStore.getState().updateSet('p2', 0, { weight: '10', reps: '12', completed: true });
    });

    afterEach(() => {
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([]));
    });

    it("opens the figure from an exercise's options", async () => {
        const { getByTestId } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-p2'));
        fireEvent.press(getByTestId('report-discomfort'));

        expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/discomfort', params: { kind: 'exercise', exerciseKey: 'p2' } });
    });

    it('shows a report on its exercise, and saves it with the workout', async () => {
        useWorkoutDraftStore.getState().saveDiscomfort({
            id: 'r1', kind: 'exercise', exerciseKey: 'p1', exerciseName: 'Bench Press',
            region: 'elbow', side: 'left', spot: 'inside', intensity: 'moderate',
        });
        const { getByTestId, getByText } = await renderScreen();

        expect(getByText("Left elbow · Inside (golfer's elbow spot) · Moderate")).toBeTruthy();
        fireEvent.press(getByTestId('discomfort-r1'));
        expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/discomfort', params: { id: 'r1' } });

        fireEvent.press(getByText('Finish Workout'));
        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(saved().discomfort).toEqual([{
            id: 'r1', kind: 'exercise', exerciseName: 'Bench Press', region: 'elbow', side: 'left', spot: 'inside', intensity: 'moderate',
        }]);
    });

    it('starts with no questions when nothing was reported lately', async () => {
        const { queryByTestId } = await renderScreen();
        expect(queryByTestId('discomfort-check-in')).toBeNull();
    });

    it('asks how last time went and about the early signs, and saves the answers', async () => {
        const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([
            { id: 'old1', sessionId: 's0', date: twoDaysAgo, kind: 'exercise', exerciseName: 'Squat', region: 'knee', side: 'right' },
        ]));
        const { getByTestId, getByText, queryByTestId } = await renderScreen();

        expect(getByText('Right knee, last time: was it back to normal the next morning?')).toBeTruthy();
        fireEvent.press(getByTestId('follow-up-old1-worse'));
        fireEvent.press(getByTestId('check-in-morning-no'));
        fireEvent.press(getByTestId('check-in-spot-yes'));
        expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/discomfort', params: { kind: 'spot' } });

        fireEvent.press(getByTestId('check-in-dismiss'));
        expect(queryByTestId('discomfort-check-in')).toBeNull();

        fireEvent.press(getByText('Finish Workout'));
        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(saved().followUps).toEqual([{ reportId: 'old1', nextMorning: 'worse' }]);
    });
});

describe('WorkoutScreen: what discomfort changes', () => {
    // One clock for the whole test: a report and the sets of its session must share their date to the millisecond.
    let now = Date.now();
    const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
    const kneeReport = (fields: Record<string, unknown>) => ({
        id: 'old1', sessionId: 's1', date: daysAgo(3), kind: 'exercise', exerciseName: 'Barbell Squat',
        region: 'knee', side: 'right', ...fields,
    });

    beforeEach(() => {
        now = Date.now();
        mockSaveWorkout.mockClear();
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 10 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            'Barbell Squat': [{ date: daysAgo(3), sets: [{ weight: 100, reps: 8 }, { weight: 100, reps: 8 }] }],
            'Bench Press': [{ date: daysAgo(3), sets: [{ weight: 60, reps: 8 }, { weight: 60, reps: 8 }] }],
        }));
        mockLoggedExercises.mockImplementation(() => Promise.resolve([
            { exerciseName: 'Barbell Squat', date: daysAgo(3) },
            { exerciseName: 'Bench Press', date: daysAgo(3) },
        ]));
        useWorkoutDraftStore.getState().setDraft({
            title: 'Full body',
            week: '2',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [exercise('l1', 'Barbell Squat'), exercise('p1', 'Bench Press')],
        });
    });

    afterEach(() => {
        mockRecentPerformance.mockImplementation(() => Promise.resolve({}));
        mockLoggedExercises.mockImplementation(() => Promise.resolve([]));
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([]));
    });

    it('takes 20 % off where it hurt a lot, and leaves the rest alone', async () => {
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([kneeReport({ intensity: 'severe' })]));
        const { getByTestId, getAllByPlaceholderText, queryByTestId } = await renderScreen();

        expect(getByTestId('advice-l1').props.children).toBe(
            "Right knee: it hurt a lot last time. Today 20% less load (already filled in), or your usual load with one set fewer. No increases until it's fine 2 sessions in a row."
        );
        expect(getAllByPlaceholderText('80')).toHaveLength(2);
        // The bench press does not load the knee: last time's numbers, and its usual advice.
        expect(getAllByPlaceholderText('60')).toHaveLength(2);
        expect(queryByTestId('advice-p1')).toBeNull();
    });

    it("lowers today's numbers when this morning's answer says it was not fine", async () => {
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([kneeReport({ intensity: 'mild' })]));
        const { getByTestId, queryByTestId } = await renderScreen();
        expect(queryByTestId('advice-l1')).toBeNull();

        fireEvent.press(getByTestId('follow-up-old1-same'));
        expect(getByTestId('advice-l1').props.children).toMatch(/^Right knee: it wasn't back to normal the next morning\. Today 20% less/);
    });

    it('holds the weight after moderate discomfort, instead of advising more', async () => {
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([kneeReport({ intensity: 'moderate', nextMorning: 'fine' })]));
        const { getByTestId, getAllByPlaceholderText } = await renderScreen();

        expect(getByTestId('advice-l1').props.children).toBe('Right knee: moderate discomfort last time. Today, no more weight than last time.');
        expect(getAllByPlaceholderText('100')).toHaveLength(2);
    });

    it('suggests stopping an exercise that hurts a lot today, and marks it as not done on request', async () => {
        useWorkoutDraftStore.getState().saveDiscomfort({
            id: 'r1', kind: 'exercise', exerciseKey: 'l1', exerciseName: 'Barbell Squat', region: 'knee', side: 'left', intensity: 'severe',
        });
        const { getByTestId, getByText } = await renderScreen();

        expect(getByText('Strong discomfort: better not to go on with this exercise today.')).toBeTruthy();
        fireEvent.press(getByTestId('stop-skip-l1'));
        expect(useWorkoutDraftStore.getState().draft!.exercises[0].skipReason).toBe('unwell');
    });

    it('suggests a physiotherapist when a zone is still there after two weeks of less load', async () => {
        mockDiscomfortSince.mockImplementation(() => Promise.resolve([
            kneeReport({ id: 'a', sessionId: 's0', date: daysAgo(18), intensity: 'severe', nextMorning: 'worse' }),
            kneeReport({ id: 'b', sessionId: 's1', date: daysAgo(3), intensity: 'mild', nextMorning: 'fine' }),
        ]));
        const { getByText, getByTestId } = await renderScreen();

        expect(getByTestId('physio-card')).toBeTruthy();
        expect(getByText('Right knee: still there after 2 weeks with less load.')).toBeTruthy();
        fireEvent.press(getByText('Warning signs'));
        expect(getByTestId('red-flags')).toBeTruthy();
        fireEvent.press(getByTestId('physio-history'));
        expect(mockPush).toHaveBeenCalledWith('/discomfort/history');
    });
});

describe('WorkoutScreen: holds', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const hold = (key: string, name: string): DraftExercise => {
        const protocol = byName(name).hold!;
        return { ...exercise(key, name), numSets: protocol.sets, restSeconds: protocol.restSeconds, hold: protocol };
    };
    const startDraft = (exercises: DraftExercise[]) => useWorkoutDraftStore.getState().setDraft({
        title: 'Lower', week: '2', dayId: 'd1', dayName: 'Day A', mesocycleId: 'm1', exercises,
    });
    const row = (key: string, index: number) => useWorkoutDraftStore.getState().sets[key][index];

    beforeEach(() => {
        jest.useFakeTimers();
        mockSaveWorkout.mockClear();
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 10 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        // Two sessions back, so today is past the first ones of a new exercise.
        const session = (days: number) => ({
            date: daysAgo(days),
            sets: Array.from({ length: 4 }, () => ({ weight: 40, reps: 1, seconds: 20 })),
        });
        mockRecentPerformance.mockImplementation(() => Promise.resolve({ 'Isometric Knee Extension': [session(3), session(6)] }));
        mockLoggedExercises.mockImplementation(() => Promise.resolve([
            { exerciseName: 'Isometric Knee Extension', date: daysAgo(3) },
            { exerciseName: 'Isometric Knee Extension', date: daysAgo(6) },
        ]));
        startDraft([hold('h1', 'Isometric Knee Extension')]);
    });

    afterEach(() => {
        jest.useRealTimers();
        mockRecentPerformance.mockImplementation(() => Promise.resolve({}));
        mockLoggedExercises.mockImplementation(() => Promise.resolve([]));
    });

    it('asks for seconds instead of reps, with how to pick the load and what to change', async () => {
        const { getAllByText, getByLabelText, getByTestId, getByText } = await renderScreen();

        expect(getByText('4 sets • 20 s hold')).toBeTruthy();
        expect(getByTestId('hold-effort-h1').props.children).toMatch(/one you could hold for about 40 s/);
        expect(getByText(/^The same 20 s as always/)).toBeTruthy();
        expect(getAllByText('40 kg × 20 s')).toHaveLength(4);
        expect(getByLabelText('Isometric Knee Extension set 1 seconds').props.placeholder).toBe('20');
        expect(getByLabelText('Isometric Knee Extension set 1 weight in kg').props.placeholder).toBe('40');
    });

    it('counts a set down, ticks it with the seconds held, and shows the weight against last time', async () => {
        const { getByLabelText, getByTestId, getByText, queryByTestId } = await renderScreen();
        fireEvent.changeText(getByLabelText('Isometric Knee Extension set 1 weight in kg'), '42.5');
        fireEvent.press(getByText('Start set 1 · 20 s'));

        expect(getByTestId('hold-timer-label').props.children).toBe('Get ready');
        act(() => jest.advanceTimersByTime(3500));
        expect(getByTestId('hold-timer-label').props.children).toBe('Hold');
        expect(getByTestId('hold-timer-count').props.children).toBe(20);

        act(() => jest.advanceTimersByTime(20_000));
        expect(queryByTestId('hold-timer')).toBeNull();
        expect(row('h1', 0)).toEqual({ weight: '42.5', reps: '1', seconds: '20', completed: true });
        expect(useWorkoutDraftStore.getState().rest?.goalMs).toBe(60_000);
        expect(getByTestId('hold-vs-last-h1').props.children).toBe('Compared with last time: +2.5 kg');
        expect(getByText('Start set 2 · 20 s')).toBeTruthy();

        fireEvent.press(getByText('Finish Workout'));
        await act(async () => { });
        const sets = (mockSaveWorkout.mock.calls[0][0] as { sets: unknown[] }).sets;
        expect(sets).toEqual([expect.objectContaining({ exerciseName: 'Isometric Knee Extension', weight: 42.5, reps: 1, holdSeconds: 20 })]);
    });

    it('keeps what was held when stopped early, and nothing when stopped while getting ready', async () => {
        const { getByTestId, getByText, queryByTestId } = await renderScreen();

        fireEvent.press(getByText('Start set 1 · 20 s'));
        act(() => jest.advanceTimersByTime(1000));
        fireEvent.press(getByTestId('hold-timer-stop'));
        expect(queryByTestId('hold-timer')).toBeNull();
        expect(row('h1', 0)).toEqual({ weight: '', reps: '', completed: false });

        fireEvent.press(getByText('Start set 1 · 20 s'));
        act(() => jest.advanceTimersByTime(3000 + 12_400));
        fireEvent.press(getByTestId('hold-timer-stop'));
        expect(row('h1', 0)).toEqual({ weight: '40', reps: '1', seconds: '12', completed: true });
    });

    it('counts the contractions of the calf protocol, with a pause between them', async () => {
        startDraft([hold('c1', 'Isometric Calf Raise')]);
        const { getByTestId, getByText } = await renderScreen();
        expect(getByText('5 sets • 4 × 3 s, 3 s apart')).toBeTruthy();
        // Never done before: the first session stays below the effort shown.
        expect(getByText(/^New exercise: .* Today stay 2 points of RPE below the effort shown\.$/)).toBeTruthy();

        fireEvent.press(getByText('Start set 1 · 4 × 3 s'));
        act(() => jest.advanceTimersByTime(7000));
        expect(getByTestId('hold-timer-label').props.children).toBe('Let go');
        expect(getByText('1 of 4')).toBeTruthy();

        act(() => jest.advanceTimersByTime(6000));
        fireEvent.press(getByTestId('hold-timer-stop'));
        // Stopped after the second contraction: two are logged, at 0 kg against the pins.
        expect(row('c1', 0)).toEqual({ weight: '0', reps: '2', seconds: '3', completed: true });
    });

    it('brings the sets and rest of a hold swapped in for an exercise of reps', async () => {
        startDraft([exercise('l1', 'Leg Extension')]);
        const { getByLabelText, getByTestId } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-l1'));
        fireEvent.press(getByLabelText('Swap for Isometric Knee Extension'));
        await act(async () => { });

        const swapped = useWorkoutDraftStore.getState().draft!.exercises[0];
        expect(swapped).toMatchObject({ name: 'Isometric Knee Extension', restSeconds: 60, hold: { seconds: 20 } });
        expect(useWorkoutDraftStore.getState().sets.l1).toHaveLength(4);
        expect(getByLabelText('Isometric Knee Extension set 4 seconds')).toBeTruthy();
    });
});

describe('WorkoutScreen: MyoReps', () => {
    const situps = 'Shallow Decline Weighted Sit-Ups';
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
    const restGoal = () => useWorkoutDraftStore.getState().rest?.goalMs;
    const savedSets = () =>
        (mockSaveWorkout.mock.calls[0][0] as { sets: { setOrder: number; weight: number; reps: number; setKind?: string }[] }).sets
            .map(({ setOrder, weight, reps, setKind }) => [setOrder, weight, reps, setKind]);

    const start = (overrides: Partial<DraftExercise> = {}, name = situps) => {
        useWorkoutDraftStore.getState().setDraft({
            title: 'Legs',
            week: '3',
            dayId: 'd1',
            dayName: 'Day A',
            mesocycleId: 'm1',
            exercises: [{ ...exercise('c1', name), numSets: 3, targetReps: '10-15', restSeconds: 75, targetRir: 2, ...overrides }],
        });
    };

    beforeEach(() => {
        jest.spyOn(dialog, 'showDialog').mockImplementation(() => { });
        mockSaveWorkout.mockClear();
        useTimerStore.setState({ isRunning: true, startedAtMs: Date.now() - 40 * 60_000, accumulatedMs: 0, warmupMs: 600_000 });
        // Two recent sessions: the exercise is no longer new, so nothing eases it in.
        mockRecentPerformance.mockImplementation(() => Promise.resolve({
            [situps]: [
                { date: daysAgo(3), sets: [{ weight: 10, reps: 18, minis: [6, 5, 5, 4, 3] }] },
                { date: daysAgo(7), sets: [{ weight: 10, reps: 17, minis: [5, 5, 4, 4] }] },
            ],
            'Bench Press': [
                { date: daysAgo(3), sets: [{ weight: 80, reps: 8 }] },
                { date: daysAgo(7), sets: [{ weight: 80, reps: 8 }] },
            ],
        }));
    });

    afterAll(() => mockRecentPerformance.mockImplementation(() => Promise.resolve({})));

    it('logs the activation and the mini-sets up to the total, with short pauses, and saves every part', async () => {
        start();
        const { getByTestId, getByText, getByLabelText } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-c1'));
        fireEvent.press(getByTestId('myo-toggle'));

        // Three straight sets become two MyoReps sets. Last time's 41 asks for 45 in set 1;
        // set 2, not done last time, starts from 40.
        expect(getByText('2 MyoReps sets • 15–20 + mini-sets to 40–45')).toBeTruthy();
        expect(getByText('Beat last time: a rep more in the activation, up to 20, and 40–45 reps in all.')).toBeTruthy();
        expect(getByText('BW+10 kg × 18+23')).toBeTruthy();

        // A blank activation logs what progression asks for: last time's weight, one rep more.
        fireEvent.press(getByLabelText(`${situps} set 1 done`));
        expect(useWorkoutDraftStore.getState().sets.c1[0]).toMatchObject({ weight: '10', reps: '19', completed: true });
        expect(restGoal()).toBe(15_000);
        expect(getByText('19 of 45 reps · mini-set 1 next')).toBeTruthy();

        // A mini-set needs its reps.
        fireEvent.press(getByLabelText(`${situps} set 1 mini-set 1 done`));
        expect(getByText('Enter the reps of the mini-set before ticking it.')).toBeTruthy();

        for (const [n, reps] of [[1, '7'], [2, '6'], [3, '5'], [4, '5']] as const) {
            fireEvent.changeText(getByLabelText(`${situps} set 1 mini-set ${n} reps`), reps);
            fireEvent.press(getByLabelText(`${situps} set 1 mini-set ${n} done`));
            expect(restGoal()).toBe(15_000);
        }
        expect(getByText('42 of 45 reps · mini-set 5 next')).toBeTruthy();
        fireEvent.changeText(getByLabelText(`${situps} set 1 mini-set 5 reps`), '3');
        fireEvent.press(getByLabelText(`${situps} set 1 mini-set 5 done`));

        // The total is reached: the set ends and the full rest starts.
        expect(getByText('45 of 45 reps: goal reached.')).toBeTruthy();
        expect(getByText('Mini-sets: 7 · 6 · 5 · 5 · 3')).toBeTruthy();
        expect(restGoal()).toBe(75_000);

        // The second set ends by hand after one mini-set, as when technique breaks.
        fireEvent.changeText(getByLabelText(`${situps} set 2 extra weight in kg, optional`), '10');
        fireEvent.changeText(getByLabelText(`${situps} set 2 reps`), '15');
        fireEvent.press(getByLabelText(`${situps} set 2 done`));
        fireEvent.changeText(getByLabelText(`${situps} set 2 mini-set 1 reps`), '4');
        fireEvent.press(getByLabelText(`${situps} set 2 mini-set 1 done`));
        fireEvent.press(getByTestId('myo-end-2'));
        expect(getByText('19 of 40 reps: ended by hand.')).toBeTruthy();

        fireEvent.press(getByText('Finish Workout'));
        await waitFor(() => expect(mockSaveWorkout).toHaveBeenCalledTimes(1));
        expect(savedSets()).toEqual([
            [0, 10, 19, 'myo-activation'],
            [1, 10, 7, 'myo-mini'],
            [2, 10, 6, 'myo-mini'],
            [3, 10, 5, 'myo-mini'],
            [4, 10, 5, 'myo-mini'],
            [5, 10, 3, 'myo-mini'],
            [6, 10, 15, 'myo-activation'],
            [7, 10, 4, 'myo-mini'],
        ]);
    });

    it('takes the last mini-set back to fix it', async () => {
        start();
        const { getByTestId, getByLabelText, getByText } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-c1'));
        fireEvent.press(getByTestId('myo-toggle'));
        fireEvent.press(getByLabelText(`${situps} set 1 done`));
        fireEvent.changeText(getByLabelText(`${situps} set 1 mini-set 1 reps`), '2');
        fireEvent.press(getByLabelText(`${situps} set 1 mini-set 1 done`));
        expect(getByText('21 of 45 reps: the last mini-set fell under 3, so the set ends here.')).toBeTruthy();

        fireEvent.press(getByTestId('myo-undo-1'));
        expect(getByLabelText(`${situps} set 1 mini-set 1 reps`).props.value).toBe('2');
    });

    it('offers no numbers for straight sets after a MyoReps session', async () => {
        start();
        const { getByText, getByLabelText } = await renderScreen();

        // 18 reps in an activation close to failure say nothing about sets of 10-15.
        expect(getByText('Last time was MyoReps: pick the extra weight, if any, for 10-15 reps.')).toBeTruthy();
        expect(getByText('BW+10 kg × 18+23')).toBeTruthy();
        expect(getByLabelText(`${situps} set 1 reps`).props.placeholder).toBe('reps');
    });

    it('waits for the weeks close to failure', async () => {
        start({ targetRir: 3 });
        const { getByTestId, getByText } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-c1'));

        expect(getByText('Only in weeks at 2 RIR or closer to failure; this one asks for 3.')).toBeTruthy();
        fireEvent.press(getByTestId('myo-toggle'));
        expect(useWorkoutDraftStore.getState().draft!.exercises[0].myo).toBeUndefined();
    });

    it('is not offered on a free-weight compound', async () => {
        start({}, 'Bench Press');
        const { getByTestId, queryByTestId } = await renderScreen();
        fireEvent.press(getByTestId('exercise-options-c1'));
        expect(queryByTestId('myo-toggle')).toBeNull();
    });
});
