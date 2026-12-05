import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useT } from '../../i18n/useT';
import { borderRadius, colors, spacing, typography } from '../../theme/theme';

export const DEFAULT_HOLD_MS = 2000;

interface HoldButtonProps {
    title: string;
    /** Runs only after the button was held for `holdMs` without letting go. */
    onConfirm: () => void;
    holdMs?: number;
    style?: StyleProp<ViewStyle>;
    testID?: string;
}

/**
 * A button for destructive actions: a tap does nothing but explain itself.
 * It has to be held down while a bar fills; letting go or scrolling away cancels.
 */
export const HoldButton = ({ title, onConfirm, holdMs = DEFAULT_HOLD_MS, style, testID }: HoldButtonProps) => {
    const fill = useRef(new Animated.Value(0)).current;
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [holding, setHolding] = useState(false);
    const [showHint, setShowHint] = useState(false);
    const { t } = useT();

    const clearTimer = () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
    };

    useEffect(() => clearTimer, []);

    const handlePressIn = () => {
        setHolding(true);
        setShowHint(false);
        fill.setValue(0);
        Animated.timing(fill, { toValue: 1, duration: holdMs, easing: Easing.linear, useNativeDriver: true }).start();
        // The timer, not the animation, decides: it is exact and easy to test.
        timer.current = setTimeout(() => {
            timer.current = null;
            setHolding(false);
            fill.setValue(0);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => { });
            onConfirm();
        }, holdMs);
    };

    const handlePressOut = () => {
        if (!timer.current) return; // already confirmed
        clearTimer();
        setHolding(false);
        setShowHint(true);
        fill.stopAnimation();
        Animated.timing(fill, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    };

    const seconds = Math.round(holdMs / 1000);

    return (
        <View style={style}>
            <Pressable
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                style={styles.container}
                testID={testID}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityHint={t('hold.a11yHint', { seconds })}
                // Screen readers cannot hold a touch, so their long-press action confirms.
                accessibilityActions={[{ name: 'longpress', label: title }]}
                onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === 'longpress') onConfirm();
                }}
            >
                <Animated.View
                    pointerEvents="none"
                    style={[styles.fill, { transform: [{ scaleX: fill }] }]}
                    testID={testID ? `${testID}-fill` : undefined}
                />
                <Text style={styles.text}>{holding ? t('hold.keepHolding') : title}</Text>
            </Pressable>
            {showHint && (
                <Text style={styles.hint} testID={testID ? `${testID}-hint` : undefined}>
                    {t('hold.hint', { seconds })}
                </Text>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        paddingVertical: spacing.m,
        paddingHorizontal: spacing.l,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 56,
        overflow: 'hidden',
        backgroundColor: colors.surfaceHighlight,
    },
    fill: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: colors.error,
        opacity: 0.45,
        transformOrigin: 'left',
    },
    text: {
        ...typography.button,
        color: colors.text,
    },
    hint: {
        ...typography.caption,
        color: colors.error,
        textAlign: 'center',
        marginTop: spacing.s,
    },
});
