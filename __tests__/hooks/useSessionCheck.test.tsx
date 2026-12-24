import { act, render } from '@testing-library/react-native';
import React from 'react';
import { AppState } from 'react-native';
import Storage from 'expo-sqlite/kv-store';

type Response = { actionIdentifier: string; notification: { request: { identifier: string; content: { data: unknown } } } };
const mockSchedule = jest.fn((_request: { content: { data: { askedAbout: number } }; trigger: { date: number } }) => Promise.resolve('id'));
const mockCancel = jest.fn((_id: string) => Promise.resolve());
const mockDismiss = jest.fn((_id: string) => Promise.resolve());
let mockGranted = true;
let mockLast: Response | null = null;
let mockRespond: (response: Response) => void = () => { };
jest.mock('expo-notifications', () => ({
    AndroidImportance: {},
    AndroidNotificationVisibility: {},
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: () => Promise.resolve({ granted: mockGranted, canAskAgain: true }),
    requestPermissionsAsync: () => Promise.resolve({ granted: mockGranted }),
    setNotificationChannelAsync: () => Promise.resolve(),
    setNotificationCategoryAsync: () => Promise.resolve(),
    scheduleNotificationAsync: (request: never) => mockSchedule(request),
    cancelScheduledNotificationAsync: (id: string) => mockCancel(id),
    dismissNotificationAsync: (id: string) => mockDismiss(id),
    getLastNotificationResponse: () => mockLast,
    clearLastNotificationResponse: () => { mockLast = null; },
    addNotificationResponseReceivedListener: (listener: typeof mockRespond) => {
        mockRespond = listener;
        return { remove: jest.fn() };
    },
}));
const mockDismissTo = jest.fn();
const mockNavigate = jest.fn();
let mockOverTabs = false;
jest.mock('expo-router', () => ({
    router: {
        canDismiss: () => mockOverTabs,
        dismissTo: (path: string) => mockDismissTo(path),
        navigate: (path: string) => mockNavigate(path),
    },
}));
jest.mock('expo-haptics', () => ({ notificationAsync: () => Promise.resolve(), NotificationFeedbackType: {} }));
jest.mock('../../src/repositories/workoutRepository', () => ({ workoutRepository: { getSessionsSince: () => Promise.resolve([]) } }));

import { useSessionCheck } from '../../src/hooks/useSessionCheck';
import { answerWithoutScreen } from '../../src/services/sessionCheckService';
import { useDialogStore } from '../../src/store/dialogStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { useTimerStore } from '../../src/store/timerStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';

const MIN = 60_000;
const START = new Date('2026-12-24T12:30:00Z').getTime();

let changeAppState: ((state: string) => void)[] = [];
const goTo = (state: string) => act(async () => {
    (AppState as { currentState: string }).currentState = state;
    changeAppState.forEach((listener) => listener(state));
});
/** Time with the app in sight: its timers run. */
const pass = async (minutes: number) => {
    await act(async () => { await jest.advanceTimersByTimeAsync(minutes * MIN); });
    // What that rendered may start timers of its own, such as the one before a dialog.
    await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
};
/** Time with the app closed or in the background: only the wall clock moves. */
const away = async (minutes: number) => {
    await goTo('background');
    jest.setSystemTime(Date.now() + minutes * MIN);
};
const back = async () => {
    await goTo('active');
    await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
};
const tick = (index: number) => act(async () => {
    useWorkoutDraftStore.getState().updateSet('p1', index, { weight: '80', reps: '8', completed: true });
});
const dialog = () => useDialogStore.getState().queue[0];
const press = (text: string) => act(async () => {
    const { id, buttons } = dialog();
    useDialogStore.getState().close(id);
    buttons.find((button) => button.text === text)!.onPress!();
});
const answer = (actionIdentifier: string, askedAbout: unknown): Response => ({
    actionIdentifier,
    notification: { request: { identifier: 'session-check', content: { data: { askedAbout } } } },
});
const minutesOnClock = () => useTimerStore.getState().getElapsedMs() / MIN;
const lastScheduled = () => mockSchedule.mock.calls.at(-1)![0];

const Host = () => {
    useSessionCheck(true);
    return null;
};

/** A workout begun at 12:30 with its last set ticked at minute 50. */
const trainUntil50 = async () => {
    render(<Host />);
    await pass(50);
    await tick(0);
    await pass(0.1);
};

