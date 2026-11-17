import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { ActivityIndicator, Pressable, PressableProps, StyleSheet, Text, ViewStyle, StyleProp } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { borderRadius, colors, spacing, typography } from '../../theme/theme';

interface ButtonProps extends Omit<PressableProps, 'style'> {
    title: string;
    variant?: 'primary' | 'secondary' | 'outline';
    loading?: boolean;
    style?: StyleProp<ViewStyle>;
}

export const Button = ({ title, variant = 'primary', loading, style, onPressIn, onPressOut, ...props }: ButtonProps) => {
    const isOutline = variant === 'outline';
    const isSecondary = variant === 'secondary';
    const isPrimary = variant === 'primary';

    const bg = isOutline ? 'transparent' : isSecondary ? colors.surfaceHighlight : colors.primary;
    const textColor = isOutline ? colors.primary : isSecondary ? colors.text : colors.background;
    const borderColor = isOutline ? colors.primary : 'transparent';

    const scale = useSharedValue(1);

    const handlePressIn = (e: any) => {
        scale.value = withSpring(0.96, { damping: 15, stiffness: 300 });
        if (onPressIn) onPressIn(e);
    };

    const handlePressOut = (e: any) => {
        scale.value = withSpring(1, { damping: 15, stiffness: 300 });
        if (onPressOut) onPressOut(e);
    };

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
    }));

    const content = (
        <>
            {loading ? (
                <ActivityIndicator color={textColor} />
            ) : (
                <Text style={[styles.text, { color: textColor }]}>{title}</Text>
            )}
        </>
    );

    return (
        <Animated.View style={[animatedStyle, style]}>
            <Pressable
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                style={({ pressed }) => [
                    styles.container,
                    !isPrimary && { backgroundColor: bg, borderColor, borderWidth: isOutline ? 2 : 0 },
                    pressed && !isPrimary && { opacity: 0.8 },
                    pressed && isPrimary && { opacity: 0.9 }
                ]}
                {...props}
            >
                {isPrimary ? (
                    <LinearGradient
                        colors={[colors.primary, '#B3D600']} // slightly darker version of primary
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[StyleSheet.absoluteFill, { borderRadius: borderRadius.round }]}
                    />
                ) : null}
                {content}
            </Pressable>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    container: {
        paddingVertical: spacing.m,
        paddingHorizontal: spacing.l,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 56, // Big click area
        overflow: 'hidden',
    },
    text: {
        ...typography.button,
        zIndex: 1, // Ensure text is above gradient
    },
});
