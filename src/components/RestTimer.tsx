import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n/useT';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';

const KEEP_AWAKE_TAG = 'rest-timer';
const STEP_SECONDS = 15;

function formatClock(ms: number): string {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * Countdown between sets. It starts when a set is ticked off and floats above
 * the workout until the next set or until it is dismissed.
 */
export const RestTimer = () => {
    const rest = useWorkoutDraftStore((state) => state.rest);
    const adjustRest = useWorkoutDraftStore((state) => state.adjustRest);
    const clearRest = useWorkoutDraftStore((state) => state.clearRest);
    const { t } = useT();
    const [remainingMs, setRemainingMs] = useState(0);

    useEffect(() => {
        if (!rest) return;

        // Only buzz for a rest seen running: one that ended while the app was
        // closed should not go off the moment the screen comes back.
        let shouldNotify = rest.endsAtMs > Date.now();

        const tick = () => {
            const remaining = Math.max(0, rest.endsAtMs - Date.now());
            setRemainingMs(remaining);
            if (remaining === 0 && shouldNotify) {
                shouldNotify = false;
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
            }
        };

        tick();
        const interval = setInterval(tick, 250);
        return () => clearInterval(interval);
    }, [rest]);

    const isCounting = rest !== null && remainingMs > 0;

    // The buzz at the end is the whole point, and it cannot happen with the
    // screen asleep, so hold the screen on while a rest is counting down.
    useEffect(() => {
        if (!isCounting) return;
        activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => { });
        return () => {
            deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => { });
        };
    }, [isCounting]);

    if (!rest) return null;

    const progress = rest.durationMs > 0 ? Math.min(1, remainingMs / rest.durationMs) : 0;

    return (
        <View style={[styles.bar, !isCounting && styles.barDone]} testID="rest-timer">
            <View style={[styles.fill, { width: `${progress * 100}%` }]} />

            <View style={styles.info}>
                <Text style={styles.label}>{isCounting ? t('rest.label') : t('rest.over')}</Text>
                <Text style={[styles.time, !isCounting && styles.timeDone]} testID="rest-timer-time">
                    {isCounting ? formatClock(remainingMs) : t('rest.go')}
                </Text>
            </View>

            <View style={styles.actions}>
                {isCounting && (
                    <>
                        <Pressable
                            style={styles.step}
                            onPress={() => adjustRest(-STEP_SECONDS)}
                            accessibilityLabel={t('rest.shorten', { seconds: STEP_SECONDS })}
                            hitSlop={8}
                        >
                            <Text style={styles.stepText}>−{STEP_SECONDS}s</Text>
                        </Pressable>
                        <Pressable
                            style={styles.step}
                            onPress={() => adjustRest(STEP_SECONDS)}
                            accessibilityLabel={t('rest.extend', { seconds: STEP_SECONDS })}
                            hitSlop={8}
                        >
                            <Text style={styles.stepText}>+{STEP_SECONDS}s</Text>
                        </Pressable>
                    </>
                )}
                <Pressable
                    onPress={clearRest}
                    accessibilityLabel={isCounting ? t('rest.skip') : t('rest.dismiss')}
                    hitSlop={12}
                >
                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                </Pressable>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: spacing.m,
        marginBottom: spacing.s,
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.l,
        backgroundColor: colors.surfaceHighlight,
        borderWidth: 1,
        borderColor: colors.secondary,
        overflow: 'hidden',
    },
    barDone: {
        borderColor: colors.accent,
    },
    fill: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 229, 255, 0.12)',
    },
    info: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.s },
    label: { ...typography.caption, color: colors.textSecondary, letterSpacing: 2, fontWeight: '700' },
    time: {
        ...typography.h2,
        color: colors.secondary,
        fontVariant: ['tabular-nums'],
    },
    timeDone: { color: colors.accent },
    actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    step: {
        paddingHorizontal: spacing.s,
        paddingVertical: spacing.xs,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
    },
    stepText: { ...typography.caption, color: colors.text, fontWeight: '700' },
});
