import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PRWidget } from '../../src/components/analytics/PRWidget';
import { VolumeWidget } from '../../src/components/analytics/VolumeWidget';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { NutritionCard } from '../../src/components/NutritionCard';
import { TodaySessionCard } from '../../src/components/TodaySessionCard';
import { UpdateBanner } from '../../src/components/UpdateNotice';
import { WorkoutDayStatusData, workoutDayStatusRepository } from '../../src/repositories/workoutDayStatusRepository';
import { workoutRepository } from '../../src/repositories/workoutRepository';
import { AnalyticsService, OneRepMax, VolumeStat } from '../../src/services/analyticsService';
import { PlanningService } from '../../src/services/planningService';
import { showDialog } from '../../src/store/dialogStore';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { showNotice } from '../../src/store/noticeStore';
import { useProgramStore } from '../../src/store/programStore';
import { useTimerStore } from '../../src/store/timerStore';
import { Macrocycle, Mesocycle } from '../../src/store/types';
import { useUserStore } from '../../src/store/userStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { localizeDayName, localizeFocus, localizeProgression, localizeSplit } from '../../src/i18n/content';
import { dateLocale, Language, MessageKey } from '../../src/i18n';
import { useT } from '../../src/i18n/useT';
import { estimateEndDates } from '../../src/training/endDates';
import { completedDays, isBlockWaiting, seasonProgress } from '../../src/training/season';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

function greetingFor(hour: number): MessageKey {
    if (hour < 5) return 'plan.greeting.night';
    if (hour < 12) return 'plan.greeting.morning';
    if (hour < 20) return 'plan.greeting.afternoon';
    return 'plan.greeting.evening';
}

/** "vie, 5 feb", with the year when it is not this one. */
function formatEndDate(date: Date, now: Date, language: Language): string {
    return date.toLocaleDateString(dateLocale(language), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
    });
}

