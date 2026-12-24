import { renderHook } from '@testing-library/react-native';
import { RefObject } from 'react';
import { LayoutChangeEvent, ScrollView, TextInput, View } from 'react-native';
import { useRevealFocusedInput } from '../../src/hooks/useRevealFocusedInput';

/** A field 40 high at `y` of the content, in a screen with 500 left above the keyboard. */
function open(y: number, keyboardOpen = true) {
    const scrollTo = jest.fn();
    const ref = { current: { scrollTo } } as unknown as RefObject<ScrollView>;
    const content = { current: {} } as RefObject<View>;
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
        measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(0, y, 70, 40),
    } as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>);
    const { result } = renderHook(() => useRevealFocusedInput(ref, content, keyboardOpen));
    result.current.onLayout({ nativeEvent: { layout: { height: 500 } } } as LayoutChangeEvent);
    return scrollTo;
}

describe('useRevealFocusedInput', () => {
    afterEach(() => jest.restoreAllMocks());

    it('scrolls to a field under the keyboard, with room for the next row', () => {
        expect(open(800)).toHaveBeenCalledWith({ y: 430, animated: true });
    });

    it('leaves a field that is already in view', () => {
        expect(open(100)).not.toHaveBeenCalled();
    });

    it('does nothing with the keyboard closed', () => {
        expect(open(800, false)).not.toHaveBeenCalled();
    });
});
