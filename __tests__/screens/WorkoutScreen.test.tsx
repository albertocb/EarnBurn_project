import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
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
jest.mock('../../src/repositories/workoutRepository', () => ({
    workoutRepository: {
        getRecentPerformance: (names: string[]) => mockRecentPerformance(names),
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

/** Presses the button of the last Alert with this label. */
const pressAlertButton = (label: string) => {
    const calls = (Alert.alert as jest.Mock).mock.calls;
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
        jest.spyOn(Alert, 'alert').mockImplementation(() => { });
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

        expect(Alert.alert).toHaveBeenLastCalledWith('1 exercise not done', expect.any(String), expect.any(Array));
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

describe('WorkoutScreen: discomfort', () => {
    beforeEach(() => {
        jest.spyOn(Alert, 'alert').mockImplementation(() => { });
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
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const kneeReport = (fields: Record<string, unknown>) => ({
        id: 'old1', sessionId: 's1', date: daysAgo(3), kind: 'exercise', exerciseName: 'Barbell Squat',
        region: 'knee', side: 'right', ...fields,
    });

    beforeEach(() => {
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
    });
});
