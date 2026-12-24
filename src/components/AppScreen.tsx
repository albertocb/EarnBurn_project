import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { HeaderShownContext } from '@react-navigation/elements';
import React, { ReactNode, Ref, RefObject, useContext, useImperativeHandle, useRef } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useRevealFocusedInput } from '../hooks/useRevealFocusedInput';
import { colors, spacing } from '../theme/theme';
import { TimerBar } from './TimerBar';

interface AppScreenProps {
    children: ReactNode;
    scroll?: boolean;
    style?: StyleProp<ViewStyle>;
    contentContainerStyle?: StyleProp<ViewStyle>;
    paddingHorizontal?: number;
    paddingBottom?: number;
    /** Pinned under the content, above the bottom edge; it does not scroll. */
    footer?: ReactNode;
    /** The scroll view, for screens that move it themselves. */
    scrollRef?: Ref<ScrollView>;
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    /** The small session clock on top; off for screens that draw their own. */
    showTimer?: boolean;
    /**
     * Ends the screen above the keyboard, so every field can be scrolled into
     * view, and scrolls to the one being typed in. For long forms.
     */
    avoidKeyboard?: boolean;
}

export const AppScreen = ({
    children,
    scroll = true,
    style,
    contentContainerStyle,
    paddingHorizontal = spacing.m,
    paddingBottom = spacing.xl,
    footer,
    scrollRef,
    onScroll,
    showTimer = true,
    avoidKeyboard = false,
}: AppScreenProps) => {
    const insets = useSafeAreaInsets();
    // A navigation header already covers the status bar. Without one (the tabs),
    // the inset is padding outside the scroll view, so content never slides under the clock.
    const headerShown = useContext(HeaderShownContext);
    const keyboardHeight = useKeyboardHeight();
    // Under the tabs, the keyboard covers the tab bar before it reaches the screen.
    const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;
    const covered = avoidKeyboard ? Math.max(0, keyboardHeight - tabBarHeight) : 0;
    const ownScrollRef = useRef<ScrollView>(null);
    const contentRef = useRef<View>(null);
    useImperativeHandle(scrollRef, () => ownScrollRef.current as ScrollView, []);
    const { onLayout, trackScroll, reveal } = useRevealFocusedInput(ownScrollRef, contentRef, covered > 0);
    const statusBarPadding = { paddingTop: headerShown ? 0 : insets.top };

    const timerContainerStyle = {
        alignItems: 'center' as const,
        marginTop: spacing.s,
        marginBottom: spacing.m,
    };

    const commonContent = (
        <>
            {showTimer && (
                <View style={timerContainerStyle}>
                    <TimerBar />
                </View>
            )}
            {children}
        </>
    );

    if (scroll) {
        return (
            <View style={[styles.container, statusBarPadding, style, avoidKeyboard && { paddingBottom: covered }]}>
                <ScrollView
                    ref={ownScrollRef}
                    // The scroll offset counts the padding on top, so fields are measured from here.
                    innerViewRef={contentRef as RefObject<View>}
                    contentContainerStyle={[
                        styles.scrollContent,
                        contentContainerStyle,
                        { paddingHorizontal, paddingBottom }
                    ]}
                    showsVerticalScrollIndicator={false}
                    // Without this, the first tap on a button only closes the keyboard.
                    keyboardShouldPersistTaps="handled"
                    onLayout={avoidKeyboard ? onLayout : undefined}
                    onScroll={avoidKeyboard
                        ? (event) => {
                            trackScroll(event);
                            onScroll?.(event);
                        }
                        : onScroll}
                    scrollEventThrottle={onScroll || avoidKeyboard ? 32 : undefined}
                >
                    {avoidKeyboard
                        // Moving to another field with the keyboard open reaches here too.
                        ? <View onFocus={reveal} style={styles.form}>{commonContent}</View>
                        : commonContent}
                </ScrollView>
                {footer}
            </View>
        );
    }

    return (
        <View style={[styles.container, statusBarPadding, style, { paddingHorizontal, paddingBottom }]}>
            {commonContent}
            {footer}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    scrollContent: {
        flexGrow: 1,
    },
    form: {
        flexGrow: 1,
    },
});
