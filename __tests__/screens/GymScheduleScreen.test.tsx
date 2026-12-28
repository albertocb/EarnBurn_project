import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { DEFAULT_GYM_SCHEDULE } from '../../src/training/gymReminders';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

const mockRequestPermission = jest.fn();
jest.mock('../../src/services/gymReminderService', () => ({
    requestGymReminderPermission: () => mockRequestPermission(),
    openExactAlarmSettings: jest.fn(),
}));

import GymScheduleScreen from '../../app/gym-schedule';

describe('GymScheduleScreen', () => {
    beforeEach(() => {
        useSettingsStore.setState({ language: 'es' });
        useGymScheduleStore.setState({ ...DEFAULT_GYM_SCHEDULE });
        mockRequestPermission.mockReset();
    });

    it('asks for the start time before it says anything, and the first press goes to noon', () => {
        const screen = render(<GymScheduleScreen />);
        expect(screen.getByTestId('gym-start-value')).toHaveTextContent('00:00');
        expect(screen.getByTestId('gym-preview')).toHaveTextContent('Elige a qué hora empiezas para recibir los avisos');

        fireEvent.press(screen.getByTestId('gym-start-increase'));
        expect(screen.getByTestId('gym-start-value')).toHaveTextContent('12:00');
    });

    it('steps over 00:00, which means not chosen', () => {
        useGymScheduleStore.setState({ sessionStart: 23 * 60 + 45 });
        const screen = render(<GymScheduleScreen />);
        fireEvent.press(screen.getByTestId('gym-start-increase'));
        expect(screen.getByTestId('gym-start-value')).toHaveTextContent('00:15');
        fireEvent.press(screen.getByTestId('gym-start-decrease'));
        expect(screen.getByTestId('gym-start-value')).toHaveTextContent('23:45');
    });

    it('shows when to get ready and leave, and follows the trip and the start time', () => {
        useGymScheduleStore.setState({ sessionStart: 10 * 60 });
        const screen = render(<GymScheduleScreen />);
        expect(screen.getByTestId('gym-preview')).toHaveTextContent('Prepárate a las 09:30 · Sal a las 09:45');

        fireEvent.press(screen.getByTestId('gym-travel-increase'));
        expect(screen.getByTestId('gym-travel-value')).toHaveTextContent('20 min');
        fireEvent.press(screen.getByTestId('gym-start-decrease'));
        expect(screen.getByTestId('gym-start-value')).toHaveTextContent('09:45');
        expect(screen.getByTestId('gym-preview')).toHaveTextContent('Prepárate a las 09:10 · Sal a las 09:25');
    });

    it('toggles gym days', () => {
        const screen = render(<GymScheduleScreen />);
        fireEvent.press(screen.getByTestId('gym-day-2'));
        expect(useGymScheduleStore.getState().weekdays).toEqual([1, 2, 3, 5]);
        fireEvent.press(screen.getByTestId('gym-day-1'));
        expect(useGymScheduleStore.getState().weekdays).toEqual([2, 3, 5]);
    });

    it('takes the days as chosen once confirmed or tapped, reminders off', () => {
        const screen = render(<GymScheduleScreen />);
        fireEvent.press(screen.getByText('Estos son mis días'));
        expect(useGymScheduleStore.getState().daysChosen).toBe(true);
        expect(useGymScheduleStore.getState().enabled).toBe(false);
        expect(screen.queryByText('Estos son mis días')).toBeNull();

        act(() => useGymScheduleStore.setState({ daysChosen: false }));
        fireEvent.press(screen.getByTestId('gym-day-2'));
        expect(useGymScheduleStore.getState().daysChosen).toBe(true);
    });

    it('turns the reminders on only once notifications are allowed', async () => {
        mockRequestPermission.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        const screen = render(<GymScheduleScreen />);

        await act(async () => {
            fireEvent(screen.getByTestId('gym-enabled'), 'valueChange', true);
        });
        expect(useGymScheduleStore.getState().enabled).toBe(false);

        await act(async () => {
            fireEvent(screen.getByTestId('gym-enabled'), 'valueChange', true);
        });
        await waitFor(() => expect(useGymScheduleStore.getState().enabled).toBe(true));
    });
});
