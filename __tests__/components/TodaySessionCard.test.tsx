import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useProgramStore } from '../../src/store/programStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { DEFAULT_GYM_SCHEDULE } from '../../src/training/gymReminders';

jest.mock('expo-router', () => {
    const { useEffect } = jest.requireActual('react');
    return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
jest.mock('../../src/repositories/programRepository', () => ({ programRepository: {} }));
const mockGetStatuses = jest.fn();
jest.mock('../../src/repositories/workoutDayStatusRepository', () => ({
    workoutDayStatusRepository: { getAllStatuses: () => mockGetStatuses() },
}));

import { TodaySessionCard } from '../../src/components/TodaySessionCard';

describe('TodaySessionCard', () => {
    beforeEach(() => {
        // Monday 14 Dec 2026, 08:00. Gym on Monday, Wednesday and Friday at 10:00.
        jest.useFakeTimers({ now: new Date(2026, 11, 14, 8, 0) });
        mockGetStatuses.mockReset().mockResolvedValue([]);
        useSettingsStore.setState({ language: 'es' });
        useGymScheduleStore.setState({ ...DEFAULT_GYM_SCHEDULE, enabled: true, sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15 });
        useProgramStore.setState({
            activeMacrocycleId: 'macro',
            macrocycles: [{
                id: 'macro', name: 'Plan', startDate: '2026-12-01T10:00:00.000Z',
                mesocycles: [{
                    id: 'a', name: 'Block', weeks: 4, focus: 'Hypertrophy', progressionModel: 'Linear',
                    splitStrategy: 'Upper/Lower', sessionsPerWeek: 4, volumeRamp: false, targetRir: 1,
                }],
            }],
        });
    });
    afterEach(() => jest.useRealTimers());

    it('skips today and takes it back', async () => {
        const { findByText, getByText } = render(<TodaySessionCard />);
        expect(await findByText('Hoy toca Torso A')).toBeTruthy();
        expect(getByText('Empiezas a las 10:00')).toBeTruthy();

        fireEvent.press(getByText('Hoy no entreno'));
        expect(useGymScheduleStore.getState().skippedDay).toBe('2026-12-14');
        expect(getByText('Hoy no entrenas')).toBeTruthy();
        expect(getByText('Torso A pasa a tu próximo día de gimnasio, el miércoles.')).toBeTruthy();

        fireEvent.press(getByText('Deshacer'));
        expect(useGymScheduleStore.getState().skippedDay).toBeNull();
        expect(getByText('Hoy toca Torso A')).toBeTruthy();
    });

    it('does not skip the new day from a card left open since yesterday', async () => {
        const { findByText, queryByText } = render(<TodaySessionCard />);
        const button = await findByText('Hoy no entreno');
        jest.setSystemTime(new Date(2026, 11, 15, 0, 5));
        fireEvent.press(button);
        await waitFor(() => expect(queryByText('Hoy no entreno')).toBeNull());
        expect(useGymScheduleStore.getState().skippedDay).toBeNull();
    });

    it('is not there once trained, nor without a schedule', async () => {
        mockGetStatuses.mockResolvedValue([
            { mesocycleId: 'a', week: '1', dayId: 'day-1', status: 'completed', completedAt: new Date(2026, 11, 14, 7, 0).toISOString() },
        ]);
        const { toJSON } = render(<TodaySessionCard />);
        await act(async () => {});
        expect(mockGetStatuses).toHaveBeenCalled();
        expect(toJSON()).toBeNull();

        mockGetStatuses.mockResolvedValue([]);
        act(() => useGymScheduleStore.setState({ enabled: false }));
        const off = render(<TodaySessionCard />);
        await act(async () => {});
        expect(off.toJSON()).toBeNull();
    });

    it('says the date when days off put the next gym day beyond a week, and hides on a day off', async () => {
        useGymScheduleStore.setState({ daysOff: ['2026-12-16', '2026-12-18', '2026-12-21'] });
        const { findByText, getByText, queryByText } = render(<TodaySessionCard />);
        fireEvent.press(await findByText('Hoy no entreno'));
        expect(getByText(/el miércoles, 23 de diciembre\.$/)).toBeTruthy();

        act(() => useGymScheduleStore.setState({ skippedDay: null, daysOff: ['2026-12-14'] }));
        expect(queryByText('Hoy no entreno')).toBeNull();
    });
});
