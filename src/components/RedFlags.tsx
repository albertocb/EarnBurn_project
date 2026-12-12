import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n/useT';
import { colors, spacing, typography } from '../theme/theme';

const SIGNS = ['redFlags.snap', 'redFlags.rest', 'redFlags.nerve', 'redFlags.joint'] as const;

/** When to stop and get medical care instead of training around it (docs/tendon-load.md, section 3). */
export const RedFlags = () => {
    const { t } = useT();
    return (
        <View style={styles.box} testID="red-flags">
            <Text style={styles.title}>{t('redFlags.title')}</Text>
            {SIGNS.map((key) => (
                <Text key={key} style={styles.item}>{`•  ${t(key)}`}</Text>
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    box: { marginTop: spacing.m },
    title: { ...typography.bodyBold, color: colors.error, fontSize: 14 },
    item: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
});
