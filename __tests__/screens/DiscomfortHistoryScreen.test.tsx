import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { useSettingsStore } from '../../src/store/settingsStore';
import type { SavedDiscomfortReport } from '../../src/training/discomfort';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
const mockHistory = jest.fn();
const mockLoggedExercises = jest.fn();
jest.mock('../../src/repositories/workoutRepository', () => ({
    workoutRepository: {
        getDiscomfortHistory: () => mockHistory(),
        getLoggedExercisesSince: () => mockLoggedExercises(),
    },
}));

const mockExport = jest.fn();
jest.mock('../../src/services/discomfortExport', () => ({
    exportDiscomfortReport: (options: unknown) => mockExport(options),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));

import DiscomfortHistoryScreen from '../../app/discomfort/history';

// One clock per test: reports and the screen must agree on what "recent" means.
let now = Date.now();
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
const report = (id: string, days: number, fields: Partial<SavedDiscomfortReport>): SavedDiscomfortReport =>
    ({ id, sessionId: `s${days}`, date: daysAgo(days), kind: 'exercise', region: 'knee', ...fields });

const renderScreen = async () => {
    const screen = render(<DiscomfortHistoryScreen />);
    await waitFor(() => expect(mockHistory).toHaveBeenCalled());
    await act(async () => {});
    return screen;
};

describe('DiscomfortHistoryScreen', () => {
    beforeEach(() => {
        now = Date.now();
        mockLoggedExercises.mockImplementation(() => Promise.resolve([]));
        act(() => useSettingsStore.getState().setLanguage('en'));
    });

    it('says how to report something when nothing has been', async () => {
        mockHistory.mockImplementation(() => Promise.resolve([]));
        const { getByTestId } = await renderScreen();

        expect(getByTestId('history-empty').props.children)
            .toBe('Nothing reported yet. During a workout, use "Report discomfort" in an exercise\'s menu.');
    });

    it('shows what is in force, each report by session, and only one zone when one is picked', async () => {
        act(() => useSettingsStore.getState().setLanguage('es'));
        mockHistory.mockImplementation(() => Promise.resolve([
            report('a', 2, { exerciseName: 'Barbell Squat', side: 'right', intensity: 'moderate', score: 4, note: 'Al bajar' }),
            report('b', 2, { kind: 'morning', side: 'right', trend: 'same' }),
            report('c', 9, {
                exerciseName: 'Barbell Squat', side: 'right', spot: 'belowKneecap', intensity: 'severe',
                easedWithWarmup: false, nextMorning: 'same',
            }),
            report('d', 9, { kind: 'spot', region: 'lowerBack' }),
            report('e', 90, { exerciseName: 'Bench Press', region: 'elbow', side: 'left', intensity: 'mild' }),
        ]));
        const { getByTestId, getByText, queryByTestId, queryByText } = await renderScreen();

        // The knee is paused since the severe session; the elbow is too old to count.
        expect(getByTestId('history-now')).toBeTruthy();
        expect(getByText(/^Rodilla derecha: sin subir peso desde el .+ \(molestia fuerte\)\. Vuelve a progresar/)).toBeTruthy();
        expect(queryByText(/^Codo izquierdo:/)).toBeNull();

        // Every report, newest session first, with what it answers.
        expect(getByText('Durante Sentadilla con barra · Moderada 4/10')).toBeTruthy();
        expect(getByText('«Al bajar»')).toBeTruthy();
        expect(getByText('Rigidez o dolor por la mañana · igual que la semana anterior')).toBeTruthy();
        expect(getByText('Rodilla derecha · Debajo de la rótula (tendón rotuliano)')).toBeTruthy();
        expect(getByText('Durante Sentadilla con barra · Fuerte · no se fue al calentar')).toBeTruthy();
        expect(getByText('A la mañana siguiente, igual')).toBeTruthy();
        expect(getByText('Dolor en un punto concreto')).toBeTruthy();
        expect(getByText('Durante Press de banca · Leve')).toBeTruthy();
        expect(getByText('Todas · 5')).toBeTruthy();

        // A zone from the list: its reports and a summary.
        fireEvent.press(getByTestId('history-zone-knee:right'));
        expect(getByTestId('history-zone-summary').props.children.join('')).toMatch(/^3 veces, del .+ al .+\. La peor: fuerte\.$/);
        expect(queryByTestId('history-report-d')).toBeNull();
        expect(queryByTestId('history-report-e')).toBeNull();
        expect(getByTestId('history-report-c')).toBeTruthy();

        // A zone on the figure; one with nothing reported changes nothing.
        fireEvent.press(getByTestId('body-back-lowerBack'));
        expect(getByTestId('history-report-d')).toBeTruthy();
        expect(queryByTestId('history-report-a')).toBeNull();
        fireEvent.press(getByTestId('body-front-neck'));
        expect(queryByTestId('history-report-a')).toBeNull();

        // Back to everything.
        fireEvent.press(getByTestId('history-zone-all'));
        expect(getByTestId('history-report-a')).toBeTruthy();
        expect(queryByTestId('history-zone-summary')).toBeNull();
    });

    it('exports a report for a physiotherapist, in the period and language picked', async () => {
        mockExport.mockReset();
        mockExport.mockImplementationOnce(() => Promise.reject(new Error('no space'))).mockImplementation(() => Promise.resolve());
        jest.spyOn(console, 'error').mockImplementation(() => {});
        mockHistory.mockImplementation(() => Promise.resolve([report('a', 2, { exerciseName: 'Barbell Squat', side: 'right', intensity: 'mild', score: 2 })]));
        const { getByTestId, getByText, queryByTestId } = await renderScreen();

        fireEvent.press(getByTestId('history-export'));
        expect(getByTestId('export-sheet')).toBeTruthy();
        expect(getByTestId('export-period-8').props.accessibilityState).toEqual({ selected: true });
        expect(getByTestId('export-language-en').props.accessibilityState).toEqual({ selected: true });

        fireEvent.press(getByTestId('export-period-12'));
        fireEvent.press(getByTestId('export-language-es'));
        await act(async () => {
            fireEvent.press(getByTestId('export-create'));
        });
        expect(mockExport).toHaveBeenLastCalledWith({ weeks: 12, language: 'es' });
        // A failure says so and leaves the choices as they were.
        expect(getByTestId('export-failed')).toBeTruthy();

        await act(async () => {
            fireEvent.press(getByTestId('export-create'));
        });
        expect(mockExport).toHaveBeenCalledTimes(2);
        expect(queryByTestId('export-failed')).toBeNull();
    });
});
