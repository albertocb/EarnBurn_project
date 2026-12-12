import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { useNow } from '../hooks/useNow';
import { useT } from '../i18n/useT';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { formatMinSec, getRestProgress } from '../training/sessionClock';
import { Arc, RING_BOX } from './RingParts';

interface RestTimerProps {
    /** The session ring shows the rest itself while it is on screen. */
    hidden?: boolean;
}

/**
 * The rest between sets, pinned under the workout while the session ring is
 * scrolled out of sight. It counts up; the goal is the suggested rest.
 */
export const RestTimer = ({ hidden = false }: RestTimerProps) => {
    const rest = useWorkoutDraftStore((state) => state.rest);
    const clearRest = useWorkoutDraftStore((state) => state.clearRest);
    const { t } = useT();
    const now = useNow(rest !== null && !hidden);

    if (!rest || hidden) return null;

    const { elapsedMs, progress, reached } = getRestProgress(rest, now);
    const accent = reached ? colors.accent : colors.text;

    return (
        <View style={[styles.bar, reached && styles.barReached]} testID="rest-timer">
            <Svg width={34} height={34} viewBox={`0 0 ${RING_BOX} ${RING_BOX}`}>
                <Arc radius={80} width={26} color={colors.border} to={1} />
                <Arc radius={80} width={26} color={accent} to={reached ? 1 : progress} />
            </Svg>

            <View style={styles.info}>
                <Text style={[styles.label, reached && { color: colors.accent }]}>
                    {reached ? t('rest.ready') : t('rest.label')}
                    {` · ${t('rest.goal', { time: formatMinSec(rest.goalMs) })}`}
                </Text>
                <Text style={[styles.time, { color: accent }]} testID="rest-timer-time">
                    {formatMinSec(elapsedMs)}
                </Text>
            </View>

            <Pressable onPress={clearRest} accessibilityLabel={t('rest.a11y.end')} hitSlop={12}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
        </View>
    );
};

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        marginHorizontal: spacing.m,
        marginBottom: spacing.s,
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.l,
        backgroundColor: colors.surfaceHighlight,
        borderWidth: 1,
        borderColor: colors.border,
    },
    barReached: { borderColor: colors.accent },
    info: { flex: 1 },
    label: { ...typography.caption, color: colors.textSecondary },
    time: { ...typography.h2, fontVariant: ['tabular-nums'], includeFontPadding: false },
});
