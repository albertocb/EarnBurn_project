import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { SessionRing } from '../../src/components/SessionRing';
import { useTimerStore } from '../../src/store/timerStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';

jest.mock('expo-haptics', () => ({
    impactAsync: jest.fn(() => Promise.resolve()),
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const SIZE = 280;
// The tap area is the circle inside the main ring: 66 of the ring's 200 units, scaled.
const CENTER = { nativeEvent: { locationX: 92, locationY: 92 } };
const CORNER = { nativeEvent: { locationX: 2, locationY: 2 } };

const startSession = (elapsedMs: number) => {
    useTimerStore.setState({ isRunning: true, startedAtMs: NOW - elapsedMs, accumulatedMs: 0, warmupMs: 10 * MIN });
};
const startRest = (elapsedMs: number, goalMs = 2 * MIN) => {
    useWorkoutDraftStore.setState({ rest: { startedAtMs: NOW - elapsedMs, goalMs } });
};

describe('SessionRing', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: NOW });
        useWorkoutDraftStore.setState({ rest: null });
        startSession(38 * MIN);
    });
    afterEach(() => jest.useRealTimers());

    it('keeps counting with nobody touching the screen', () => {
        startRest(10_000);
        const { getByTestId, getByText } = render(<SessionRing size={SIZE} />);
        expect(getByTestId('rest-time').props.children).toBe('0:10');
        expect(getByText('Session 00:38:00')).toBeTruthy();

        act(() => jest.advanceTimersByTime(5_000));
        expect(getByTestId('rest-time').props.children).toBe('0:15');
        expect(getByText('Session 00:38:05')).toBeTruthy();
    });

    it('shows the session time, warm-up included', () => {
        const { getByTestId, getByText } = render(<SessionRing size={SIZE} />);
        expect(getByText('Session')).toBeTruthy();
        expect(getByTestId('session-time').props.children).toBe('00:38:00');
    });

    it('shows the time past the hour', () => {
        startSession(72 * MIN);
        const { getByText } = render(<SessionRing size={SIZE} />);
        expect(getByText('+12 min')).toBeTruthy();
    });

    it('counts a rest up towards its goal, and says ready once there', () => {
        startRest(72_000);
        const { getByTestId, getByText, rerender } = render(<SessionRing size={SIZE} />);
        expect(getByText('Rest')).toBeTruthy();
        expect(getByTestId('rest-time').props.children).toBe('1:12');
        expect(getByText('goal 2:00')).toBeTruthy();

        act(() => startRest(154_000));
        rerender(<SessionRing size={SIZE} />);
        expect(getByText('Ready')).toBeTruthy();
        expect(getByTestId('rest-time').props.children).toBe('2:34');
    });

    it('ends a rest on a double tap inside the ring, not on a single tap', () => {
        startRest(30_000);
        const { getByTestId } = render(<SessionRing size={SIZE} />);
        const ring = getByTestId('session-ring-tap');

        fireEvent.press(ring, CENTER);
        expect(useWorkoutDraftStore.getState().rest).not.toBeNull();

        act(() => {
            fireEvent.press(ring, CENTER);
        });
        expect(useWorkoutDraftStore.getState().rest).toBeNull();
    });

    it('ignores taps outside the ring', () => {
        startRest(30_000);
        const { getByTestId } = render(<SessionRing size={SIZE} />);
        const ring = getByTestId('session-ring-tap');

        fireEvent.press(ring, CORNER);
        fireEvent.press(ring, CORNER);
        expect(useWorkoutDraftStore.getState().rest).not.toBeNull();
    });

    it('two taps far apart in time do not end the rest', () => {
        startRest(30_000);
        const { getByTestId } = render(<SessionRing size={SIZE} />);
        const ring = getByTestId('session-ring-tap');

        fireEvent.press(ring, CENTER);
        act(() => jest.advanceTimersByTime(1_000));
        fireEvent.press(ring, CENTER);

        expect(useWorkoutDraftStore.getState().rest).not.toBeNull();
    });

    it('pauses and resumes the session on a long press', () => {
        const { getByTestId, getByText } = render(<SessionRing size={SIZE} />);

        act(() => {
            fireEvent(getByTestId('session-ring-tap'), 'longPress');
        });
        expect(useTimerStore.getState().isRunning).toBe(false);
        expect(getByText('Paused')).toBeTruthy();
        expect(getByText('Hold the ring to resume')).toBeTruthy();

        act(() => {
            fireEvent(getByTestId('session-ring-tap'), 'longPress');
        });
        expect(useTimerStore.getState().isRunning).toBe(true);
    });
});
