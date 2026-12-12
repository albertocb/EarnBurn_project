import * as Haptics from 'expo-haptics';
import React, { useRef } from 'react';
import { GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { WARMUP_MS } from '../constants/timer';
import { useNow } from '../hooks/useNow';
import { useT } from '../i18n/useT';
import { elapsedAt, useTimerStore } from '../store/timerStore';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';
import { colors, typography } from '../theme/theme';
import { formatHms, formatMinSec, getRestProgress, getRingSegments, RING_LAP_MS } from '../training/sessionClock';
import { Arc, HourTicks, RING_BOX } from './RingParts';

/** Two taps closer than this end the rest; one tap alone does nothing. */
export const DOUBLE_TAP_MS = 400;

// Radii in the 200-unit ring box, outermost first.
const MAIN = { radius: 72, width: 12 };
const OVERTIME = { radius: 59, width: 7 };
const REST = { radius: 48, width: 5 };
/** Taps count inside the main ring, the rest ring included. */
const TAP_RADIUS = MAIN.radius - MAIN.width / 2;

interface SessionRingProps {
    size: number;
}

/**
 * The session clock as a one-hour dial: the warm-up in amber, lifting in the
 * accent colour and a second, inner lap past the hour. After a set it shows
 * the rest, counting up towards the exercise's suggested rest.
 *
 * Double tap inside the ring ends a rest; a long press pauses or resumes.
 */
export const SessionRing = ({ size }: SessionRingProps) => {
    const { t } = useT();
    const { isRunning, startedAtMs, accumulatedMs, warmupMs, toggle } = useTimerStore();
    const rest = useWorkoutDraftStore((state) => state.rest);
    const clearRest = useWorkoutDraftStore((state) => state.clearRest);
    const now = useNow(isRunning || rest !== null);
    const lastTapMs = useRef(0);

    const elapsedMs = elapsedAt({ isRunning, startedAtMs, accumulatedMs }, now);
    const warmupLimitMs = warmupMs ?? WARMUP_MS;
    const segments = getRingSegments(elapsedMs, warmupLimitMs);
    const isWarmup = elapsedMs < warmupLimitMs;
    const overtimeMinutes = Math.floor(Math.max(0, elapsedMs - RING_LAP_MS) / 60000);
    const restProgress = rest ? getRestProgress(rest, now) : null;
    const scale = size / RING_BOX;
    const arcOpacity = isRunning ? 1 : 0.35;

    const endRest = () => {
        lastTapMs.current = 0;
        clearRest();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    };

    const handlePress = (event: GestureResponderEvent) => {
        if (!rest) return;
        // The touch area is square; only the circle inside the main ring counts.
        const { locationX, locationY } = event.nativeEvent;
        const half = TAP_RADIUS * scale;
        if (Math.hypot(locationX - half, locationY - half) > half) return;

        const tapMs = Date.now();
        if (tapMs - lastTapMs.current <= DOUBLE_TAP_MS) {
            endRest();
        } else {
            lastTapMs.current = tapMs;
        }
    };

    const handleLongPress = () => {
        lastTapMs.current = 0;
        toggle();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
    };

    const phaseLabel = !isRunning
        ? t('session.paused')
        : isWarmup ? t('session.warmup') : t('session.label');
    const phaseColor = !isRunning ? colors.textSecondary : isWarmup ? colors.warning : colors.primary;
    const centerWidth = 2 * (REST.radius - REST.width) * scale;

    return (
        <View style={styles.container} testID="session-ring">
            <View style={{ width: size, height: size }}>
                <Svg width={size} height={size} viewBox={`0 0 ${RING_BOX} ${RING_BOX}`}>
                    <HourTicks minutes={Math.min(60, elapsedMs / 60000)} />
                    <Arc {...MAIN} color={colors.surfaceHighlight} to={1} />
                    <Arc {...MAIN} color={colors.warning} to={segments.warmupEnd} opacity={arcOpacity} testID="ring-warmup" />
                    <Arc {...MAIN} color={colors.primary} from={segments.warmupEnd} to={segments.workEnd} opacity={arcOpacity} testID="ring-work" />
                    <Arc {...OVERTIME} color={colors.surfaceHighlight} to={1} />
                    <Arc {...OVERTIME} color={colors.secondary} to={segments.overtime} opacity={arcOpacity} testID="ring-overtime" />
                    {restProgress && (
                        <>
                            <Arc {...REST} color={colors.surfaceHighlight} to={1} />
                            <Arc
                                {...REST}
                                color={restProgress.reached ? colors.accent : colors.text}
                                to={restProgress.reached ? 1 : restProgress.progress}
                                testID="ring-rest"
                            />
                        </>
                    )}
                </Svg>

                <View style={styles.center} pointerEvents="none">
                    {restProgress && rest ? (
                        <View style={[styles.centerContent, { width: centerWidth }]}>
                            <Text style={[styles.label, { color: restProgress.reached ? colors.accent : colors.textSecondary }]}>
                                {restProgress.reached ? t('rest.ready') : t('rest.label')}
                            </Text>
                            <Text
                                style={[styles.restTime, { fontSize: 44 * scale, color: restProgress.reached ? colors.accent : colors.text }]}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                testID="rest-time"
                            >
                                {formatMinSec(restProgress.elapsedMs)}
                            </Text>
                            <Text style={styles.sub}>{t('rest.goal', { time: formatMinSec(rest.goalMs) })}</Text>
                        </View>
                    ) : (
                        <View style={[styles.centerContent, { width: 2 * (OVERTIME.radius - OVERTIME.width) * scale }]}>
                            <Text style={[styles.label, { color: phaseColor }]}>{phaseLabel}</Text>
                            <Text
                                style={[styles.sessionTime, { fontSize: 30 * scale }]}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                testID="session-time"
                            >
                                {formatHms(elapsedMs)}
                            </Text>
                            {overtimeMinutes > 0 && (
                                <Text style={[styles.sub, { color: colors.secondary }]}>
                                    {t('session.overtime', { minutes: overtimeMinutes })}
                                </Text>
                            )}
                        </View>
                    )}
                </View>

                <Pressable
                    style={[styles.tapArea, {
                        width: 2 * TAP_RADIUS * scale,
                        height: 2 * TAP_RADIUS * scale,
                        borderRadius: TAP_RADIUS * scale,
                        top: (RING_BOX / 2 - TAP_RADIUS) * scale,
                        left: (RING_BOX / 2 - TAP_RADIUS) * scale,
                    }]}
                    onPress={handlePress}
                    onLongPress={handleLongPress}
                    delayLongPress={600}
                    accessibilityRole="button"
                    accessibilityLabel={rest ? t('rest.a11y.end') : t(isRunning ? 'session.a11y.pause' : 'session.a11y.resume')}
                    // Screen readers have no double tap of their own to spare: activating ends a rest,
                    // and otherwise pauses or resumes like the long press.
                    accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
                    onAccessibilityAction={(event) => {
                        if (event.nativeEvent.actionName === 'activate' && rest) {
                            endRest();
                        } else {
                            handleLongPress();
                        }
                    }}
                    testID="session-ring-tap"
                />
            </View>

            <Text style={styles.below} testID="session-ring-below">
                {rest
                    ? `${t('session.label')} ${formatHms(elapsedMs)}`
                    : !isRunning ? t('session.holdToResume') : ' '}
            </Text>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { alignItems: 'center' },
    center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    centerContent: { alignItems: 'center' },
    label: { ...typography.caption, fontWeight: '600', letterSpacing: 0.5 },
    sessionTime: {
        ...typography.h1,
        color: colors.text,
        fontVariant: ['tabular-nums'],
        includeFontPadding: false,
        textAlign: 'center',
    },
    restTime: {
        ...typography.h1,
        fontVariant: ['tabular-nums'],
        includeFontPadding: false,
        textAlign: 'center',
    },
    sub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    tapArea: { position: 'absolute' },
    below: { ...typography.caption, color: colors.textSecondary, fontVariant: ['tabular-nums'], marginTop: 4 },
});
