import * as Haptics from 'expo-haptics';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { WARMUP_MS } from '../constants/timer';
import { useNow } from '../hooks/useNow';
import { useT } from '../i18n/useT';
import { elapsedAt, useTimerStore } from '../store/timerStore';
import { colors, typography } from '../theme/theme';
import { formatHms, getRingSegments, RING_LAP_MS } from '../training/sessionClock';
import { Arc, HourTicks, RING_BOX } from './RingParts';

const RING_SIZE = 44;

/**
 * The session clock in small, for the screens other than the workout itself:
 * the same one-hour dial as the big ring, next to the time. Hidden when no
 * session is running. A long press pauses or resumes.
 */
export const TimerBar = () => {
    const { t } = useT();
    const { isRunning, startedAtMs, accumulatedMs, warmupMs, toggle } = useTimerStore();
    const now = useNow(isRunning);

    const elapsedMs = elapsedAt({ isRunning, startedAtMs, accumulatedMs }, now);
    if (!isRunning && elapsedMs === 0) return null;

    const warmupLimitMs = warmupMs ?? WARMUP_MS;
    const segments = getRingSegments(elapsedMs, warmupLimitMs);
    const isWarmup = elapsedMs < warmupLimitMs;
    const overtimeMinutes = Math.floor(Math.max(0, elapsedMs - RING_LAP_MS) / 60000);
    const opacity = isRunning ? 1 : 0.35;

    const label = !isRunning ? t('session.paused') : isWarmup ? t('session.warmup') : t('session.label');
    const labelColor = !isRunning ? colors.textSecondary : isWarmup ? colors.warning : colors.primary;

    return (
        <Pressable
            style={styles.container}
            onLongPress={() => {
                toggle();
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
            }}
            delayLongPress={600}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${formatHms(elapsedMs)}`}
            accessibilityHint={t(isRunning ? 'session.a11y.pause' : 'session.a11y.resume')}
            accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
            onAccessibilityAction={toggle}
            testID="timer-bar"
        >
            <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_BOX} ${RING_BOX}`}>
                <HourTicks minutes={Math.min(60, elapsedMs / 60000)} quartersOnly />
                <Arc radius={72} width={22} color={colors.surfaceHighlight} to={1} />
                <Arc radius={72} width={22} color={colors.warning} to={segments.warmupEnd} opacity={opacity} />
                <Arc radius={72} width={22} color={colors.primary} from={segments.warmupEnd} to={segments.workEnd} opacity={opacity} />
                {segments.overtime > 0 && (
                    <Arc radius={48} width={14} color={colors.secondary} to={segments.overtime} opacity={opacity} />
                )}
            </Svg>
            <View>
                <Text style={[styles.label, { color: labelColor }]}>
                    {label}
                    {overtimeMinutes > 0 && (
                        <Text style={{ color: colors.secondary }}>{` · ${t('session.overtime', { minutes: overtimeMinutes })}`}</Text>
                    )}
                </Text>
                <Text style={styles.time} testID="timer-bar-time">{formatHms(elapsedMs)}</Text>
            </View>
        </Pressable>
    );
};

const styles = StyleSheet.create({
    container: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    label: { ...typography.caption, fontWeight: '600' },
    time: {
        ...typography.h3,
        fontSize: 22,
        color: colors.text,
        fontVariant: ['tabular-nums'],
        includeFontPadding: false,
    },
});
