import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { DraftWorkout, useWorkoutDraftStore } from '../../src/store/workoutDraftStore';

const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
    useRouter: () => ({ back: mockBack }),
    useLocalSearchParams: () => mockParams,
    Stack: { Screen: () => null },
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));

import DiscomfortScreen from '../../app/workout/discomfort';

const draft: DraftWorkout = {
    title: 'Legs',
    week: '1',
    dayId: 'd1',
    dayName: 'Day A',
    exercises: [{
        key: 'l1', id: '1', name: 'Barbell Squat', description: '', prescription: '', numSets: 3,
        targetReps: '8-12', restSeconds: 150, plannedExerciseId: 'l1',
    }],
};

describe('DiscomfortScreen', () => {
    beforeEach(() => {
        mockBack.mockClear();
        useWorkoutDraftStore.getState().setDraft(draft);
    });

    it('saves where an exercise bothered, how much, whether it eased and a note', () => {
        mockParams = { kind: 'exercise', exerciseKey: 'l1' };
        const { getByTestId, getByText } = render(<DiscomfortScreen />);

        expect(getByText('During Barbell Squat')).toBeTruthy();
        // Facing you, the person's right is on your left.
        fireEvent.press(getByTestId('body-front-knee-right'));
        expect(getByTestId('discomfort-zone').props.children).toBe('Right knee');

        // Nothing is saved until the intensity is picked.
        fireEvent.press(getByTestId('discomfort-save'));
        expect(useWorkoutDraftStore.getState().discomfort).toEqual([]);

        fireEvent.press(getByTestId('spot-belowKneecap'));
        fireEvent.press(getByTestId('score-5'));
        // The score falls in a band, the one the rules read.
        expect(getByTestId('intensity-moderate').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ borderLeftColor: expect.any(String) })]));
        fireEvent.press(getByTestId('eased-yes'));
        fireEvent.changeText(getByTestId('discomfort-note'), '  Deep in the hole  ');
        fireEvent.press(getByTestId('discomfort-save'));

        expect(useWorkoutDraftStore.getState().discomfort).toEqual([expect.objectContaining({
            kind: 'exercise', exerciseKey: 'l1', exerciseName: 'Barbell Squat', region: 'knee', side: 'right',
            spot: 'belowKneecap', intensity: 'moderate', score: 5, easedWithWarmup: true, note: 'Deep in the hole',
        })]);
        expect(mockBack).toHaveBeenCalled();
    });

    it('takes a zone on the back, with the sides as seen from behind', () => {
        mockParams = { kind: 'morning' };
        const { getByTestId } = render(<DiscomfortScreen />);

        fireEvent.press(getByTestId('body-view-back'));
        fireEvent.press(getByTestId('body-back-ankleFoot-left'));
        fireEvent.press(getByTestId('spot-achilles'));
        fireEvent.press(getByTestId('trend-worse'));
        fireEvent.press(getByTestId('discomfort-save'));

        expect(useWorkoutDraftStore.getState().discomfort).toEqual([expect.objectContaining({
            kind: 'morning', region: 'ankleFoot', side: 'left', spot: 'achilles', trend: 'worse', intensity: undefined, score: undefined,
        })]);
    });

    it('edits a report already made, or removes it', () => {
        useWorkoutDraftStore.getState().saveDiscomfort({ id: 'r1', kind: 'spot', region: 'lowerBack' });
        mockParams = { id: 'r1' };
        const { getByTestId } = render(<DiscomfortScreen />);

        expect(getByTestId('discomfort-zone').props.children).toBe('Lower back');
        fireEvent.press(getByTestId('discomfort-remove'));
        expect(useWorkoutDraftStore.getState().discomfort).toEqual([]);
    });
});