describe('useSessionCheck', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: START });
        jest.clearAllMocks();
        mockLast = null;
        mockOverTabs = false;
        mockGranted = true;
        changeAppState = [];
        (AppState as { currentState: string }).currentState = 'active';
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
            changeAppState.push(listener as (state: string) => void);
            return { remove: () => { changeAppState = changeAppState.filter((item) => item !== listener); } } as never;
        });
        useDialogStore.setState({ queue: [] });
        useSettingsStore.setState({ sessionCheck: true });
        useWorkoutDraftStore.getState().setDraft({
            title: 'Push', week: '1', dayId: 'd1', dayName: 'Day A',
            exercises: [{
                key: 'p1', id: 'x', name: 'Bench Press', description: '', prescription: '', numSets: 3, targetReps: '8', restSeconds: 90,
            }],
        });
        useTimerStore.getState().stop();
        useTimerStore.getState().start();
    });
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it('schedules the question from the last thing touched, and moves it when a set is ticked', async () => {
        await trainUntil50();
        expect(lastScheduled().trigger.date).toBe(START + 75 * MIN);
        await pass(20);
        await tick(1);
        await pass(0.1);
        expect(lastScheduled().trigger.date).toBeGreaterThanOrEqual(START + 85 * MIN);
        expect(lastScheduled().content.data.askedAbout).toBe(useTimerStore.getState().lastActivityAtMs);
    });

    it('asks inside the app when it is in sight, and goes on with all the time counted', async () => {
        await trainUntil50();
        await pass(24);
        expect(dialog()).toBeUndefined();
        await pass(2);
        expect(dialog().title).toBe('Still training?');
        await press('Still training');
        expect(minutesOnClock()).toBeCloseTo(76, 0);
        // Not again until 25 more minutes idle.
        await pass(24);
        expect(dialog()).toBeUndefined();
        await pass(2);
        expect(dialog().title).toBe('Still training?');
    });

    it('pauses without an answer in the app, and replaces the question', async () => {
        await trainUntil50();
        useWorkoutDraftStore.getState().startRest(90);
        await pass(41);
        expect(useDialogStore.getState().queue.map(({ title }) => title)).toEqual(['The clock was paused']);
        expect(minutesOnClock()).toBeCloseTo(50, 0);
        expect(useWorkoutDraftStore.getState().rest).toBeNull();
    });

    it('opened hours later, the clock stands where it was left, with the sets kept', async () => {
        await trainUntil50();
        await away(10_000);
        await back();
        expect(dialog().title).toBe('The clock was paused');
        expect(dialog().message).toContain('50 min');
        expect(minutesOnClock()).toBeCloseTo(50, 0);
        await press('Keep training');
        await pass(5);
        expect(minutesOnClock()).toBeCloseTo(55, 0);
        expect(useWorkoutDraftStore.getState().sets.p1[0].completed).toBe(true);
    });

    it('"I\'m done" on the notification opens the workout with the time up to the last set', async () => {
        await trainUntil50();
        const { askedAbout } = lastScheduled().content.data;
        await away(30);
        await act(async () => { mockRespond(answer('done', askedAbout)); });
        await back();
        // Among the tabs, dismissTo would do nothing.
        expect(mockNavigate).toHaveBeenCalledWith('/(tabs)/workout');
        expect(mockDismissTo).not.toHaveBeenCalled();
        expect(dialog()).toBeUndefined();
        expect(minutesOnClock()).toBeCloseTo(50, 1);
        expect(useTimerStore.getState().review!.fullMs / MIN).toBeCloseTo(80, 0);
        expect(useWorkoutDraftStore.getState().draft).not.toBeNull();

        // Going on after all brings the whole time back.
        act(() => useTimerStore.getState().confirmTraining());
        expect(minutesOnClock()).toBeCloseTo(80, 0);
    });

    it('"Still training" on the notification counts without opening the app, once', async () => {
        await trainUntil50();
        const { askedAbout } = lastScheduled().content.data;
        await away(30);
        await act(async () => { mockRespond(answer('still', askedAbout)); });
        expect(mockNavigate).not.toHaveBeenCalled();
        const answeredAt = Date.now();
        expect(useTimerStore.getState().lastActivityAtMs).toBe(answeredAt);
        expect(lastScheduled().trigger.date).toBe(answeredAt + 25 * MIN);

        // The same answer arriving again later is old news.
        jest.setSystemTime(answeredAt + 10 * MIN);
        await act(async () => { mockRespond(answer('still', askedAbout)); });
        expect(useTimerStore.getState().lastActivityAtMs).toBe(answeredAt);
    });

    it('"I\'m done" from a screen over the tabs goes back to the workout', async () => {
        mockOverTabs = true;
        await trainUntil50();
        await pass(26);
        await press("I'm done");
        expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)/workout');
        expect(useTimerStore.getState().review).not.toBeNull();
    });

    it('answered without screens, reads what the app saved instead of what it remembers', async () => {
        const screen = render(<Host />);
        await pass(50);
        await tick(0);
        const askedAbout = useTimerStore.getState().lastActivityAtMs;
        const saved = ['earnburn.timer', 'earnburn.workout'].map((key) => [key, Storage.getItemSync(key)!]);

        // With the screens running, the task leaves it to them.
        jest.setSystemTime(START + 80 * MIN);
        await act(async () => { await answerWithoutScreen('still', askedAbout); });
        expect(useTimerStore.getState().lastActivityAtMs).toBe(askedAbout);

        // Without them, in a context that remembers an older workout.
        screen.unmount();
        useTimerStore.setState({ lastActivityAtMs: START });
        useWorkoutDraftStore.setState({ sets: {} });
        saved.forEach(([key, value]) => Storage.setItemSync(key, value));
        await answerWithoutScreen('still', askedAbout);
        expect(useTimerStore.getState()).toMatchObject({ isRunning: true, stillTraining: true, lastActivityAtMs: START + 80 * MIN });
        expect(useWorkoutDraftStore.getState().sets.p1[0].completed).toBe(true);
    });

    it('does nothing when turned off, nor with the clock paused by hand', async () => {
        useSettingsStore.setState({ sessionCheck: false });
        await trainUntil50();
        await pass(100);
        expect(mockSchedule).not.toHaveBeenCalled();
        expect(dialog()).toBeUndefined();
        expect(minutesOnClock()).toBeCloseTo(150, 0);

        await act(async () => {
            useTimerStore.getState().pause();
            useSettingsStore.setState({ sessionCheck: true });
        });
        await pass(100);
        expect(dialog()).toBeUndefined();
        expect(minutesOnClock()).toBeCloseTo(150, 0);
    });

    it('still asks inside the app without permission to notify', async () => {
        mockGranted = false;
        await trainUntil50();
        await pass(26);
        expect(mockSchedule).not.toHaveBeenCalled();
        expect(dialog().title).toBe('Still training?');
    });
});
