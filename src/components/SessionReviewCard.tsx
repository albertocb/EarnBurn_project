import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n/useT';
import { useTimerStore } from '../store/timerStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { formatHoursMinutes } from '../training/sessionClock';
import { Button } from './common/Button';
import { Card } from './common/Card';

interface SessionReviewCardProps {
    onFinish: () => void;
    saving: boolean;
}

/**
 * On top of the workout once "I'm done" is answered: which time to save, with
 * the one up to the last set picked, and the way back to training.
 */
export const SessionReviewCard = ({ onFinish, saving }: SessionReviewCardProps) => {
    const { t } = useT();
    const review = useTimerStore((state) => state.review);
    const pickedMs = useTimerStore((state) => state.accumulatedMs);
    const pick = useTimerStore((state) => state.pickReviewTime);
    const confirmTraining = useTimerStore((state) => state.confirmTraining);
    if (!review) return null;

    const { proposedMs, fullMs, fromSet } = review;
    const sameTime = formatHoursMinutes(proposedMs) === formatHoursMinutes(fullMs);
    const options = [
        { id: 'proposed', ms: proposedMs, label: t(fromSet ? 'check.review.toSet' : 'check.review.toActivity') },
        { id: 'full', ms: fullMs, label: t('check.review.full') },
    ];

    return (
        <Card style={styles.card}>
            <Text style={styles.title}>{t('check.review.title')}</Text>
            <Text style={styles.text}>
                {sameTime ? t('check.review.textOneTime', { time: formatHoursMinutes(proposedMs) }) : t('check.review.text')}
            </Text>
            {!sameTime && (
                <View style={styles.options} accessibilityRole="radiogroup">
                    {options.map(({ id, ms, label }) => {
                        const selected = ms === pickedMs;
                        return (
                            <Pressable
                                key={id}
                                onPress={() => pick(ms)}
                                style={[styles.option, selected && styles.optionSelected]}
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                                testID={`review-${id}`}
                            >
                                <Text style={[styles.time, selected && styles.timeSelected]}>{formatHoursMinutes(ms)}</Text>
                                <Text style={styles.label}>{label}</Text>
                            </Pressable>
                        );
                    })}
                </View>
            )}
            <Button title={t('workout.finish')} onPress={onFinish} loading={saving} style={styles.finish} testID="review-finish" />
            <Pressable onPress={confirmTraining} hitSlop={8} accessibilityRole="button" style={styles.resume} testID="review-resume">
                <Text style={styles.resumeText}>{t('check.resume')}</Text>
            </Pressable>
        </Card>
    );
};

const styles = StyleSheet.create({
    card: { borderColor: colors.primary },
    title: { ...typography.bodyBold, color: colors.primary },
    text: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    options: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.m },
    option: {
        flex: 1,
        padding: spacing.m,
        borderRadius: borderRadius.l,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryBg },
    time: { ...typography.h3, color: colors.textSecondary },
    timeSelected: { color: colors.text },
    label: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    finish: { marginTop: spacing.m },
    resume: { alignSelf: 'center', marginTop: spacing.m },
    resumeText: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', fontSize: 13 },
});
