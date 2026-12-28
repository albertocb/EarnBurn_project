import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen } from '../src/components/AppScreen';
import { Button } from '../src/components/common/Button';
import { Card } from '../src/components/common/Card';
import { dateLocale, formatDayRange, Language } from '../src/i18n';
import { useT } from '../src/i18n/useT';
import { openExactAlarmSettings, requestGymReminderPermission } from '../src/services/gymReminderService';
import { showDialog } from '../src/store/dialogStore';
import { useGymScheduleStore } from '../src/store/gymScheduleStore';
import { upcomingRanges } from '../src/training/daysOff';
import { formatClock, hasStartTime, NO_START_TIME, reminderTimes } from '../src/training/gymReminders';
import { borderRadius, colors, spacing, typography } from '../src/theme/theme';

/** Monday first, as the week is read in Spain. Values are `Date.getDay()`. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const MINUTES_PER_DAY = 24 * 60;
const TIME_STEP = 15;
const DURATION_STEP = 5;
const MAX_DURATION = 180;
/** Where the first press of the start time lands: far from 00:00 by 15-minute steps otherwise. */
const FIRST_START = 12 * 60;

/** "L", "M"… for a day of the week, in the app's language. */
function weekdayLabel(weekday: number, language: Language): string {
    // 4 Jan 2026 was a Sunday.
    const date = new Date(2026, 0, 4 + weekday);
    const label = date.toLocaleDateString(dateLocale(language), { weekday: 'short' });
    return label.charAt(0).toLocaleUpperCase() + label.slice(1).replace('.', '');
}

interface StepperProps {
    label: string;
    value: string;
    onDecrease: () => void;
    onIncrease: () => void;
    decreaseLabel: string;
    increaseLabel: string;
    testID: string;
}

const Stepper = ({ label, value, onDecrease, onIncrease, decreaseLabel, increaseLabel, testID }: StepperProps) => (
    <View style={styles.stepperRow}>
        <Text style={styles.settingText}>{label}</Text>
        <View style={styles.stepper}>
            <Pressable
                onPress={onDecrease}
                style={styles.stepButton}
                accessibilityRole="button"
                accessibilityLabel={`${decreaseLabel}: ${label}`}
                hitSlop={6}
                testID={`${testID}-decrease`}
            >
                <Ionicons name="remove" size={20} color={colors.text} />
            </Pressable>
            <Text style={styles.stepValue} testID={`${testID}-value`}>{value}</Text>
            <Pressable
                onPress={onIncrease}
                style={styles.stepButton}
                accessibilityRole="button"
                accessibilityLabel={`${increaseLabel}: ${label}`}
                hitSlop={6}
                testID={`${testID}-increase`}
            >
                <Ionicons name="add" size={20} color={colors.text} />
            </Pressable>
        </View>
    </View>
);

/**
 * When the athlete goes to the gym. From the session's start, the trip and the
 * time to get ready, the app reminds them to get ready and to leave.
 */
