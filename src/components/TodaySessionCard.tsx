import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { dateLocale } from '../i18n';
import { localizeDayName } from '../i18n/content';
import { useT } from '../i18n/useT';
import { WorkoutDayStatusData, workoutDayStatusRepository } from '../repositories/workoutDayStatusRepository';
import { useGymScheduleStore } from '../store/gymScheduleStore';
import { useProgramStore } from '../store/programStore';
import { colors, spacing, typography } from '../theme/theme';
import { formatClock, hasStartTime, todaySession, trainedOn, upcomingSessions } from '../training/gymReminders';
import { toLocalDayKey } from '../utils/date';
import { Card } from './common/Card';

/** What was logged and the time it was read: again on focus and when the app comes back, as the day may be another. */
function useLogged() {
    const [state, setState] = useState<{ logged: WorkoutDayStatusData[]; now: Date } | null>(null);

    const load = useCallback(async () => {
        try {
            const logged = await workoutDayStatusRepository.getAllStatuses();
            setState({ logged, now: new Date() });
        } catch (e) {
            console.error('Failed to load the session of today', e);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void load();
            const appState = AppState.addEventListener('change', (s) => {
                if (s === 'active') void load();
            });
            return () => appState.remove();
        }, [load])
    );
    return { state, reload: load };
}

/** Calendar days from `now` to a later day; rounded, as a clock change makes one an hour longer or shorter. */
const daysUntil = (now: Date, day: Date) =>
    Math.round((day.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);

/**
 * Today's session on a gym day, and the way to say it will not happen: its
 * reminders stop, the session moves to the next gym day, and Pollo y Arroz
 * sees the day as skipped. See docs/gym-reminders.md.
 */
export const TodaySessionCard = () => {
    const { t, language } = useT();
    const schedule = useGymScheduleStore();
    const macro = useProgramStore((s) => s.macrocycles.find((item) => item.id === s.activeMacrocycleId));
    const { state, reload } = useLogged();

    if (!state || !schedule.enabled) return null;
    const session = todaySession({
        schedule,
        now: state.now,
        upcoming: upcomingSessions(macro, state.logged),
        trainedToday: trainedOn(state.now, state.logged),
    });
    if (!session) return null;

    const { dayName, skipped, nextGymDay } = session;
    const day = dayName ? localizeDayName(dayName, language) : null;
    // Days off can put it weeks away, where the weekday alone would mislead.
    const weekday = nextGymDay.toLocaleDateString(dateLocale(language), {
        weekday: 'long',
        ...(daysUntil(state.now, nextGymDay) > 7 && { day: 'numeric', month: 'long' }),
    });

    const toggle = () => {
        const today = toLocalDayKey(new Date());
        // Left open past midnight, the card still shows yesterday's session.
        if (today !== toLocalDayKey(state.now)) {
            void reload();
            return;
        }
        schedule.update({ skippedDay: skipped ? null : today });
    };

    const title = skipped
        ? t('plan.today.skipped')
        : day ? t('plan.today.title', { day }) : t('plan.today.titleNoPlan');
    const detail = !skipped
        ? hasStartTime(schedule)
            ? t('plan.today.start', { start: formatClock(schedule.sessionStart) })
            : t('plan.today.noStart')
        : day ? t('plan.today.moved', { day, weekday }) : t('plan.today.movedNoPlan', { weekday });

    return (
        <Card style={styles.card}>
            <View style={styles.text}>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.detail}>{detail}</Text>
            </View>
            <Pressable
                onPress={toggle}
                hitSlop={spacing.m}
                accessibilityRole="button"
                testID="today-session-toggle"
                style={({ pressed }) => pressed && styles.pressed}
            >
                <Text style={styles.action}>{skipped ? t('plan.today.undo') : t('plan.today.skip')}</Text>
            </Pressable>
        </Card>
    );
};

const styles = StyleSheet.create({
    card: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
    text: { flex: 1 },
    title: { ...typography.bodyBold, color: colors.text },
    detail: { ...typography.caption, color: colors.textSecondary },
    action: { ...typography.bodyBold, color: colors.primary },
    pressed: { opacity: 0.6 },
});
