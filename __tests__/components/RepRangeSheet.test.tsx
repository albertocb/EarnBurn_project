import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { RepRangeSheet } from '../../src/components/RepRangeSheet';
import { exercises } from '../../src/data/exercises';

jest.mock('@expo/vector-icons', () => {
    const { Text } = require('react-native');
    return { Ionicons: (props: { name: string }) => <Text>{props.name}</Text> };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));

const idOf = (name: string) => exercises.find((exercise) => exercise.name === name)!.id;

const setup = (overrides: Partial<React.ComponentProps<typeof RepRangeSheet>> = {}) => {
    const onApply = jest.fn();
    const screen = render(
        <RepRangeSheet
            visible
            exerciseId={idOf('Barbell Squat')}
            exerciseName="Barbell Squat"
            currentReps="8-12"
            isDeload={false}
            onApply={onApply}
            onClose={jest.fn()}
            {...overrides}
        />
    );
    return { onApply, ...screen };
};

describe('RepRangeSheet', () => {
    it('offers the presets of the exercise kind and marks the current range', () => {
        const { getByText, queryByText, getByLabelText } = setup();
        for (const range of ['4-6', '6-8', '8-12', '12-15', '15-20']) expect(getByText(range)).toBeTruthy();
        expect(queryByText('20-30')).toBeNull();
        expect(getByLabelText('8-12 reps, Hypertrophy · current').props.accessibilityState).toEqual({ selected: true });
    });

    it('lists a range the presets lack, such as the plan\'s 10-15, first', () => {
        const { getAllByRole } = setup({ exerciseId: idOf('Lateral Raise'), currentReps: '10-15' });
        expect(getAllByRole('radio')[0].props.accessibilityLabel).toBe('10-15 reps, current');
    });

    it('applies a preset to this week or to the following weeks', () => {
        const { getByText, onApply } = setup();
        fireEvent.press(getByText('12-15'));
        fireEvent.press(getByText('This Week Only'));
        expect(onApply).toHaveBeenLastCalledWith('12-15', 'week');
        fireEvent.press(getByText('This and Following Weeks'));
        expect(onApply).toHaveBeenLastCalledWith('12-15', 'following');
    });

    it('on a day already done, only changes the weeks after it', () => {
        const { getByText, queryByText, onApply } = setup({ onlyNextWeeks: true });
        expect(queryByText('This Week Only')).toBeNull();
        expect(queryByText('This and Following Weeks')).toBeNull();
        fireEvent.press(getByText('6-8'));
        fireEvent.press(getByText('From Next Week'));
        expect(onApply).toHaveBeenCalledWith('6-8', 'next');
    });

    it('takes a custom range, refuses a backwards one, and warns about long sets', () => {
        const { getByLabelText, getByText, onApply } = setup({ exerciseId: idOf('Lateral Raise'), currentReps: '12-15' });
        const longSetNote = /Sets of 20 or more aim at 2 RIR/;

        fireEvent.changeText(getByLabelText('Custom min'), '30');
        fireEvent.changeText(getByLabelText('Custom max'), '25');
        fireEvent.press(getByText('This Week Only'));
        expect(onApply).not.toHaveBeenCalled();
        expect(getByText(/whole numbers from 1 to 100/)).toBeTruthy();

        fireEvent.changeText(getByLabelText('Custom max'), '40');
        expect(getByText(longSetNote)).toBeTruthy();
        fireEvent.press(getByText('This and Following Weeks'));
        expect(onApply).toHaveBeenCalledWith('30-40', 'following');

        // A deload keeps its own RIR, so it shows no warning.
        const deload = setup({ exerciseId: idOf('Lateral Raise'), currentReps: '12-15', isDeload: true });
        fireEvent.press(deload.getAllByText('20-30')[0]);
        expect(deload.queryByText(longSetNote)).toBeNull();
    });
});
