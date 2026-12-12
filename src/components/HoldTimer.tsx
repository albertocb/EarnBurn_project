import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg from 'react-native-svg';
import { useNow } from '../hooks/useNow';
import { useT } from '../i18n/useT';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { getHoldPhase, getHoldResult, holdLength, HOLD_LEAD_IN_SECONDS, HoldPhase, HoldProtocol } from '../training/holds';
import { Arc, RING_BOX } from './RingParts';

/** A set being held: what it asks for and when its start was tapped. */
export interface HoldRun {
    exerciseName: string;
    /** 1-based. */
    set: number;
    totalSets: number;
    protocol: HoldProtocol;
    startedAtMs: number;
}

interface HoldTimerProps {
    /** Null while no set is being held. */
    run: HoldRun | null;
    /** The set ended: the seconds of each contraction and how many were held. */
    onFinish: (result: { seconds: number; contractions: number }) => void;
    /** Stopped before anything was held. */
    onCancel: () => void;
}

const KEEP_AWAKE_TAG = 'hold-timer';

/** Which stretch of the set this is, so a change can be felt. */
const phaseKey = (phase: HoldPhase) =>
    phase.kind === 'hold' || phase.kind === 'pause' ? `${phase.kind}:${phase.contraction}` : phase.kind;

/**
 * Counts a timed set on the whole screen, readable from a machine: a few
 * seconds to get ready, then the hold (down to zero, or up towards the top of
 * a grip hold's range), with a buzz at each change. Stopping early keeps what
 * was held.
 */
export const HoldTimer = ({ run, onFinish, onCancel }: HoldTimerProps) => {
    const { t } = useT();
    const { width } = useWindowDimensions();
    const now = useNow(run !== null, 100);

    const phase = run ? getHoldPhase(run.protocol, Math.max(0, now - run.startedAtMs)) : null;
    const key = phase ? phaseKey(phase) : null;
    const minReached = run?.protocol.maxSeconds !== undefined && phase?.kind === 'hold'
        && phase.elapsedMs >= run.protocol.seconds * 1000;

    // The end of the set saves it, once.
    const finished = useRef<number | null>(null);
    useEffect(() => {
        if (!run || phase?.kind !== 'done' || finished.current === run.startedAtMs) return;
        finished.current = run.startedAtMs;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
        const result = getHoldResult(run.protocol, { kind: 'done' });
        if (result) onFinish(result);
    }, [run, phase?.kind, onFinish]);

    // A buzz when the hold starts, when it is time to let go, and when a grip hold reaches its goal.
    useEffect(() => {
        if (key?.startsWith('hold')) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => { });
        if (key?.startsWith('pause')) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    }, [key]);
    useEffect(() => {
        if (minReached) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
    }, [minReached]);

    const running = run !== null;
    useEffect(() => {
        if (!running) return;
        activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => { });
        return () => {
            deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => { });
        };
    }, [running]);

    const stop = () => {
        if (!run || !phase) return;
        const result = getHoldResult(run.protocol, phase);
        if (result) onFinish(result);
        else onCancel();
    };

    if (!run || !phase) return <Modal visible={false} transparent />;

    const { protocol } = run;
    const range = protocol.maxSeconds !== undefined;
    let label = t('hold.timer.ready');
    let count = HOLD_LEAD_IN_SECONDS;
    let progress = 0;
    let color = colors.warning;
    if (phase.kind === 'ready') {
        count = Math.ceil(phase.remainingMs / 1000);
        progress = 1 - phase.remainingMs / (HOLD_LEAD_IN_SECONDS * 1000);
    } else if (phase.kind === 'hold') {
        label = t('hold.timer.hold');
        color = colors.primary;
        // A grip hold counts up, to show how long it has lasted; a fixed one counts down.
        count = range ? Math.floor(phase.elapsedMs / 1000) : Math.ceil(phase.remainingMs / 1000);
        progress = phase.elapsedMs / (holdLength(protocol) * 1000);
    } else if (phase.kind === 'pause') {
        label = t('hold.timer.pause');
        color = colors.textSecondary;
        count = Math.ceil(phase.remainingMs / 1000);
        progress = 1 - phase.remainingMs / (protocol.pauseSeconds * 1000);
    }
    // During a pause, the contraction just held.
    const contraction = phase.kind === 'hold' || phase.kind === 'pause' ? phase.contraction : 0;
    const ringSize = Math.min(width - 2 * spacing.xl, 300);

    return (
        <Modal visible transparent animationType="fade" onRequestClose={stop} statusBarTranslucent>
            <View style={styles.overlay} testID="hold-timer">
                <Text style={styles.exercise} numberOfLines={2}>{run.exerciseName}</Text>
                <Text style={styles.set}>{t('hold.timer.set', { set: run.set, total: run.totalSets })}</Text>

                <View style={[styles.ring, { width: ringSize, height: ringSize }]}>
                    <Svg width={ringSize} height={ringSize} viewBox={`0 0 ${RING_BOX} ${RING_BOX}`} style={StyleSheet.absoluteFill}>
                        <Arc radius={88} width={10} color={colors.border} to={1} />
                        <Arc radius={88} width={10} color={color} to={Math.min(1, Math.max(0, progress))} />
                    </Svg>
                    <Text style={[styles.label, { color }]} testID="hold-timer-label">{label}</Text>
                    <Text style={[styles.count, { color }]} testID="hold-timer-count">{count}</Text>
                    {protocol.contractions > 1 && phase.kind !== 'ready' && (
                        <Text style={styles.detail}>
                            {t('hold.timer.contraction', { n: contraction + 1, total: protocol.contractions })}
                        </Text>
                    )}
                </View>

                {range && (
                    <Text style={[styles.goal, minReached && { color: colors.accent }]}>
                        {minReached
                            ? t('hold.timer.goalReached', { max: protocol.maxSeconds ?? 0 })
                            : t('hold.timer.goal', { min: protocol.seconds, max: protocol.maxSeconds ?? 0 })}
                    </Text>
                )}

                <Pressable
                    onPress={stop}
                    style={styles.stop}
                    accessibilityRole="button"
                    testID="hold-timer-stop"
                >
                    <Text style={styles.stopText}>{phase.kind === 'ready' ? t('common.cancel') : t('hold.timer.stop')}</Text>
                </Pressable>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: colors.background,
        alignItems: 'center',
        justifyContent: 'center',
        padding: spacing.xl,
        gap: spacing.m,
    },
    exercise: { ...typography.h2, color: colors.text, textAlign: 'center' },
    set: { ...typography.body, color: colors.textSecondary },
    ring: { alignItems: 'center', justifyContent: 'center', marginVertical: spacing.l },
    label: { ...typography.h3, textTransform: 'uppercase', letterSpacing: 1 },
    count: { fontSize: 96, fontWeight: '700', fontVariant: ['tabular-nums'], includeFontPadding: false },
    detail: { ...typography.body, color: colors.textSecondary },
    goal: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
    stop: {
        marginTop: spacing.l,
        paddingVertical: spacing.m,
        paddingHorizontal: spacing.xxl,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    stopText: { ...typography.h3, color: colors.text },
});
