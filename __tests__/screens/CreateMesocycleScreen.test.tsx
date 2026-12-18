import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { useSelectionStore } from '../../src/store/selectionStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import type { Mesocycle } from '../../src/store/types';

const mockBack = jest.fn();
const mockAdd = jest.fn((_macrocycleId: string, _meso: Mesocycle, _chain?: string) => Promise.resolve());
jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useRouter: () => ({ back: mockBack, push: jest.fn() }) }));
jest.mock('../../src/store/programStore', () => ({
    useProgramStore: () => ({ activeMacrocycleId: 'macro-1', addMesocycle: mockAdd }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: {} }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));

import CreateMesocycle from '../../app/mesocycle/create';

const KNEE_HOLD = '64';
const CALF_HOLD = '65';

describe('CreateMesocycle', () => {
    beforeEach(() => {
        mockAdd.mockClear();
        act(() => useSettingsStore.getState().setLanguage('en'));
    });

    it('adds the tendon holds to the block, says on how many days, and keeps them when the split changes', async () => {
        const { getByTestId, getByText, queryByTestId } = render(<CreateMesocycle />);
        const holds = () => getByTestId('meso-holds');
        const selected = () => useSelectionStore.getState().selectedExerciseIds;

        expect(holds().props.value).toBe(false);
        expect(queryByTestId('meso-holds-days')).toBeNull();

        // Full Body, 5 sessions: every other session.
        fireEvent(holds(), 'valueChange', true);
        expect(holds().props.value).toBe(true);
        expect(selected()).toEqual(expect.arrayContaining([KNEE_HOLD, CALF_HOLD]));
        expect(useSelectionStore.getState().selectionOrigin).toBe('auto');
        expect(getByTestId('meso-holds-days').props.children)
            .toBe('Here on 3 days a week. The studies held on 4; fewer has not been tested.');

        // The recommendation follows the new split and the holds stay.
        fireEvent.press(getByText('Upper / Lower'));
        expect(selected()).toEqual(expect.arrayContaining([KNEE_HOLD, CALF_HOLD]));
        expect(getByTestId('meso-holds-days').props.children)
            .toBe('Here on 2 days a week. The studies held on 4; fewer has not been tested.');

        await act(async () => fireEvent.press(getByText('Add to Plan')));
        expect(mockAdd).toHaveBeenCalledTimes(1);
        expect(mockAdd.mock.calls[0][1].exercises).toEqual(expect.arrayContaining([KNEE_HOLD, CALF_HOLD]));

        fireEvent(holds(), 'valueChange', false);
        expect(selected()).not.toContain(KNEE_HOLD);
        expect(selected()).not.toContain(CALF_HOLD);
        expect(selected().length).toBeGreaterThan(0);
    });

    it('offers one focus selector, explains it and saves the high-rep focus', async () => {
        const { getByTestId, getByText, queryByText } = render(<CreateMesocycle />);

        expect(queryByText('Weekly Volume Preset')).toBeNull();
        expect(queryByText('Peaking')).toBeNull();
        expect(getByTestId('meso-focus-hint').props.children).toMatch(/^Main lifts at 8-12 reps/);

        fireEvent.press(getByText('High-rep hypertrophy'));
        expect(getByTestId('meso-focus-hint').props.children).toMatch(/^15 to 30 reps/);

        await act(async () => fireEvent.press(getByText('Add to Plan')));
        const saved = mockAdd.mock.calls[0][1];
        expect(saved.focus).toBe('HighRep');
        expect(saved.name).toBe('High-Rep Block (Full Body)');
        expect(saved).not.toHaveProperty('volumePreset');
    });

    it('chains the next blocks after this one and says how long the season is', async () => {
        const { getByTestId, getByText } = render(<CreateMesocycle />);

        expect(getByTestId('meso-chain-hint').props.children).toBe('You can add more blocks later.');

        fireEvent.press(getByText('+ High reps + Hypertrophy'));
        // 4 work weeks by default: 5 + 5 + 6 calendar weeks.
        expect(getByTestId('meso-chain-hint').props.children).toMatch(
            /^Season: Hypertrophy 4 wk → High-rep hypertrophy 4 wk → Hypertrophy 5 wk\. 16 weeks with the deloads\./
        );

        await act(async () => fireEvent.press(getByText('Add to Plan')));
        expect(mockAdd.mock.calls[0][2]).toBe('alternate');
    });
});