export default function PlanScreen() {
    const router = useRouter();
    const isLoaded = useProgramStore((state) => state.isLoaded);
    const macroId = useProgramStore((state) => state.activeMacrocycleId);
    const macrocycles = useProgramStore((state) => state.macrocycles);
    const deleteMacrocycle = useProgramStore((state) => state.deleteMacrocycle);
    const deleteMesocycle = useProgramStore((state) => state.deleteMesocycle);
    const profile = useUserStore((state) => state.profile);
    const draft = useWorkoutDraftStore((state) => state.draft);
    const clearDraft = useWorkoutDraftStore((state) => state.clearDraft);
    const { t, language } = useT();

    const [greeting, setGreeting] = useState(() => greetingFor(new Date().getHours()));
    const [prs, setPrs] = useState<OneRepMax[]>([]);
    const [volumeData, setVolumeData] = useState<VolumeStat[]>([]);
    const [allStatuses, setAllStatuses] = useState<WorkoutDayStatusData[]>([]);
    /** When the statuses were read; the end dates count from it. Null until then. */
    const [loadedAt, setLoadedAt] = useState<Date | null>(null);
    const gymSchedule = useGymScheduleStore();

    // The tab stays mounted, so load on focus: coming back from a finished
    // workout has to show the new records and unlock the next day or week.
    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            setGreeting(greetingFor(new Date().getHours()));

            const load = async () => {
                try {
                    const [statuses, log] = await Promise.all([
                        workoutDayStatusRepository.getAllStatuses(),
                        workoutRepository.getTrainingLog(),
                    ]);
                    if (cancelled) return;
                    setAllStatuses(statuses);
                    setLoadedAt(new Date());
                    setPrs(AnalyticsService.getPRs(log).slice(0, 3));
                    setVolumeData(AnalyticsService.getWeeklyVolume(log));
                } catch (e) {
                    console.error('Failed to load plan progress', e);
                }
            };

            load();
            // Coming back to the app on another day moves the estimated dates.
            const appState = AppState.addEventListener('change', (state) => {
                if (state === 'active') void load();
            });
            return () => {
                cancelled = true;
                appState.remove();
            };
        }, [])
    );

    /** Drops the workout in progress if it belongs to a block that is going away. */
    const discardDraftOf = (mesocycleIds: string[]) => {
        if (draft?.mesocycleId && mesocycleIds.includes(draft.mesocycleId)) {
            useTimerStore.getState().stop();
            clearDraft();
        }
    };

    const confirmDeletePlan = (macro: Macrocycle) => {
        showDialog(
            t('plan.deletePlan.title', { name: macro.name }),
            t('plan.deletePlan.message'),
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('plan.deletePlan.confirm'),
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteMacrocycle(macro.id);
                            discardDraftOf(macro.mesocycles.map((meso) => meso.id));
                        } catch {
                            showDialog(t('common.deleteFailed'), t('plan.deletePlan.failed'), undefined, { tone: 'warning' });
                        }
                    },
                },
            ]
        );
    };

    const confirmDeleteBlock = (meso: Mesocycle, label: string) => {
        showDialog(
            t('plan.deleteBlock.title', { block: label }),
            t('plan.deleteBlock.message', { block: label }),
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('plan.deleteBlock.confirm'),
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteMesocycle(meso.id);
                            discardDraftOf([meso.id]);
                        } catch {
                            showDialog(t('common.deleteFailed'), t('plan.deleteBlock.failed'), undefined, { tone: 'warning' });
                        }
                    },
                },
            ]
        );
    };

    const displayName = profile.name.trim() || 'Campeón';
    const activeMacro = macrocycles.find((m) => m.id === macroId);

    const header = (
        <View style={styles.header}>
            <View>
                <Text style={styles.greeting}>{t(greeting)}</Text>
                <Text style={styles.username}>{displayName}</Text>
            </View>
            <TouchableOpacity onPress={() => router.navigate('/profile')} accessibilityLabel={t('plan.openProfile')}>
                <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{displayName.charAt(0).toUpperCase()}</Text>
                </View>
            </TouchableOpacity>
        </View>
    );

    const resumeBanner = draft && (
        <Pressable onPress={() => router.navigate('/(tabs)/workout')} accessibilityRole="button">
            <Card style={styles.resumeCard}>
                <Ionicons name="barbell" size={20} color={colors.accent} />
                <View style={styles.resumeText}>
                    <Text style={styles.resumeTitle}>{t('plan.resume.title')}</Text>
                    <Text style={styles.resumeSubtitle}>
                        {t('plan.resume.subtitle', { day: localizeDayName(draft.dayName, language), week: draft.week })}
                    </Text>
                </View>
                <Text style={styles.resumeAction}>{t('plan.resume.action')}</Text>
            </Card>
        </Pressable>
    );

    if (!isLoaded) {
        return (
            <AppScreen contentContainerStyle={styles.scroll}>
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: spacing.xxl }} />
            </AppScreen>
        );
    }

    if (!activeMacro) {
        return (
            <AppScreen contentContainerStyle={styles.scroll}>
                {header}
                <UpdateBanner />
                {resumeBanner}
                <TodaySessionCard />
                <NutritionCard />

                {/* Analytics Dashboard (Even without active plan) */}
                <PRWidget prs={prs} units={profile.units} />
                <VolumeWidget data={volumeData} units={profile.units} />

                <View style={styles.emptyState}>
                    <Text style={styles.title}>{t('plan.empty.title')}</Text>
                    <Text style={styles.subtitle}>{t('plan.empty.subtitle')}</Text>
                    <Button title={t('plan.empty.start')} onPress={() => router.push('/macrocycle/create')} />
                </View>
            </AppScreen>
        );
    }

    const estimate = loadedAt && estimateEndDates(activeMacro, allStatuses, gymSchedule, loadedAt);
    const endDateText = (date: Date) => formatEndDate(date, loadedAt ?? date, language);

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            {header}
            <UpdateBanner />
            {resumeBanner}
            <TodaySessionCard />
            <NutritionCard />

            {/* Analytics Dashboard */}
            <PRWidget prs={prs} units={profile.units} />
            <VolumeWidget data={volumeData} units={profile.units} />

            <View style={styles.sectionHeaderContainer}>
                <Text style={styles.sectionHeader}>{activeMacro.name}</Text>
                <TouchableOpacity
                    onPress={() => confirmDeletePlan(activeMacro)}
                    hitSlop={12}
                    accessibilityLabel={t('plan.deletePlan.a11y')}
                >
                    <Ionicons name="trash-outline" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
            </View>

            {activeMacro.mesocycles.length === 0 && (
                <Text style={styles.subtitle}>{t('plan.noBlocks')}</Text>
            )}

            {estimate && estimate.season && !estimate.fromSchedule && (
                <Pressable onPress={() => router.push('/gym-schedule')} accessibilityRole="button">
                    <Text style={styles.endDatesHint}>{t('plan.endDates.noSchedule')}</Text>
                </Pressable>
            )}

            {activeMacro.mesocycles.length > 1 && (
                <SeasonCard
                    macro={activeMacro}
                    statuses={allStatuses}
                    endDate={estimate?.season ? endDateText(estimate.season) : null}
                />
            )}

            {activeMacro.mesocycles.map((meso, index) => {
                const sessionsPerWeek = PlanningService.getSplitTemplate(meso).daysPerWeek;
                const blockLabel = t('plan.block', { n: index + 1 });
                const waiting = isBlockWaiting(activeMacro.mesocycles, index, allStatuses);
                const blockEnd = estimate?.blocks[meso.id];

                return (
                    <Card key={meso.id} style={styles.mesoCard}>
                        <View style={styles.mesoHeader}>
                            <Text style={styles.mesoIndex}>{blockLabel}</Text>
                            <View style={styles.mesoHeaderRight}>
                                <Text style={styles.mesoFocus}>{localizeFocus(meso.focus, language)}</Text>
                                <TouchableOpacity
                                    onPress={() => confirmDeleteBlock(meso, blockLabel)}
                                    hitSlop={12}
                                    accessibilityLabel={t('plan.deleteBlock.a11y', { block: blockLabel })}
                                >
                                    <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                                </TouchableOpacity>
                            </View>
                        </View>
                        {waiting && (
                            <Text style={styles.mesoWaiting}>{t('plan.blockWaiting', { previous: index })}</Text>
                        )}
                        <View style={styles.mesoDetails}>
                            <Text style={styles.mesoDetailText}>
                                {[
                                    localizeSplit(meso.splitStrategy, language),
                                    t('plan.sessionsPerWeek', { n: sessionsPerWeek }),
                                    localizeProgression(meso.progressionModel, language),
                                ].join(' • ')}
                            </Text>
                        </View>

                        {blockEnd && (
                            <Text style={styles.mesoEnd}>{t('plan.blockEnd', { date: endDateText(blockEnd) })}</Text>
                        )}

                        <View style={styles.weeksContainer}>
                            {Array.from({ length: PlanningService.getCalendarWeekCount(meso.weeks) }).map((_, wIndex) => {
                                const weekNumber = wIndex + 1;
                                const scheme = PlanningService.getWeekScheme(meso, wIndex);
                                const isDeload = scheme.isDeload;
                                const doneDays = completedDays(allStatuses, meso.id, weekNumber);
                                const isWeekDone = doneDays >= sessionsPerWeek;

                                // Week 1 opens with the block; it waits while the block before is unfinished.
                                // Week N opens once every day of week N-1 is done.
                                const isWeekLocked = wIndex > 0
                                    ? completedDays(allStatuses, meso.id, wIndex) < sessionsPerWeek
                                    : waiting;

                                const openWeek = () => router.push({
                                    pathname: '/microcycle/[week]',
                                    params: {
                                        week: String(weekNumber),
                                        type: isDeload ? 'deload' : 'standard',
                                        mesocycleId: meso.id
                                    }
                                });

                                const handleWeekPress = () => {
                                    if (wIndex === 0 && waiting) {
                                        showDialog(
                                            t('plan.blockWaiting.title', { n: index + 1 }),
                                            t('plan.blockWaiting.message', { previous: index }),
                                            [
                                                { text: t('common.cancel'), style: 'cancel' },
                                                { text: t('plan.blockWaiting.open'), onPress: openWeek },
                                            ]
                                        );
                                        return;
                                    }
                                    if (isWeekLocked) {
                                        showNotice(
                                            t('plan.weekLocked.title'),
                                            t('plan.weekLocked.message', { previous: wIndex, week: weekNumber }),
                                            'locked'
                                        );
                                        return;
                                    }
                                    openWeek();
                                };

                                return (
                                    <TouchableOpacity
                                        key={wIndex}
                                        onPress={handleWeekPress}
                                        activeOpacity={isWeekLocked ? 1 : 0.7}
                                    >
                                        <View style={[
                                            styles.weekRow,
                                            isDeload && styles.deloadRow,
                                            isWeekLocked && styles.weekRowLocked
                                        ]}>
                                            <View style={[
                                                styles.weekIndicator,
                                                isWeekLocked && styles.weekIndicatorLocked
                                            ]}>
                                                {isWeekLocked
                                                    ? <Ionicons name="lock-closed" size={14} color={colors.textDisabled} />
                                                    : <Text style={styles.weekText}>{t('week.short', { n: weekNumber })}</Text>
                                                }
                                            </View>
                                            <View style={styles.weekContent}>
                                                <Text style={[
                                                    styles.weekLabel,
                                                    isDeload && styles.deloadText,
                                                    isWeekLocked && styles.weekLabelLocked
                                                ]}>
                                                    {isDeload ? t('week.deloadLong') : t('week.standard')}
                                                </Text>
                                                <Text style={styles.weekMeta}>
                                                    {t('week.meta', { rir: scheme.rir, done: Math.min(doneDays, sessionsPerWeek), total: sessionsPerWeek })}
                                                </Text>
                                            </View>
                                            {isWeekDone && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
                                            {isDeload && !isWeekLocked && !isWeekDone && (
                                                <Ionicons name="battery-charging" size={16} color={colors.accent} />
                                            )}
                                            <Ionicons
                                                name={isWeekLocked ? "lock-closed" : "chevron-forward"}
                                                size={isWeekLocked ? 16 : 20}
                                                color={isWeekLocked ? colors.textDisabled : colors.textSecondary}
                                                style={{ marginLeft: spacing.s }}
                                            />
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </Card>
                );
            })}

            <Button
                title={t('plan.addMesocycle')}
                variant="secondary"
                onPress={() => router.push('/mesocycle/create')}
                style={styles.addButton}
            />
        </AppScreen>
    );
}

/** Where the season stands: one segment per block, as long as its weeks. */
function SeasonCard({ macro, statuses, endDate }: {
    macro: Macrocycle;
    statuses: WorkoutDayStatusData[];
    endDate: string | null;
}) {
    const { t, language } = useT();
    const season = seasonProgress(macro, statuses);
    const current = season.phases[season.currentIndex];

    return (
        <Card style={styles.seasonCard}>
            <Text style={styles.seasonTitle}>
                {t('plan.season.title', { week: season.currentWeek, total: season.totalWeeks })}
            </Text>
            <View
                style={styles.seasonBar}
                accessible
                accessibilityLabel={t('plan.season.a11y', { week: season.currentWeek, total: season.totalWeeks })}
            >
                {season.phases.map((phase) => (
                    <View
                        key={phase.mesocycleId}
                        testID={`season-phase-${phase.state}`}
                        style={[styles.seasonSegment, { flex: phase.weeks }]}
                    >
                        <View
                            style={[
                                styles.seasonFill,
                                phase.state === 'upcoming' && styles.seasonFillUpcoming,
                                { width: `${Math.round((phase.doneWeeks / phase.weeks) * 100)}%` },
                            ]}
                        />
                    </View>
                ))}
            </View>
            <Text style={styles.seasonNow}>
                {current
                    ? t('plan.season.now', {
                        block: t('plan.block', { n: season.currentIndex + 1 }),
                        focus: localizeFocus(current.focus, language),
                    })
                    : t('plan.season.done')}
            </Text>
            {endDate && <Text style={styles.seasonNow}>{t('plan.season.end', { date: endDate })}</Text>}
        </Card>
    );
}

const styles = StyleSheet.create({
    emptyState: { alignItems: 'center', padding: spacing.l, marginTop: spacing.xl },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.l,
    },
    greeting: { ...typography.caption, color: colors.textSecondary },
    username: { ...typography.h2, color: colors.text },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: colors.surfaceHighlight,
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarText: { ...typography.h3, color: colors.primary },
    resumeCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        borderColor: colors.accent,
    },
    resumeText: { flex: 1 },
    resumeTitle: { ...typography.bodyBold, color: colors.text },
    resumeSubtitle: { ...typography.caption, color: colors.textSecondary },
    resumeAction: { ...typography.bodyBold, color: colors.accent },
    sectionHeaderContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.m,
        marginTop: spacing.l,
    },
    title: { ...typography.h1, color: colors.primary, marginBottom: spacing.s },
    subtitle: { ...typography.body, marginBottom: spacing.l, color: colors.textSecondary },
    scroll: { padding: spacing.l },
    sectionHeader: { ...typography.h3, color: colors.text, flex: 1 },
    mesoCard: { padding: spacing.l },
    mesoHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s },
    mesoHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
    mesoIndex: { ...typography.h3, color: colors.text },
    mesoFocus: { ...typography.bodyBold, color: colors.secondary },
    mesoDetails: { flexDirection: 'row', gap: spacing.s, marginBottom: spacing.m },
    mesoDetailText: { ...typography.caption, color: colors.textSecondary },
    mesoEnd: { ...typography.caption, color: colors.textSecondary },
    endDatesHint: { ...typography.caption, color: colors.textDim, marginBottom: spacing.m },
    mesoWaiting: { ...typography.caption, color: colors.textDim, marginBottom: spacing.s },
    seasonCard: { padding: spacing.l, gap: spacing.s },
    seasonTitle: { ...typography.bodyBold, color: colors.text },
    seasonBar: { flexDirection: 'row', gap: 4, height: 10 },
    seasonSegment: {
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.s,
        overflow: 'hidden',
    },
    seasonFill: { height: '100%', backgroundColor: colors.primary },
    seasonFillUpcoming: { backgroundColor: colors.textDim },
    seasonNow: { ...typography.caption, color: colors.textSecondary },
    addButton: { marginTop: spacing.m },
    weeksContainer: { marginTop: spacing.m, gap: spacing.s },
    weekRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surfaceHighlight,
        padding: spacing.s,
        borderRadius: borderRadius.l,
        borderWidth: 1,
        borderColor: colors.border,
    },
    weekRowLocked: {
        opacity: 0.45,
    },
    deloadRow: {
        backgroundColor: 'rgba(0, 255, 133, 0.05)',
        borderColor: colors.accent,
        borderWidth: 1,
    },
    weekIndicator: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: colors.surface,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: spacing.m,
        borderWidth: 1,
        borderColor: colors.border,
    },
    weekIndicatorLocked: {
        backgroundColor: colors.surfaceHighlight,
        borderColor: 'transparent',
    },
    weekText: { ...typography.caption, color: colors.text, fontWeight: '700' },
    weekContent: { flex: 1 },
    weekLabel: { ...typography.body, color: colors.textSecondary },
    weekLabelLocked: { color: colors.textDisabled },
    weekMeta: { ...typography.caption, color: colors.textDim, marginTop: 2 },
    deloadText: { color: colors.accent, fontWeight: '700' },
});
