import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

// ── Mocks ──────────────────────────────────────────────────────

// Mock expo-router
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
    useRouter: () => ({ replace: mockReplace, dismissTo: mockDismissTo, back: mockBack, canGoBack: () => true }),
}));

// Native-only modules
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

// Mock @expo/vector-icons
jest.mock('@expo/vector-icons', () => {
    const { View, Text } = require('react-native');
    return {
        Ionicons: (props: any) => (
            <View testID={props.testID}>
                <Text>{props.name}</Text>
            </View>
        ),
    };
});

// Mock timer store — we control isRunning and getElapsedMs per test
let mockElapsedMs = 0;
let mockIsRunning = true;
const mockToggle = jest.fn();
const mockEndWarmup = jest.fn();
const mockStart = jest.fn();
const mockStop = jest.fn();

jest.mock('../../src/store/timerStore', () => {
    const useTimerStore = () => ({
        getElapsedMs: () => mockElapsedMs,
        isRunning: mockIsRunning,
        toggle: mockToggle,
    });
    useTimerStore.getState = () => ({ endWarmup: mockEndWarmup, start: mockStart, stop: mockStop });
    return { useTimerStore };
});

// Mock workout draft store (called with a selector)
const mockClearDraft = jest.fn();
jest.mock('../../src/store/workoutDraftStore', () => ({
    useWorkoutDraftStore: (selector: (state: unknown) => unknown) => selector({
        draft: {
            title: 'Push Hypertrophy',
            week: '1',
            dayId: 'd1',
            dayName: 'Day 1',
            isDeload: false,
            exercises: [],
        },
        clearDraft: mockClearDraft,
    }),
}));

// Mock BackHandler
jest.mock('react-native/Libraries/Utilities/BackHandler', () => ({
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
}));

import WarmupScreen from '../../app/workout/warmup';
import * as dialog from '../../src/store/dialogStore';

const WARMUP_MS = 10 * 60 * 1000;