export default function GymScheduleScreen() {
    const { t, language } = useT();
    const router = useRouter();
    const schedule = useGymScheduleStore();
    const { update } = schedule;
    const times = reminderTimes(schedule);
    const nextOff = upcomingRanges(schedule.daysOff, new Date())[0];

    const toggleEnabled = async (enabled: boolean) => {
        if (!enabled) {
            update({ enabled: false });
            return;
        }
        const granted = await requestGymReminderPermission();
        if (!granted) {
            showDialog(t('gym.denied.title'), t('gym.denied.message'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('gym.denied.open'), onPress: () => Linking.openSettings() },
            ], { tone: 'warning' });
            return;
        }
        update({ enabled: true, daysChosen: true });
    };

    const toggleDay = (weekday: number) => {
        const weekdays = schedule.weekdays.includes(weekday)
            ? schedule.weekdays.filter((day) => day !== weekday)
            : [...schedule.weekdays, weekday].sort();
        update({ weekdays, daysChosen: true });
    };

    const wrapDay = (minutes: number) => (minutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const shiftStart = (delta: number) => {
        if (!hasStartTime(schedule)) {
            update({ sessionStart: FIRST_START });
            return;
        }
        const next = wrapDay(schedule.sessionStart + delta);
        // 00:00 means "not chosen", so stepping past midnight skips it.
        update({ sessionStart: next === NO_START_TIME ? wrapDay(next + delta) : next });
    };
    const clampDuration = (minutes: number) => Math.max(0, Math.min(MAX_DURATION, minutes));

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Stack.Screen options={{ title: t('gym.title') }} />

            <Card>
                <View style={styles.settingRow}>
                    <Text style={[styles.settingText, styles.flex]}>{t('gym.enable')}</Text>
                    <Switch
                        value={schedule.enabled}
                        onValueChange={toggleEnabled}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                        testID="gym-enabled"
                    />
                </View>
                <Text style={styles.settingHint}>{t('gym.enableHint')}</Text>
            </Card>

            <Card>
                <Text style={styles.settingText}>{t('gym.days')}</Text>
                <View style={styles.days}>
                    {WEEK.map((weekday) => {
                        const selected = schedule.weekdays.includes(weekday);
                        return (
                            <Pressable
                                key={weekday}
                                onPress={() => toggleDay(weekday)}
                                style={[styles.dayChip, selected && styles.dayChipSelected]}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: selected }}
                                testID={`gym-day-${weekday}`}
                            >
                                <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                                    {weekdayLabel(weekday, language)}
                                </Text>
                            </Pressable>
                        );
                    })}
                </View>
                {schedule.weekdays.length === 0 && (
                    <Text style={[styles.alert]}>{t('gym.noDays')}</Text>
                )}
                <Text style={styles.settingHint}>{t('gym.daysHint')}</Text>
                {!schedule.enabled && !schedule.daysChosen && schedule.weekdays.length > 0 && (
                    <Button
                        title={t('gym.useDays')}
                        variant="secondary"
                        onPress={() => update({ daysChosen: true })}
                        style={styles.useDays}
                    />
                )}
            </Card>

            <Pressable onPress={() => router.push('/days-off')} accessibilityRole="button" testID="gym-days-off">
                <Card style={styles.settingRow}>
                    <View style={styles.flex}>
                        <Text style={styles.settingText}>{t('daysOff.title')}</Text>
                        <Text style={styles.settingHint}>
                            {nextOff
                                ? t('daysOff.summary.next', { range: formatDayRange(nextOff, new Date(), language) })
                                : t('daysOff.summary.none')}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Card>
            </Pressable>

            <Card>
                <Stepper
                    label={t('gym.sessionStart')}
                    value={formatClock(schedule.sessionStart)}
                    onDecrease={() => shiftStart(-TIME_STEP)}
                    onIncrease={() => shiftStart(TIME_STEP)}
                    decreaseLabel={t('gym.earlier')}
                    increaseLabel={t('gym.later')}
                    testID="gym-start"
                />
                <View style={styles.settingDivider} />
                <Stepper
                    label={t('gym.travel')}
                    value={t('gym.minutes', { n: schedule.travelMinutes })}
                    onDecrease={() => update({ travelMinutes: clampDuration(schedule.travelMinutes - DURATION_STEP) })}
                    onIncrease={() => update({ travelMinutes: clampDuration(schedule.travelMinutes + DURATION_STEP) })}
                    decreaseLabel={t('gym.less')}
                    increaseLabel={t('gym.more')}
                    testID="gym-travel"
                />
                <View style={styles.settingDivider} />
                <Stepper
                    label={t('gym.prep')}
                    value={t('gym.minutes', { n: schedule.prepMinutes })}
                    onDecrease={() => update({ prepMinutes: clampDuration(schedule.prepMinutes - DURATION_STEP) })}
                    onIncrease={() => update({ prepMinutes: clampDuration(schedule.prepMinutes + DURATION_STEP) })}
                    decreaseLabel={t('gym.less')}
                    increaseLabel={t('gym.more')}
                    testID="gym-prep"
                />
            </Card>

            <Card style={styles.previewCard}>
                <Ionicons name="alarm-outline" size={22} color={colors.primary} />
                <View style={styles.flex}>
                    <Text style={styles.previewText} testID="gym-preview">
                        {hasStartTime(schedule)
                            ? t('gym.preview', { prepare: formatClock(times.prepare), leave: formatClock(times.leave) })
                            : t('gym.preview.noStart')}
                    </Text>
                    <Text style={styles.settingHint}>{t('gym.previewHint')}</Text>
                </View>
            </Card>

            {Platform.OS === 'android' && schedule.enabled && (
                <Card>
                    <Text style={styles.settingText}>{t('gym.exact.title')}</Text>
                    <Text style={[styles.settingHint, { marginBottom: spacing.m }]}>{t('gym.exact.hint')}</Text>
                    <Button title={t('gym.exact.open')} onPress={openExactAlarmSettings} />
                </Card>
            )}
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    flex: { flex: 1 },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    settingText: { ...typography.body, color: colors.text },
    settingHint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
    settingDivider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.m },
    alert: { ...typography.alert, color: colors.warning, marginTop: spacing.s },
    days: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m },
    dayChip: {
        width: 40,
        height: 40,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    useDays: { marginTop: spacing.m },
    dayChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    dayText: { ...typography.caption, color: colors.textSecondary, fontWeight: '700' },
    dayTextSelected: { color: colors.background },
    stepperRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    stepButton: {
        width: 36,
        height: 36,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceHighlight,
        borderWidth: 1,
        borderColor: colors.border,
    },
    stepValue: { ...typography.bodyBold, minWidth: 64, textAlign: 'center' },
    previewCard: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m },
    previewText: { ...typography.bodyBold },
});
