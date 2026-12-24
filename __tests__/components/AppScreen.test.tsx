import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { act, render } from '@testing-library/react-native';
import React from 'react';
import { Keyboard, Platform, StyleSheet, Text } from 'react-native';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }) }));
jest.mock('../../src/components/TimerBar', () => ({ TimerBar: () => null }));

import { AppScreen } from '../../src/components/AppScreen';

describe('AppScreen with the keyboard open', () => {
    const listeners: Record<string, (event?: unknown) => void> = {};
    const originalOS = Platform.OS;

    beforeEach(() => {
        Platform.OS = 'android';
        jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
            listeners[name] = listener as (event?: unknown) => void;
            return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
        });
    });
    afterEach(() => {
        Platform.OS = originalOS;
        jest.restoreAllMocks();
    });

    const bottomPadding = (avoidKeyboard: boolean, tabBarHeight?: number) => {
        const screen = render(
            <BottomTabBarHeightContext.Provider value={tabBarHeight}>
                <AppScreen avoidKeyboard={avoidKeyboard}><Text>Form</Text></AppScreen>
            </BottomTabBarHeightContext.Provider>
        );
        const read = () => StyleSheet.flatten((screen.toJSON() as { props: { style: object } }).props.style as { paddingBottom?: number }).paddingBottom ?? 0;
        act(() => listeners.keyboardDidShow({ endCoordinates: { height: 300 } }));
        const open = read();
        act(() => listeners.keyboardDidHide());
        return { open, closed: read() };
    };

    it('ends above the keyboard and the navigation bar, and grows back', () => {
        expect(bottomPadding(true)).toEqual({ open: 324, closed: 0 });
    });

    it('under the tabs, leaves out what the keyboard covers of the tab bar', () => {
        expect(bottomPadding(true, 84)).toEqual({ open: 240, closed: 0 });
    });

    it('leaves the other screens alone', () => {
        expect(bottomPadding(false)).toEqual({ open: 0, closed: 0 });
    });
});
