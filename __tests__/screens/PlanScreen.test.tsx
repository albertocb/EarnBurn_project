import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import type { Macrocycle, Mesocycle } from '../../src/store/types';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
    const { useEffect } = jest.requireActual('react');
    return {
        useRouter: () => ({ push: mockPush, navigate: jest.fn() }),
        useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('../../src/store/userStore', () => ({
    useUserStore: (select: (s: unknown) => unknown) => select({ profile: { name: 'Alberto', units: 'kg' } }),
}));
jest.mock('../../src/components/UpdateNotice', () => ({ UpdateBanner: () => null }));
jest.mock('../../src/components/NutritionCard', () => ({ NutritionCard: () => null }));
jest.mock('../../src/components/analytics/PRWidget', () => ({ PRWidget: () => null }));
jest.mock('../../src/components/analytics/VolumeWidget', () => ({ VolumeWidget: () => null }));
jest.mock('../../src/repositories/workoutRepository', () => ({
    workoutRepository: { getTrainingLog: () => Promise.resolve([]) },
}));

let mockStatuses: { mesocycleId: string; week: string; dayId: string; status: 'completed' }[] = [];
jest.mock('../../src/repositories/workoutDayStatusRepository', () => ({
    workoutDayStatusRepository: { getAllStatuses: () => Promise.resolve(mockStatuses) },
}));

function block(id: string, focus: Mesocycle['focus']): Mesocycle {
    return {
        id, name: id, weeks: 4, focus, progressionModel: 'Linear', splitStrategy: 'Full Body',
        sessionsPerWeek: 3, volumeRamp: true, targetRir: 2, exercises: [],
    };
}

const mockMacro: Macrocycle = {
    id: 'macro', name: 'Season', startDate: '2026-12-01', mesocycles: [block('a', 'Hypertrophy'), block('b', 'HighRep')],
};
jest.mock('../../src/store/programStore', () => {
    const state = {
        isLoaded: true,
        activeMacrocycleId: 'macro',
        deleteMacrocycle: jest.fn(),
        deleteMesocycle: jest.fn(),
    };
    return {
        useProgramStore: (select: (s: typeof state & { macrocycles: Macrocycle[] }) => unknown) =>
            select({ ...state, macrocycles: [mockMacro] }),
    };
});

import PlanScreen from '../../app/(tabs)/index';
import * as dialog from '../../src/store/dialogStore';

const week = (mesocycleId: string, n: number) => [0, 1, 2].map((day) => ({
    mesocycleId, week: String(n), dayId: `d${day}`, status: 'completed' as const,
}));

describe('PlanScreen season', () => {
    beforeEach(() => {
        mockPush.mockClear();
        act(() => useSettingsStore.getState().setLanguage('en'));
    });

    it('shows the season and holds the next block until the one before is done', async () => {
        mockStatuses = [...week('a', 1), ...week('a', 2)];
        const alert = jest.spyOn(dialog, 'showDialog').mockImplementation(() => {});
        const { findByText, getByText, getAllByText, getByTestId } = render(<PlanScreen />);

        expect(await findByText('Season · week 3 of 10')).toBeTruthy();
        expect(getByText('Now: Block 1 · Hypertrophy')).toBeTruthy();
        expect(getByTestId('season-phase-current')).toBeTruthy();
        expect(getByTestId('season-phase-upcoming')).toBeTruthy();
        expect(getByText('Starts after block 1')).toBeTruthy();

        // Week 1 of block 2 asks before opening.
        // Block 1 has four work weeks before its deload, so the fifth is block 2's first.
        fireEvent.press(getAllByText('Standard Microcycle')[4]);
        expect(alert).toHaveBeenCalledWith(
            'Block 2 has not started',
            expect.any(String),
            expect.arrayContaining([expect.objectContaining({ text: 'Open anyway' })])
        );
        const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
        buttons.find((b) => b.text === 'Open anyway')?.onPress?.();
        expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
            params: expect.objectContaining({ mesocycleId: 'b', week: '1' }),
        }));
        alert.mockRestore();
    });

    it('opens the next block once the one before is done, deload included', async () => {
        mockStatuses = [1, 2, 3, 4, 5].flatMap((n) => week('a', n));
        const { findByText, queryByText, getByText } = render(<PlanScreen />);

        expect(await findByText('Season · week 6 of 10')).toBeTruthy();
        expect(getByText('Now: Block 2 · High-rep hypertrophy')).toBeTruthy();
        await waitFor(() => expect(queryByText('Starts after block 1')).toBeNull());
    });

    it('estimates when each block and the season end, from the gym schedule when there is one', async () => {
        mockStatuses = [1, 2, 3, 4, 5].flatMap((n) => week('a', n));
        const { findByText, getAllByText, queryByText, getByText } = render(<PlanScreen />);

        expect(await findByText(/^Estimated end of the season: /)).toBeTruthy();
        // Block 1 is done, so only block 2 has a date.
        expect(getAllByText(/^Estimated end: /)).toHaveLength(1);
        expect(getByText(/^Rough dates/)).toBeTruthy();

        act(() => useGymScheduleStore.getState().update({ enabled: true }));
        expect(queryByText(/^Rough dates/)).toBeNull();
        act(() => useGymScheduleStore.getState().update({ enabled: false }));
    });
});
