import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { describeRegion } from '../i18n/discomfort';
import { useT } from '../i18n/useT';
import { colors, spacing, typography } from '../theme/theme';
import { DiscomfortZone } from '../training/discomfort';
import { PhysioReason } from '../training/discomfortRules';
import { Card } from './common/Card';
import { RedFlags } from './RedFlags';

interface PhysioCardProps {
    items: { zone: DiscomfortZone; reason: PhysioReason }[];
    /** Opens the discomfort history; no link without it. */
    onHistory?: () => void;
}

/** Zones that have lasted or got worse: the app's job is to send people early, not to treat. */
export const PhysioCard = ({ items, onHistory }: PhysioCardProps) => {
    const { t } = useT();
    const [showFlags, setShowFlags] = useState(false);

    return (
        <Card style={styles.card}>
            <Text style={styles.title} testID="physio-card">{t('physio.title')}</Text>
            {items.map((item) => (
                <Text key={`${item.zone.region}:${item.zone.side ?? ''}`} style={styles.line}>
                    {t(`physio.${item.reason}`, { zone: describeRegion(item.zone, t) })}
                </Text>
            ))}
            <Text style={styles.why}>{t('physio.why')}</Text>
            {showFlags ? (
                <RedFlags />
            ) : (
                <Pressable onPress={() => setShowFlags(true)} hitSlop={8} style={styles.link} accessibilityRole="button">
                    <Text style={styles.linkText}>{t('redFlags.show')}</Text>
                </Pressable>
            )}
            {onHistory && (
                <Pressable onPress={onHistory} hitSlop={8} style={styles.link} accessibilityRole="button" testID="physio-history">
                    <Text style={styles.historyText}>{t('physio.history')}</Text>
                </Pressable>
            )}
        </Card>
    );
};

const styles = StyleSheet.create({
    card: { borderColor: colors.error, marginBottom: spacing.l },
    title: { ...typography.bodyBold, color: colors.error },
    line: { ...typography.body, color: colors.text, fontSize: 15, marginTop: spacing.s },
    why: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.s },
    link: { alignSelf: 'flex-start', marginTop: spacing.m },
    linkText: { ...typography.bodyBold, color: colors.error, fontSize: 14 },
    historyText: { ...typography.bodyBold, color: colors.text, fontSize: 14 },
});
