import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PRWidget } from '../../src/components/analytics/PRWidget';
import { VolumeWidget } from '../../src/components/analytics/VolumeWidget';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { WorkoutDayStatusData, workoutDayStatusRepository } from '../../src/repositories/workoutDayStatusRepository';
import { workoutRepository } from '../../src/repositories/workoutRepository';
import { AnalyticsService, OneRepMax, VolumeStat } from '../../src/services/analyticsService';
import { PlanningService } from '../../src/services/planningService';
import { useProgramStore } from '../../src/store/programStore';
import { useTimerStore } from '../../src/store/timerStore';
import { Macrocycle, Mesocycle } from '../../src/store/types';
import { useUserStore } from '../../src/store/userStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

function greetingFor(hour: number): string {
    if (hour < 5) return 'Good Night,';
    if (hour < 12) return 'Good Morning,';
    if (hour < 20) return 'Good Afternoon,';
    return 'Good Evening,';
}

/** Days of one week of a mesocycle that are fully done. `weekNumber` is 1-based. */
function countCompletedDays(statuses: WorkoutDayStatusData[], mesocycleId: string, weekNumber: number): number {
    return statuses.filter(
        (s) => s.mesocycleId === mesocycleId && s.week === String(weekNumber) && s.status === 'completed'
    ).length;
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

    const [greeting, setGreeting] = useState(() => greetingFor(new Date().getHours()));
    const [prs, setPrs] = useState<OneRepMax[]>([]);
    const [volumeData, setVolumeData] = useState<VolumeStat[]>([]);
    const [allStatuses, setAllStatuses] = useState<WorkoutDayStatusData[]>([]);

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
                    setPrs(AnalyticsService.getPRs(log).slice(0, 3));
                    setVolumeData(AnalyticsService.getWeeklyVolume(log));
                } catch (e) {
                    console.error('Failed to load plan progress', e);
                }
            };

            load();
            return () => {
                cancelled = true;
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
        Alert.alert(
            `Delete "${macro.name}"?`,
            'Its blocks and their progress are removed. Logged workouts and records are kept.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete Plan',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteMacrocycle(macro.id);
                            discardDraftOf(macro.mesocycles.map((meso) => meso.id));
                        } catch {
                            Alert.alert('Delete Failed', 'The plan could not be deleted. Please try again.');
                        }
                    },
                },
            ]
        );
    };

    const confirmDeleteBlock = (meso: Mesocycle, label: string) => {
        Alert.alert(
            `Delete ${label}?`,
            `${meso.name} and its progress are removed. Logged workouts and records are kept.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete Block',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteMesocycle(meso.id);
                            discardDraftOf([meso.id]);
                        } catch {
                            Alert.alert('Delete Failed', 'The block could not be deleted. Please try again.');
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
                <Text style={styles.greeting}>{greeting}</Text>
                <Text style={styles.username}>{displayName}</Text>
            </View>
            <TouchableOpacity onPress={() => router.navigate('/profile')} accessibilityLabel="Open profile">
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
                    <Text style={styles.resumeTitle}>Workout in progress</Text>
                    <Text style={styles.resumeSubtitle}>{`${draft.dayName} • Week ${draft.week}`}</Text>
                </View>
                <Text style={styles.resumeAction}>Resume</Text>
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
                {resumeBanner}

                {/* Analytics Dashboard (Even without active plan) */}
                <PRWidget prs={prs} units={profile.units} />
                <VolumeWidget data={volumeData} units={profile.units} />

                <View style={styles.emptyState}>
                    <Text style={styles.title}>Your Plan</Text>
                    <Text style={styles.subtitle}>No active training plan.</Text>
                    <Button title="Start New Macrocycle" onPress={() => router.push('/macrocycle/create')} />
                </View>
            </AppScreen>
        );
    }

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            {header}
            {resumeBanner}

            {/* Analytics Dashboard */}
            <PRWidget prs={prs} units={profile.units} />
            <VolumeWidget data={volumeData} units={profile.units} />

            <View style={styles.sectionHeaderContainer}>
                <Text style={styles.sectionHeader}>{activeMacro.name}</Text>
                <TouchableOpacity
                    onPress={() => confirmDeletePlan(activeMacro)}
                    hitSlop={12}
                    accessibilityLabel="Delete plan"
                >
                    <Ionicons name="trash-outline" size={22} color={colors.textSecondary} />
                </TouchableOpacity>
            </View>

            {activeMacro.mesocycles.length === 0 && (
                <Text style={styles.subtitle}>Add a mesocycle to build the first block of this plan.</Text>
            )}

            {activeMacro.mesocycles.map((meso, index) => {
                const sessionsPerWeek = PlanningService.getSplitTemplate(meso).daysPerWeek;
                const blockLabel = `Block ${index + 1}`;

                return (
                    <Card key={meso.id} style={styles.mesoCard}>
                        <View style={styles.mesoHeader}>
                            <Text style={styles.mesoIndex}>{blockLabel}</Text>
                            <View style={styles.mesoHeaderRight}>
                                <Text style={styles.mesoFocus}>{meso.focus}</Text>
                                <TouchableOpacity
                                    onPress={() => confirmDeleteBlock(meso, blockLabel)}
                                    hitSlop={12}
                                    accessibilityLabel={`Delete ${blockLabel}`}
                                >
                                    <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                                </TouchableOpacity>
                            </View>
                        </View>
                        <View style={styles.mesoDetails}>
                            <Text style={styles.mesoDetailText}>
                                {`${meso.splitStrategy} • ${sessionsPerWeek} sessions/week • ${meso.progressionModel}`}
                            </Text>
                        </View>

                        <View style={styles.weeksContainer}>
                            {Array.from({ length: PlanningService.getCalendarWeekCount(meso.weeks) }).map((_, wIndex) => {
                                const weekNumber = wIndex + 1;
                                const scheme = PlanningService.getWeekScheme(meso, wIndex);
                                const isDeload = scheme.isDeload;
                                const doneDays = countCompletedDays(allStatuses, meso.id, weekNumber);
                                const isWeekDone = doneDays >= sessionsPerWeek;

                                // Week 1 is always open. Week N opens once every day of week N-1 is done.
                                const isWeekLocked = wIndex > 0
                                    && countCompletedDays(allStatuses, meso.id, wIndex) < sessionsPerWeek;

                                const handleWeekPress = () => {
                                    if (isWeekLocked) {
                                        Alert.alert(
                                            '🔒 Week Locked',
                                            `Complete all sessions in Week ${wIndex} before starting Week ${weekNumber}.`
                                        );
                                        return;
                                    }
                                    router.push({
                                        pathname: '/microcycle/[week]',
                                        params: {
                                            week: String(weekNumber),
                                            type: isDeload ? 'deload' : 'standard',
                                            title: isDeload ? `W${weekNumber} Deload` : `W${weekNumber} Standard Microcycle`,
                                            mesocycleId: meso.id
                                        }
                                    });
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
                                                    ? <Ionicons name="lock-closed" size={14} color={colors.textDim} />
                                                    : <Text style={styles.weekText}>W{weekNumber}</Text>
                                                }
                                            </View>
                                            <View style={styles.weekContent}>
                                                <Text style={[
                                                    styles.weekLabel,
                                                    isDeload && styles.deloadText,
                                                    isWeekLocked && styles.weekLabelLocked
                                                ]}>
                                                    {isDeload ? 'Deload & Recovery' : 'Standard Microcycle'}
                                                </Text>
                                                <Text style={styles.weekMeta}>
                                                    {`${scheme.rir} RIR • ${Math.min(doneDays, sessionsPerWeek)}/${sessionsPerWeek} sessions`}
                                                </Text>
                                            </View>
                                            {isWeekDone && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
                                            {isDeload && !isWeekLocked && !isWeekDone && (
                                                <Ionicons name="battery-charging" size={16} color={colors.accent} />
                                            )}
                                            <Ionicons
                                                name={isWeekLocked ? "lock-closed" : "chevron-forward"}
                                                size={isWeekLocked ? 16 : 20}
                                                color={isWeekLocked ? colors.textDim : colors.textSecondary}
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
                title="Add Mesocycle"
                variant="secondary"
                onPress={() => router.push('/mesocycle/create')}
                style={styles.addButton}
            />
        </AppScreen>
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
    weekLabelLocked: { color: colors.textDim },
    weekMeta: { ...typography.caption, color: colors.textDim, marginTop: 2 },
    deloadText: { color: colors.accent, fontWeight: '700' },
});
