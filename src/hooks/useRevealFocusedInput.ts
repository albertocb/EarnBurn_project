import { RefObject, useCallback, useRef } from 'react';
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, TextInput, View } from 'react-native';
import { spacing } from '../theme/theme';

/** Kept free under the field being typed in: about one more row of a form, so it can be tapped next. */
const ROOM_BELOW = 90;

/**
 * Scrolls a form so the field being typed in stays on screen when the keyboard
 * takes its place. Android does not do it in a window drawn edge to edge.
 */
export function useRevealFocusedInput(
    scrollRef: RefObject<ScrollView | null>,
    /** The view holding the scrolled content, where the field is measured. */
    contentRef: RefObject<View | null>,
    keyboardOpen: boolean
) {
    const offset = useRef(0);
    const viewport = useRef(0);

    const reveal = useCallback(() => {
        const scroll = scrollRef.current;
        const input = TextInput.State.currentlyFocusedInput();
        const content = contentRef.current;
        if (!keyboardOpen || !scroll || !input || !content) return;
        input.measureLayout(
            content,
            (_x, y, _width, height) => {
                // Never so far that the field itself leaves through the top.
                const target = Math.min(y + height + ROOM_BELOW - viewport.current, y - spacing.s);
                if (target > offset.current) scroll.scrollTo({ y: target, animated: true });
            },
            // The field belongs to another screen: nothing to do here.
            () => { }
        );
    }, [scrollRef, contentRef, keyboardOpen]);

    const onLayout = useCallback((event: LayoutChangeEvent) => {
        viewport.current = event.nativeEvent.layout.height;
        reveal();
    }, [reveal]);

    const trackScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
    }, []);

    return { onLayout, trackScroll, reveal };
}
