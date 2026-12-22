import { act, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { localDate } from 'shared-health-contract';
import { useSettingsStore } from '../../src/store/settingsStore';

jest.mock('expo-router', () => {
    const { useEffect } = jest.requireActual('react');
    return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
const mockRead = jest.fn();
const mockWatch = jest.fn();
jest.mock('shared-health-contract', () => ({
    // The rest of the library needs the native runtime.
    ...jest.requireActual('shared-health-contract/src/dates'),
    read: (...args: unknown[]) => mockRead(...args),
    watch: (...args: unknown[]) => mockWatch(...args),
}));

import { NutritionCard } from '../../src/components/NutritionCard';

const row = (date: string) => ({
    date, kcal: 1850.4, protein_g: 120, carbs_g: 200, fat_g: 60, kcal_target: 2600, protein_target_g: 160, carbs_target_g: null, fat_target_g: null,
    water_ml: 1500, caffeine_mg: null, creatine_g: 2.5, collagen_g: null, vitamin_c_mg: null, vitamin_d_ug: null, is_complete: false,
});

describe('nutrition card', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useSettingsStore.setState({ language: 'es' });
        mockWatch.mockReturnValue(jest.fn());
    });

    it('shows the totals of today, leaving out what was not logged', async () => {
        mockRead.mockResolvedValue({ status: 'ok', rows: [row(localDate())] });
        const screen = render(<NutritionCard />);
        await waitFor(() => screen.getByText('1.850 de 2.600 kcal'));
        screen.getByText('120 de 160 g proteína');
        screen.getByText('1.500 ml agua • 2,5 g creatina');
    });

    it('updates when Pollo y Arroz changes them', async () => {
        mockRead.mockResolvedValueOnce({ status: 'ok', rows: [row('2020-01-01')] });
        const screen = render(<NutritionCard />);
        await waitFor(() => screen.getByText('Todavía no has apuntado nada hoy.'));
        mockRead.mockResolvedValueOnce({ status: 'ok', rows: [row(localDate())] });
        await act(async () => mockWatch.mock.calls[0][2]());
        screen.getByText('1.850 de 2.600 kcal');
    });

    it('keeps the newest totals when two reads end out of order', async () => {
        let endFirst: (value: unknown) => void = () => {};
        mockRead.mockReturnValueOnce(new Promise((resolve) => { endFirst = resolve; }));
        mockRead.mockResolvedValueOnce({ status: 'ok', rows: [{ ...row(localDate()), kcal: 395 }] });
        const screen = render(<NutritionCard />);
        await act(async () => mockWatch.mock.calls[0][2]());
        await act(async () => endFirst({ status: 'ok', rows: [row(localDate())] }));
        screen.getByText('400 de 2.600 kcal');
    });

    it.each(['unavailable', 'not_installed', 'denied', 'unknown_dataset', 'error'])('is hidden when the read says %s', async (status) => {
        mockRead.mockResolvedValue({ status, rows: [] });
        const screen = render(<NutritionCard />);
        await act(async () => {});
        expect(screen.toJSON()).toBeNull();
    });

    it('asks to update the apps when they speak different versions', async () => {
        mockRead.mockResolvedValue({ status: 'incompatible', rows: [] });
        const screen = render(<NutritionCard />);
        await waitFor(() => screen.getByText(/Actualiza EarnBurn y Pollo y Arroz/));
    });
});