describe('WarmupScreen', () => {
    beforeEach(() => {
        mockElapsedMs = 0;
        mockIsRunning = true;
        jest.clearAllMocks();
    });

    /** Presses the button of the last dialog with this label. */
    const pressAlertButton = (label: string) => {
        const calls = (dialog.showDialog as jest.Mock).mock.calls;
        const buttons = calls[calls.length - 1][2] as { text: string; onPress?: () => void }[];
        buttons.find((button) => button.text === label)?.onPress?.();
    };

    it('disables the "Start Workout" button while timer is running or paused with time remaining', () => {
        // Case 1: timer running with time remaining
        mockElapsedMs = 5 * 60 * 1000;
        mockIsRunning = true;

        const { getByTestId, rerender } = render(<WarmupScreen />);
        const button = getByTestId('start-workout-button');
        expect(button.props.accessibilityState?.disabled ?? button.props.disabled).toBe(true);

        // Case 2: timer paused with time remaining
        mockIsRunning = false;
        rerender(<WarmupScreen />);
        const buttonPaused = getByTestId('start-workout-button');
        expect(buttonPaused.props.accessibilityState?.disabled ?? buttonPaused.props.disabled).toBe(true);
    });

    it('shows the pause overlay when isRunning is false and timer has time remaining', () => {
        mockElapsedMs = 3 * 60 * 1000; // 7 min remaining
        mockIsRunning = false; // paused

        const { getByTestId, queryByTestId } = render(<WarmupScreen />);

        // Overlay should be visible
        expect(getByTestId('pause-overlay')).toBeTruthy();
        expect(getByTestId('pause-play-icon')).toBeTruthy();

        // Verify overlay is NOT shown when running
        mockIsRunning = true;
        const { queryByTestId: queryRunning } = render(<WarmupScreen />);
        expect(queryRunning('pause-overlay')).toBeNull();
    });

    it('calls toggle() when tapping the screen', () => {
        mockElapsedMs = 2 * 60 * 1000;
        mockIsRunning = true;

        const { getByTestId } = render(<WarmupScreen />);

        // Tap the screen
        fireEvent.press(getByTestId('warmup-screen'));

        expect(mockToggle).toHaveBeenCalledTimes(1);
    });

    it('opens the logger and ends the warm-up when Start Workout is pressed', () => {
        mockElapsedMs = WARMUP_MS;

        const { getByTestId } = render(<WarmupScreen />);
        fireEvent.press(getByTestId('start-workout-button'));

        expect(mockEndWarmup).toHaveBeenCalledTimes(1);
        expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)/workout');
    });

    it('skips the warm-up only after confirming', () => {
        jest.spyOn(dialog, 'showDialog');
        mockElapsedMs = 2 * 60 * 1000;

        const { getByTestId } = render(<WarmupScreen />);
        fireEvent.press(getByTestId('skip-warmup-button'));
        expect(mockDismissTo).not.toHaveBeenCalled();

        pressAlertButton('Skip');
        expect(mockEndWarmup).toHaveBeenCalledTimes(1);
        expect(mockStart).toHaveBeenCalledTimes(1);
        expect(mockDismissTo).toHaveBeenCalledWith('/(tabs)/workout');
    });

    it('cancels the workout after confirming', () => {
        jest.spyOn(dialog, 'showDialog');
        mockElapsedMs = 2 * 60 * 1000;

        const { getByTestId } = render(<WarmupScreen />);
        fireEvent.press(getByTestId('cancel-workout-button'));
        expect(mockClearDraft).not.toHaveBeenCalled();

        pressAlertButton('Cancel Workout');
        expect(mockStop).toHaveBeenCalledTimes(1);
        expect(mockClearDraft).toHaveBeenCalledTimes(1);
        expect(mockBack).toHaveBeenCalledTimes(1);
    });

    describe('progress ring', () => {
        // Same geometry as the screen: 240 px ring, 10 px stroke.
        const CIRCUMFERENCE = 2 * Math.PI * ((240 - 10) / 2);
        const dashOffset = (getByTestId: (id: string) => { props: Record<string, unknown> }) =>
            Number(getByTestId('warmup-progress-arc').props.strokeDashoffset);

        it('draws no arc before the warm-up starts', () => {
            mockElapsedMs = 0;
            const { queryByTestId } = render(<WarmupScreen />);
            expect(queryByTestId('warmup-progress-arc')).toBeNull();
        });

        it('fills in step with the elapsed time', () => {
            mockElapsedMs = 30 * 1000; // 5% of ten minutes
            const early = render(<WarmupScreen />);
            expect(dashOffset(early.getByTestId)).toBeCloseTo(CIRCUMFERENCE * 0.95, 1);
            early.unmount();

            mockElapsedMs = WARMUP_MS / 2;
            const half = render(<WarmupScreen />);
            expect(dashOffset(half.getByTestId)).toBeCloseTo(CIRCUMFERENCE / 2, 1);
            half.unmount();

            mockElapsedMs = WARMUP_MS;
            const done = render(<WarmupScreen />);
            expect(dashOffset(done.getByTestId)).toBeCloseTo(0, 1);
        });
    });

    it('shows the warm-up icon while running and hides it when paused', () => {
        mockElapsedMs = 60 * 1000;
        mockIsRunning = true;
        const running = render(<WarmupScreen />);
        expect(running.getByTestId('warmup-icon')).toBeTruthy();
        running.unmount();

        mockIsRunning = false;
        const paused = render(<WarmupScreen />);
        expect(paused.queryByTestId('warmup-icon')).toBeNull();
    });

    it('hides Skip once the warm-up is over', () => {
        mockElapsedMs = WARMUP_MS + 1000;

        const { queryByTestId } = render(<WarmupScreen />);
        expect(queryByTestId('skip-warmup-button')).toBeNull();
    });
});
