import { render } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';
import { ExerciseIllustration, getGroupStyle } from '../../src/components/ExerciseIllustration';
import { exercises } from '../../src/data/exercises';

// Mock @expo/vector-icons
jest.mock('@expo/vector-icons', () => {
    const { View, Text } = require('react-native');
    return {
        Ionicons: (props: any) => (
            <View testID={props.testID}>
                <Text>{props.name}</Text>
            </View>
        ),
    };
});

describe('Exercise Iconography', () => {

    it('draws a pictogram for every exercise in the catalog', () => {
        for (const exercise of exercises) {
            const { getByTestId, queryByTestId, unmount } = render(
                <ExerciseIllustration exerciseId={exercise.id} group={exercise.group} pattern={exercise.pattern} size={48} />
            );
            expect(getByTestId('exercise-pictogram')).toBeTruthy();
            expect(queryByTestId('exercise-fallback-icon')).toBeNull();
            unmount();
        }
    });

    it('colors the tile by muscle group', () => {
        const flatten = (style: any) => (Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean)) : style);
        const tileColor = (group: string, pattern: string) => {
            const { getByTestId, unmount } = render(<ExerciseIllustration exerciseId="1" group={group} pattern={pattern} />);
            const color = flatten(getByTestId('exercise-illustration').props.style).backgroundColor;
            unmount();
            return color;
        };

        expect(tileColor('Lower', 'Squat')).toBe(getGroupStyle('Lower', 'Squat').bg);
        expect(tileColor('Cardio', 'Cardio')).toBe(getGroupStyle('Cardio', 'Cardio').bg);
        expect(tileColor('Lower', 'Squat')).not.toBe(tileColor('Cardio', 'Cardio'));
    });

    it('renders inside a Card-like structure', () => {
        const { getByTestId } = render(
            <View testID="card-wrapper" style={{ padding: 16, backgroundColor: '#252525' }}>
                <View testID="exercise-row" style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <ExerciseIllustration exerciseId="2" group="Upper" pattern="Push" size={60} />
                </View>
            </View>
        );

        expect(getByTestId('card-wrapper')).toBeTruthy();
        expect(getByTestId('exercise-row')).toBeTruthy();
        expect(getByTestId('exercise-illustration')).toBeTruthy();
        expect(getByTestId('exercise-pictogram')).toBeTruthy();
    });
});
