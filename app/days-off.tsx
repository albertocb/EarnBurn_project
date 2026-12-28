import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen } from '../src/components/AppScreen';
import { Card } from '../src/components/common/Card';
import { dateLocale, formatDayRange } from '../src/i18n';
import { useT } from '../src/i18n/useT';
import { useGymScheduleStore } from '../src/store/gymScheduleStore';
import { borderRadius, colors, spacing, typography } from '../src/theme/theme';
import {
    addDaysOff,
    MONTHS_AHEAD,
    monthWeeks,
    removeDaysOff,
    toggleDayOff,
    upcomingRanges,
    withoutOldDays,
} from '../src/training/daysOff';
import { toLocalDayKey } from '../src/utils/date';

type Mode = 'single' | 'range';
const MODES: Mode[] = ['single', 'range'];

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * A calendar to mark ahead the days without training, one by one or from the
 * first to the last. The reason is never asked. See docs/gym-reminders.md.
 */
export default function DaysOffScreen() {
    const { t, tp, language } = useT();
    const daysOff = useGymScheduleStore((state) => state.daysOff);
    const weekdays = useGymScheduleStore((state) => state.weekdays);
    const update = useGymScheduleStore((state) => state.update);
    const [mode, setMode] = useState<Mode>('single');
    /** First day of the range being marked, until its last one is tapped. */
    const [rangeStart, setRangeStart] = useState<string | null>(null);
    /** Months after the current one. */
    const [offset, setOffset] = useState(0);

    const now = new Date();
    const today = toLocalDayKey(now);
    const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const locale = dateLocale(language);
    const save = (days: string[]) => update({ daysOff: withoutOldDays(days, now) });

    const changeMode = (next: Mode) => {
        setMode(next);
        setRangeStart(null);
    };

    const pressDay = (key: string) => {
        if (mode === 'single') {
            save(toggleDayOff(daysOff, key));
        } else if (rangeStart === null) {
            setRangeStart(key);
        } else {
            save(addDaysOff(daysOff, rangeStart, key));
            setRangeStart(null);
        }
    };

    const hint = mode === 'single'
        ? t('daysOff.hint.single')
        : rangeStart === null
            ? t('daysOff.hint.rangeStart')
            : t('daysOff.hint.rangeEnd', { day: formatDayRange({ start: rangeStart, end: rangeStart }, now, language) });

    const ranges = upcomingRanges(daysOff, now);

    const monthArrow = (step: -1 | 1) => {
        const disabled = step < 0 ? offset === 0 : offset === MONTHS_AHEAD;
        return (
            <Pressable
                onPress={() => setOffset(offset + step)}
                disabled={disabled}
                hitSlop={spacing.s}
                style={styles.arrow}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                accessibilityLabel={t(step < 0 ? 'daysOff.previousMonth' : 'daysOff.nextMonth')}
                testID={step < 0 ? 'days-off-previous' : 'days-off-next'}
            >
                <Ionicons
                    name={step < 0 ? 'chevron-back' : 'chevron-forward'}
                    size={22}
                    color={disabled ? colors.textDisabled : colors.text}
                />
            </Pressable>
        );
    };

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Stack.Screen options={{ title: t('daysOff.title') }} />

            <Text style={styles.intro}>{t('daysOff.hint')}</Text>

            <View style={styles.modes}>
                {MODES.map((value) => (
                    <Pressable
                        key={value}
                        onPress={() => changeMode(value)}
                        style={[styles.mode, mode === value && styles.modeSelected]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: mode === value }}
                        testID={`days-off-mode-${value}`}
                    >
                        <Text style={[styles.modeText, mode === value && styles.modeTextSelected]}>
                            {t(`daysOff.mode.${value}`)}
                        </Text>
                    </Pressable>
                ))}
            </View>

            <Card>
                <View style={styles.monthRow}>
                    {monthArrow(-1)}
                    <Text style={styles.month} testID="days-off-month">
                        {capitalize(month.toLocaleDateString(locale, { month: 'long', year: 'numeric' }))}
                    </Text>
                    {monthArrow(1)}
                </View>
                <Text style={[styles.hint, rangeStart !== null && styles.hintActive]} testID="days-off-hint">{hint}</Text>

                <View style={styles.week}>
                    {/* 5 January 2026 was a Monday. */}
                    {Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 5 + i)).map((day) => (
                        <Text key={day.getDay()} style={styles.weekday}>
                            {capitalize(day.toLocaleDateString(locale, { weekday: 'short' }).replace('.', ''))}
                        </Text>
                    ))}
                </View>
                {monthWeeks(month.getFullYear(), month.getMonth()).map((week, row) => (
                    <View key={row} style={styles.week}>
                        {week.map((day, column) => {
                            if (!day) return <View key={column} style={styles.cell} />;
                            const key = toLocalDayKey(day);
                            const off = daysOff.includes(key);
                            const past = key < today;
                            return (
                                <Pressable
                                    key={column}
                                    onPress={() => pressDay(key)}
                                    disabled={past}
                                    style={styles.cell}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: off, disabled: past }}
                                    accessibilityLabel={day.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                                    testID={`day-${key}`}
                                >
                                    <View style={[
                                        styles.day,
                                        key === today && styles.dayToday,
                                        off && styles.dayOff,
                                        key === rangeStart && styles.dayStart,
                                        past && styles.dayPast,
                                    ]}>
                                        <Text style={[styles.dayText, off && styles.dayTextOff]}>{day.getDate()}</Text>
                                        {!off && weekdays.includes(day.getDay()) && <View style={[styles.dot, styles.dayDot]} />}
                                    </View>
                                </Pressable>
                            );
                        })}
                    </View>
                ))}

                <View style={styles.legend}>
                    <View style={styles.dot} />
                    <Text style={styles.legendText}>{t('daysOff.legend.gym')}</Text>
                    <View style={styles.legendOff} />
                    <Text style={styles.legendText}>{t('daysOff.legend.off')}</Text>
                </View>
            </Card>

            {ranges.length > 0 && (
                <Card>
                    <Text style={styles.listTitle}>{t('daysOff.list')}</Text>
                    {ranges.map((range) => {
                        const label = formatDayRange(range, now, language);
                        return (
                            <View key={range.start} style={styles.listRow}>
                                <Text style={styles.listText}>{label}</Text>
                                <Text style={styles.listCount}>{tp('daysOff.count', range.days)}</Text>
                                <Pressable
                                    onPress={() => save(removeDaysOff(daysOff, range))}
                                    hitSlop={12}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('daysOff.remove', { range: label })}
                                    testID={`days-off-remove-${range.start}`}
                                >
                                    <Ionicons name="trash-outline" size={20} color={colors.textSecondary} />
                                </Pressable>
                            </View>
                        );
                    })}
                </Card>
            )}
        </AppScreen>
    );
}

