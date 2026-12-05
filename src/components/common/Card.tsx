import React, { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle, Platform } from 'react-native';
import { borderRadius, colors, spacing } from '../../theme/theme';

interface CardProps {
    children: ReactNode;
    style?: StyleProp<ViewStyle>;
}

export const Card = ({ children, style }: CardProps) => {
    return <View style={[styles.card, style]}>{children}</View>;
};

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.surface,
        padding: spacing.m,
        borderRadius: borderRadius.l,
        marginBottom: spacing.m,
        borderWidth: 1,
        borderColor: colors.border,
        // Premium shadows
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.5,
                shadowRadius: 12,
            },
            android: {
                elevation: 10,
            },
            default: {
                boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.5)',
            }
        })
    },
});
