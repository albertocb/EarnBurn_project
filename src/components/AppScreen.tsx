import { HeaderShownContext } from '@react-navigation/elements';
import React, { ReactNode, Ref, useContext } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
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
    /** Ends the screen above the keyboard, so every field can be scrolled into view. For long forms on screens without the tab bar. */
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
            <View style={[styles.container, statusBarPadding, style, avoidKeyboard && { paddingBottom: keyboardHeight }]}>
                <ScrollView
                    ref={scrollRef}
                    contentContainerStyle={[
                        styles.scrollContent,
                        contentContainerStyle,
                        { paddingHorizontal, paddingBottom }
                    ]}
                    showsVerticalScrollIndicator={false}
                    // Without this, the first tap on a button only closes the keyboard.
                    keyboardShouldPersistTaps="handled"
                    onScroll={onScroll}
                    scrollEventThrottle={onScroll ? 32 : undefined}
                >
                    {commonContent}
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
});
