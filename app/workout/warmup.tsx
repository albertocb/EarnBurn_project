import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Button } from '../../src/components/common/Button';
import { WarmupIcon } from '../../src/components/WarmupIcon';
import { WARMUP_MS } from '../../src/constants/timer';
import { localizeDayName } from '../../src/i18n/content';
import { useT } from '../../src/i18n/useT';
import { showDialog } from '../../src/store/dialogStore';
import { useTimerStore } from '../../src/store/timerStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

const RING_SIZE = 240;
const RING_STROKE = 10;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function WarmupScreen() {
    const router = useRouter();
    const { t, language } = useT();
    const draft = useWorkoutDraftStore((state) => state.draft);
    const clearDraft = useWorkoutDraftStore((state) => state.clearDraft);
    const { getElapsedMs, isRunning, toggle } = useTimerStore();

    const [remainingMs, setRemainingMs] = useState(WARMUP_MS);
    const [progress, setProgress] = useState(0); // 0 → 1

    const isComplete = remainingMs <= 0;
    const isPaused = !isRunning && !isComplete;

    // Nobody touches the phone while warming up; keep the countdown visible.
    useKeepAwake();

    // ── Tick loop ──────────────────────────────────────────────
    useEffect(() => {
        const update = () => {
            const elapsed = getElapsedMs();
            const rem = Math.max(0, WARMUP_MS - elapsed);
            setRemainingMs(rem);
            setProgress(Math.min(1, elapsed / WARMUP_MS));
        };

        update(); // initial

        const interval = setInterval(update, 500);
        return () => clearInterval(interval);
    }, [getElapsedMs, isRunning]);

    // ── Leaving ────────────────────────────────────────────────
    /** Ends the warm-up and opens the logger; workout time counts from here. */
    const beginWorkout = () => {
        const timer = useTimerStore.getState();
        timer.endWarmup();
        timer.start(); // in case the warm-up was paused when it was skipped
        // Pops back to the tabs instead of stacking a second copy of them.
        router.dismissTo('/(tabs)/workout');
    };

    const confirmSkip = () => {
        showDialog(t('warmup.skip.title'), t('warmup.skip.message'), [
            { text: t('warmup.skip.keep'), style: 'cancel' },
            { text: t('warmup.skip.confirm'), onPress: beginWorkout },
        ]);
    };

    const confirmCancel = useCallback(() => {
        showDialog(t('warmup.cancel.title'), t('warmup.cancel.message'), [
            { text: t('common.keepGoing'), style: 'cancel' },
            {
                text: t('warmup.cancel.confirm'),
                style: 'destructive',
                onPress: () => {
                    useTimerStore.getState().stop();
                    clearDraft();
                    if (router.canGoBack()) {
                        router.back();
                    } else {
                        router.replace('/');
                    }
                },
            },
        ]);
    }, [clearDraft, router, t]);

    // ── Hardware back (Android) asks before abandoning the workout ──
    useEffect(() => {
        if (Platform.OS !== 'android') return;

        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            confirmCancel();
            return true;
        });
        return () => sub.remove();
    }, [confirmCancel]);

    // ── Format mm:ss ───────────────────────────────────────────
    const totalSeconds = Math.ceil(remainingMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const pad = (n: number) => n.toString().padStart(2, '0');
    const timeDisplay = `${pad(minutes)}:${pad(seconds)}`;

    // ── Tap to toggle timer ────────────────────────────────────
    const handleScreenTap = () => {
        if (isComplete) return; // don't toggle once done
        toggle();
    };

    // ── Navigate to workout ────────────────────────────────────
    const handleStart = () => {
        if (!isComplete) return;
        beginWorkout();
    };

    // ── Progress ring ──────────────────────────────────────────
    const ringColor = isComplete ? colors.primary : (isPaused ? colors.textDisabled : colors.warning);

    return (
        <Pressable
            style={styles.container}
            onPress={handleScreenTap}
            testID="warmup-screen"
        >
            {/* Header context */}
            <View style={styles.header}>
                <Text style={styles.label}>{t('warmup.label')}</Text>
                {draft && (
                    <Text style={styles.subtitle}>
                        {t('warmup.subtitle', { day: localizeDayName(draft.dayName, language), week: draft.week })}
                    </Text>
                )}
            </View>

            {/* Progress Ring + Timer area */}
            <View style={styles.ringContainer}>
                {/* Track, then the elapsed share of the warm-up drawn clockwise from the top */}
                <Svg width={RING_SIZE} height={RING_SIZE} style={styles.ring}>
                    <Circle
                        cx={RING_CENTER}
                        cy={RING_CENTER}
                        r={RING_RADIUS}
                        stroke={colors.surfaceHighlight}
                        strokeWidth={RING_STROKE}
                        fill="none"
                    />
                    {progress > 0 && (
                        <Circle
                            cx={RING_CENTER}
                            cy={RING_CENTER}
                            r={RING_RADIUS}
                            stroke={ringColor}
                            strokeWidth={RING_STROKE}
                            strokeLinecap="round"
                            strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                            strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                            transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
                            fill="none"
                            testID="warmup-progress-arc"
                        />
                    )}
                </Svg>

                {/* Center content */}
                <View style={styles.centerContent}>
                    {!isComplete && !isPaused && (
                        <View style={styles.warmupIcon}>
                            <WarmupIcon size={64} />
                        </View>
                    )}
                    <Text
                        style={[
                            styles.countdown,
                            isComplete && { color: colors.primary },
                            isPaused && { color: colors.textDisabled },
                        ]}
                        testID="warmup-countdown"
                    >
                        {isComplete ? t('warmup.ready') : timeDisplay}
                    </Text>
                    {!isComplete && !isPaused && (
                        <Text style={styles.countdownLabel}>{t('warmup.remaining')}</Text>
                    )}
                </View>

                {/* ── Pause Overlay ─────────────────────────────── */}
                {isPaused && (
                    <View style={styles.pauseOverlay} testID="pause-overlay">
                        <Ionicons
                            name="play"
                            size={48}
                            color={colors.primary}
                            testID="pause-play-icon"
                        />
                        <Text style={styles.pausedText}>{t('warmup.paused')}</Text>
                        <Text style={styles.tapHint}>{t('warmup.tapToResume')}</Text>
                    </View>
                )}
            </View>

            {/* Motivational text */}
            <Text style={styles.motivational}>
                {isComplete
                    ? t('warmup.done')
                    : isPaused
                        ? t('warmup.tapAnywhere')
                        : t('warmup.prepare')}
            </Text>

            {/* Start button */}
            <View style={styles.buttonContainer}>
                <Button
                    title={isComplete ? t('warmup.start') : t('warmup.warming')}
                    onPress={handleStart}
                    disabled={!isComplete}
                    style={[
                        styles.button,
                        !isComplete && styles.buttonDisabled,
                    ]}
                    testID="start-workout-button"
                />

                <View style={styles.secondaryActions}>
                    <Pressable onPress={confirmCancel} hitSlop={12} testID="cancel-workout-button">
                        <Text style={styles.secondaryText}>{t('warmup.cancelLink')}</Text>
                    </Pressable>
                    {!isComplete && (
                        <Pressable onPress={confirmSkip} hitSlop={12} testID="skip-warmup-button">
                            <Text style={[styles.secondaryText, { color: colors.text }]}>{t('warmup.skipLink')}</Text>
                        </Pressable>
                    )}
                </View>
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: spacing.l,
    },
    header: {
        alignItems: 'center',
        marginBottom: spacing.xl,
    },
    label: {
        ...typography.caption,
        fontSize: 14,
        letterSpacing: 4,
        color: colors.warning,
        fontWeight: '700',
        marginBottom: spacing.xs,
    },
    subtitle: {
        ...typography.body,
        color: colors.textSecondary,
        fontSize: 14,
    },

    // ── Progress ring ──
    ringContainer: {
        width: RING_SIZE,
        height: RING_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: spacing.xl,
    },
    ring: {
        position: 'absolute',
    },
    centerContent: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    warmupIcon: {
        marginBottom: spacing.xs,
    },
    countdown: {
        ...typography.h1,
        fontSize: 52,
        fontWeight: '800',
        color: colors.primary,
        fontVariant: ['tabular-nums'],
    },
    countdownLabel: {
        ...typography.caption,
        color: colors.textDim,
        fontSize: 13,
        marginTop: spacing.xs,
        textTransform: 'uppercase',
        letterSpacing: 2,
    },

    // ── Pause overlay ──
    pauseOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: colors.overlay,
        borderRadius: RING_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pausedText: {
        ...typography.bodyBold,
        color: colors.primary,
        fontSize: 16,
        letterSpacing: 3,
        marginTop: spacing.s,
    },
    tapHint: {
        ...typography.caption,
        color: colors.textDim,
        fontSize: 12,
        marginTop: spacing.xs,
        textTransform: 'uppercase',
        letterSpacing: 1,
    },

    // ── Bottom ──
    motivational: {
        ...typography.body,
        color: colors.textSecondary,
        textAlign: 'center',
        fontSize: 15,
        marginBottom: spacing.xxl,
        lineHeight: 22,
    },
    buttonContainer: {
        width: '100%',
        paddingHorizontal: spacing.l,
    },
    button: {
        borderRadius: borderRadius.m,
    },
    buttonDisabled: {
        opacity: 0.4,
    },
    secondaryActions: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        marginTop: spacing.l,
    },
    secondaryText: {
        ...typography.body,
        color: colors.textSecondary,
        fontSize: 14,
        fontWeight: '600',
    },
});
