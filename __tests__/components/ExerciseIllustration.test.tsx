import { render } from '@testing-library/react-native';
import React from 'react';
import { ExerciseIllustration } from '../../src/components/ExerciseIllustration';

// Mock @expo/vector-icons to avoid expo-modules-core dependency in tests
jest.mock('@expo/vector-icons', () => {
    const { View, Text } = require('react-native');
    const MockIcon = (props: any) => (
        <View testID={props.testID}>
            <Text>{props.name}</Text>
        </View>
    );
    return {
        Ionicons: MockIcon,
    };
});

describe('ExerciseIllustration', () => {

    it('renders the fallback icon when no exercise id is given', () => {
        const { getByTestId, queryByTestId } = render(
            <ExerciseIllustration group="Upper" pattern="Push" />
        );

        expect(getByTestId('exercise-illustration')).toBeTruthy();
        expect(queryByTestId('exercise-pictogram')).toBeNull();
        expect(getByTestId('exercise-fallback-icon')).toBeTruthy();
    });

    it('renders the fallback icon for an exercise outside the catalog', () => {
        const { getByTestId, queryByTestId } = render(
            <ExerciseIllustration exerciseId="custom-1" group="Lower" pattern="Squat" />
        );

        expect(queryByTestId('exercise-pictogram')).toBeNull();
        expect(getByTestId('exercise-fallback-icon')).toBeTruthy();
    });

    it('renders the pictogram for a catalog exercise', () => {
        const { getByTestId, queryByTestId } = render(
            <ExerciseIllustration exerciseId="1" group="Lower" pattern="Squat" />
        );

        expect(getByTestId('exercise-illustration')).toBeTruthy();
        expect(getByTestId('exercise-pictogram')).toBeTruthy();
        expect(queryByTestId('exercise-fallback-icon')).toBeNull();
    });

    it('applies custom size when provided', () => {
        const { getByTestId } = render(
            <ExerciseIllustration group="Core" pattern="Isolation" size={80} />
        );

        const container = getByTestId('exercise-illustration');
        const style = container.props.style;
        const flatStyle = Array.isArray(style)
            ? Object.assign({}, ...style.filter(Boolean))
            : style;

        expect(flatStyle.width).toBe(80);
        expect(flatStyle.height).toBe(80);
    });
});
