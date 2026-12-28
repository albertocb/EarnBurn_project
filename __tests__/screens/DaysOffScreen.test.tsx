import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { DEFAULT_GYM_SCHEDULE } from '../../src/training/gymReminders';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

import DaysOffScreen from '../../app/days-off';

const marked = () => useGymScheduleStore.getState().daysOff;

describe('DaysOffScreen', () => {
    beforeEach(() => {
        // Monday 14 Dec 2026.
        jest.useFakeTimers({ now: new Date(2026, 11, 14, 8, 0) });
        useSettingsStore.setState({ language: 'es' });
        useGymScheduleStore.setState({ ...DEFAULT_GYM_SCHEDULE });
    });
    afterEach(() => jest.useRealTimers());

    it('marks and clears a single day, but not one gone by', () => {
        const screen = render(<DaysOffScreen />);
        expect(screen.getByTestId('days-off-month')).toHaveTextContent('Diciembre de 2026');
        fireEvent.press(screen.getByTestId('day-2026-12-25'));
        expect(marked()).toEqual(['2026-12-25']);
        fireEvent.press(screen.getByTestId('day-2026-12-25'));
        expect(marked()).toEqual([]);
        fireEvent.press(screen.getByTestId('day-2026-12-13'));
        expect(marked()).toEqual([]);
    });

    it('marks several days in a row across months, and clears them from the list', () => {
        const screen = render(<DaysOffScreen />);
        fireEvent.press(screen.getByTestId('days-off-mode-range'));
        fireEvent.press(screen.getByTestId('day-2026-12-30'));
        expect(marked()).toEqual([]);
        expect(screen.getByTestId('days-off-hint')).toHaveTextContent(/Ahora toca el último día/);
        fireEvent.press(screen.getByTestId('days-off-next'));
        fireEvent.press(screen.getByTestId('day-2027-01-02'));
        expect(marked()).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
        expect(screen.getByText('4 días')).toBeTruthy();

        fireEvent.press(screen.getByTestId('days-off-remove-2026-12-30'));
        expect(marked()).toEqual([]);
    });

    it('goes from this month to the same one next year', () => {
        const screen = render(<DaysOffScreen />);
        fireEvent.press(screen.getByTestId('days-off-previous'));
        expect(screen.getByTestId('days-off-month')).toHaveTextContent('Diciembre de 2026');
        for (let i = 0; i < 14; i++) fireEvent.press(screen.getByTestId('days-off-next'));
        expect(screen.getByTestId('days-off-month')).toHaveTextContent('Diciembre de 2027');
    });
});