const DAY_SIZE = 38;

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    intro: { ...typography.body, fontSize: 14, marginBottom: spacing.m },
    modes: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.m },
    mode: {
        flex: 1,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    modeSelected: { borderColor: colors.primary, backgroundColor: colors.primaryBg },
    modeText: { ...typography.bodyBold, fontSize: 14, color: colors.textSecondary },
    modeTextSelected: { color: colors.primary },
    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    month: { ...typography.bodyBold, fontSize: 18 },
    hint: { ...typography.caption, fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.m },
    hintActive: { color: colors.primary, fontWeight: '600' },
    week: { flexDirection: 'row' },
    weekday: { ...typography.caption, flex: 1, textAlign: 'center', marginBottom: spacing.xs },
    cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
    day: {
        width: DAY_SIZE,
        height: DAY_SIZE,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    dayToday: { borderColor: colors.textSecondary },
    dayOff: { backgroundColor: colors.secondary, borderColor: colors.secondary },
    dayStart: { borderColor: colors.primary, borderWidth: 2 },
    dayPast: { opacity: 0.35 },
    dayText: { ...typography.body, color: colors.text },
    dayTextOff: { color: colors.background, fontWeight: '700', textDecorationLine: 'line-through' },
    dot: { width: 5, height: 5, borderRadius: borderRadius.round, backgroundColor: colors.primary },
    dayDot: { position: 'absolute', bottom: 3 },
    legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, marginTop: spacing.m },
    legendOff: { width: 12, height: 12, borderRadius: borderRadius.round, backgroundColor: colors.secondary, marginLeft: spacing.m },
    legendText: { ...typography.caption, color: colors.textSecondary },
    listTitle: { ...typography.bodyBold, marginBottom: spacing.s },
    listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, minHeight: 44 },
    listText: { ...typography.body, color: colors.text, flex: 1 },
    listCount: { ...typography.caption, color: colors.textSecondary },
});
