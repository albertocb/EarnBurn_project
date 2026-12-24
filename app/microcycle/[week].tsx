import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { ExerciseIllustration } from '../../src/components/ExerciseIllustration';
import { RepRangeScope, RepRangeSheet } from '../../src/components/RepRangeSheet';
import { Exercise, exercises as allExercises } from '../../src/data/exercises';
import { programRepository, WeekPlanExercise, WeekPlanSession } from '../../src/repositories/programRepository';
import { workoutDayStatusRepository, WorkoutDayStatusData } from '../../src/repositories/workoutDayStatusRepository';
import { PlanningService } from '../../src/services/planningService';
import { showDialog } from '../../src/store/dialogStore';
import { useProgramStore } from '../../src/store/programStore';
import { useTimerStore } from '../../src/store/timerStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { localizeDayName, localizeDescription, localizeExerciseName, localizePrescription, localizeTerm } from '../../src/i18n/content';
import { useT } from '../../src/i18n/useT';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { describeHoldPrescription, holdSets } from '../../src/training/holds';
import { getRepRangeOptions, rirForRange } from '../../src/training/repRanges';
import { getRestSeconds } from '../../src/training/rest';

interface ExerciseSlot {
    plannedExerciseId: string;
    /** Position in the day; the same slot in other weeks has the same one. */
    order: number;
    originalExerciseId: string;
    currentExerciseId: string;
    /** Name saved with the plan; shown if the catalog no longer lists the exercise. */
    plannedName: string;
    alternatives: Exercise[];
    prescription: string;
    numSets: number;
    targetReps: string;
    /** Planned effort; null on plans stored without it. */
    targetRpe: number | null;
}

interface WorkoutDay {
    id: string;
    plannedSessionId: string;
    dayOfWeek: number;
    name: string;
    focus: string;
    exercises: ExerciseSlot[];
}

const catalog = new Map(allExercises.map((exercise) => [exercise.id, exercise]));

function toWorkoutDay(session: WeekPlanSession): WorkoutDay {
    return {
        id: session.dayId,
        plannedSessionId: session.id,
        dayOfWeek: session.dayOfWeek,
        name: session.name,
        focus: session.focus,
        exercises: session.exercises.map(toSlot),
    };
}

function toSlot(exercise: WeekPlanExercise): ExerciseSlot {
    // Alternatives are always for the exercise the plan asked for, so a
    // swapped slot can still be swapped to something else or back.
    const original = catalog.get(exercise.originalExerciseId);

    return {
        plannedExerciseId: exercise.plannedExerciseId,
        order: exercise.order,
        originalExerciseId: exercise.originalExerciseId,
        currentExerciseId: exercise.exerciseId,
        plannedName: exercise.name,
        alternatives: original ? PlanningService.findAlternatives(allExercises, original) : [],
        prescription: exercise.prescription,
        numSets: exercise.numSets,
        targetReps: exercise.targetReps,
        targetRpe: exercise.targetRpe,
    };
}

/** What the slot shows right now: the swapped-in exercise, or the planned one. */
function activeExercise(slot: ExerciseSlot) {
    const found = catalog.get(slot.currentExerciseId);
    return {
        id: slot.currentExerciseId,
        name: found?.name ?? slot.plannedName,
        description: found?.description ?? '',
        group: found?.group,
        pattern: found?.pattern,
        hold: found?.hold,
    };
}

export default function MicrocycleScreen() {
    const { week, mesocycleId, type } = useLocalSearchParams();
    const router = useRouter();
    const { t, tp, language } = useT();
    const setDraft = useWorkoutDraftStore((state) => state.setDraft);
    const activeDraft = useWorkoutDraftStore((state) => state.draft);
    const mesocycle = useProgramStore((state) =>
        state.macrocycles.flatMap((macro) => macro.mesocycles).find((meso) => meso.id === mesocycleId)
    );

    const [plan, setPlan] = useState<WorkoutDay[]>([]);
    const [isDeload, setIsDeload] = useState(type === 'deload');
    const [loading, setLoading] = useState(true);
    const [dayStatuses, setDayStatuses] = useState<Record<string, WorkoutDayStatusData>>({});
    const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
    const [swapModalVisible, setSwapModalVisible] = useState(false);
    const [activeSwapSlot, setActiveSwapSlot] = useState<ExerciseSlot | null>(null);
    const [rangeTarget, setRangeTarget] = useState<{ day: WorkoutDay; slot: ExerciseSlot } | null>(null);
    const [savingRange, setSavingRange] = useState(false);
    /** Bumped to load the week again after the plan changed underneath it. */
    const [planVersion, setPlanVersion] = useState(0);

    // Reloaded on every visit: a workout finished elsewhere changes what is unlocked.
    useFocusEffect(
        useCallback(() => {
            if (typeof mesocycleId !== 'string' || typeof week !== 'string') return;

            let cancelled = false;
            workoutDayStatusRepository.getStatusesForWeek(mesocycleId, week)
                .then((statuses) => {
                    if (!cancelled) setDayStatuses(statuses);
                })
                .catch((e) => {
                    console.error('Failed to load day statuses', e);
                    if (!cancelled) setDayStatuses({});
                });

            return () => {
                cancelled = true;
            };
        }, [mesocycleId, week])
    );

    useEffect(() => {
        let cancelled = false;

        const loadPlan = async () => {
            if (typeof mesocycleId !== 'string' || typeof week !== 'string') {
                setPlan([]);
                setLoading(false);
                return;
            }

            setLoading(true);
            try {
                const weekOrder = Number(week) - 1;
                const result = await programRepository.getMicrocyclePlan(mesocycleId, weekOrder);
                if (cancelled) return;
                if (!result) {
                    setPlan([]);
                    setIsDeload(type === 'deload');
                    return;
                }
                const days = result.sessions.map(toWorkoutDay);
                setPlan(days);
                setIsDeload(result.isDeload);
                setExpandedDays((prev) => {
                    if (Object.keys(prev).length > 0) return prev;
                    const firstId = days[0]?.id;
                    return firstId ? { [firstId]: true } : {};
                });
            } catch (e) {
                console.error('Failed to load microcycle plan', e);
                if (!cancelled) setPlan([]);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        loadPlan();
        return () => {
            cancelled = true;
        };
    }, [mesocycleId, week, type, planVersion]);

    // Override Confirm
    const [overrideAlertVisible, setOverrideAlertVisible] = useState(false);
    const [pendingOverrideDay, setPendingOverrideDay] = useState<WorkoutDay | null>(null);

    const toggleDay = (dayId: string) => {
        setExpandedDays((prev) => ({ ...prev, [dayId]: !prev[dayId] }));
    };

    const handleSwapPress = (slot: ExerciseSlot) => {
        setActiveSwapSlot(slot);
        setSwapModalVisible(true);
    };

    /** Points a planned slot at another exercise, in SQLite first and then on screen. */
    const changeSlotExercise = async (slot: ExerciseSlot, next: { id: string; name: string }) => {
        try {
            await programRepository.swapPlannedExercise(slot.plannedExerciseId, {
                exerciseId: next.id,
                name: next.name,
            });
            setPlan((prev) => prev.map((day) => ({
                ...day,
                exercises: day.exercises.map((item) =>
                    item.plannedExerciseId === slot.plannedExerciseId
                        ? { ...item, currentExerciseId: next.id }
                        : item
                ),
            })));
        } catch (e) {
            console.error('Failed to save exercise swap', e);
            showDialog(t('week.swap.failedTitle'), t('week.swap.failed'), undefined, { tone: 'warning' });
        }
    };

    const confirmSwap = async (exercise: Exercise) => {
        if (!activeSwapSlot) return;
        await changeSlotExercise(activeSwapSlot, exercise);
        setSwapModalVisible(false);
        setActiveSwapSlot(null);
    };

    /** Saves a new rep range for the slot, this week or from this week to the end of the block. */
    const applyRepRange = async (targetReps: string, scope: RepRangeScope) => {
        if (!rangeTarget || !mesocycle || typeof week !== 'string') return;
        const weekOrder = Number(week) - 1;

        setSavingRange(true);
        try {
            await programRepository.setRepRange({
                mesocycleId: mesocycle.id,
                dayOfWeek: rangeTarget.day.dayOfWeek,
                order: rangeTarget.slot.order,
                fromWeek: scope === 'next' ? weekOrder + 1 : weekOrder,
                toWeek: scope === 'week' ? weekOrder : undefined,
                targetReps,
                rirForWeek: (weekIndex, deload) =>
                    rirForRange(PlanningService.getWeekScheme(mesocycle, weekIndex).rir, deload, targetReps),
            });
            setRangeTarget(null);
            setPlanVersion((version) => version + 1);
        } catch (e) {
            console.error('Failed to save rep range', e);
            showDialog(t('reps.saveFailedTitle'), t('reps.saveFailed'), undefined, { tone: 'warning' });
        } finally {
            setSavingRange(false);
        }
    };

    const undoSwap = (slot: ExerciseSlot) => {
        const original = catalog.get(slot.originalExerciseId);
        if (!original) return;
        return changeSlotExercise(slot, original);
    };

    const startWorkoutFlow = (day: WorkoutDay) => {
        setDraft({
            title: day.focus,
            week: typeof week === 'string' ? week : '1',
            dayId: day.id,
            dayName: day.name,
            isDeload: isDeload,
            mesocycleId: typeof mesocycleId === 'string' ? mesocycleId : undefined,
            plannedSessionId: day.plannedSessionId,
            progressionModel: mesocycle?.progressionModel,
            exercises: day.exercises.map((slot) => {
                const exercise = activeExercise(slot);
                return {
                    key: slot.plannedExerciseId,
                    id: exercise.id,
                    name: exercise.name,
                    description: exercise.description,
                    prescription: slot.prescription,
                    // A hold brings its own sets and rest; the slot's reps do not apply to it.
                    numSets: exercise.hold ? holdSets(exercise.hold, isDeload) : slot.numSets,
                    targetReps: slot.targetReps,
                    restSeconds: exercise.hold ? exercise.hold.restSeconds : getRestSeconds(exercise.pattern, slot.targetReps),
                    plannedExerciseId: slot.plannedExerciseId,
                    hold: exercise.hold,
                    targetRir: slot.targetRpe === null ? undefined : 10 - slot.targetRpe,
                };
            }),
        });

        // The session clock starts with the warm-up.
        const timer = useTimerStore.getState();
        timer.stop();
        timer.start();

        router.push('/workout/warmup');
    };

    /** Starts the day, asking first when it was already logged. */
    const startOrConfirmRelog = (day: WorkoutDay, status: WorkoutDayStatusData | undefined) => {
        if (status) {
            setPendingOverrideDay(day);
            setOverrideAlertVisible(true);
        } else {
            startWorkoutFlow(day);
        }
    };

    const handleStartPress = (day: WorkoutDay, status: WorkoutDayStatusData | undefined) => {
        if (!activeDraft) {
            startOrConfirmRelog(day, status);
            return;
        }

        if (activeDraft.plannedSessionId === day.plannedSessionId) {
            router.dismissTo('/(tabs)/workout');
            return;
        }

        showDialog(
            t('plan.resume.title'),
            t('week.conflict.message', { day: localizeDayName(activeDraft.dayName, language) }),
            [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('week.conflict.confirm'), style: 'destructive', onPress: () => startOrConfirmRelog(day, status) },
            ]
        );
    };

    const displayTitle = t(isDeload ? 'week.title.deload' : 'week.title.standard', { n: typeof week === 'string' ? week : '' });
    const subtitle = t('week.subtitle');

    return (
        <AppScreen contentContainerStyle={styles.content}>
            <Stack.Screen
                options={{
                    title: '',
                    headerBackTitle: t('tabs.plan'),
                    headerStyle: { backgroundColor: colors.background },
                    headerTintColor: colors.text,
                }}
            />

            <View style={styles.headerContainer}>
                <Text style={styles.title}>{displayTitle}</Text>
                <Text style={styles.subtitle}>{subtitle}</Text>
            </View>

            {loading && (
                <View style={{ paddingVertical: spacing.xl, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            )}

            {!loading && plan.length === 0 && (
                <Text style={styles.subtitle}>
                    {t('week.empty')}
                </Text>
            )}

            {plan.map((day, dayIndex) => {
                const isExpanded = !!expandedDays[day.id];
                const statusData = dayStatuses[day.id];
                const isCompleted = statusData?.status === 'completed';
                const isPartial = statusData?.status === 'partial';
                const isInProgress = activeDraft?.plannedSessionId === day.plannedSessionId;

                // Sequential unlock: Day 1 always unlocked, Day N needs Day N-1 completed
                const isLocked = dayIndex > 0
                    && dayStatuses[plan[dayIndex - 1].id]?.status !== 'completed';

                // Dynamic Styles based on status
                const headerStyle = [
                    styles.dayHeader,
                    isExpanded && styles.dayHeaderActive,
                    isCompleted && styles.dayHeaderCompleted,
                    isPartial && styles.dayHeaderPartial,
                    isLocked && styles.dayHeaderLocked,
                ];

                return (
                    <View key={day.id} style={styles.dayContainer}>
                        <Pressable
                            onPress={() => toggleDay(day.id)}
                            style={headerStyle}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                {isLocked && (
                                    <View style={styles.lockIconContainer}>
                                        <Ionicons name="lock-closed" size={16} color={colors.textDisabled} />
                                    </View>
                                )}
                                <View>
                                    <Text style={[styles.dayTitle, isCompleted && { color: colors.textSecondary }, isLocked && { color: colors.textDisabled }]}>{localizeDayName(day.name, language)}</Text>
                                    <Text style={[styles.dayFocus, isLocked && { color: colors.textDisabled }]}>{localizeTerm(day.focus, language)}</Text>
                                </View>
                                {isCompleted && (
                                    <View style={styles.statusBadgeCompleted}>
                                        <Ionicons name="checkmark-circle" size={14} color={colors.textSecondary} />
                                        <Text style={styles.statusTextCompleted}>
                                            {t('week.done')}
                                            {statusData?.skippedExercises ? ` · ${tp('week.skipped', statusData.skippedExercises)}` : ''}
                                        </Text>
                                    </View>
                                )}
                                {isPartial && (
                                    <View style={styles.statusBadgePartial}>
                                        <Ionicons name="alert-circle" size={14} color={colors.warning} />
                                        <Text style={styles.statusTextPartial}>
                                            {t('week.partial')}
                                            {statusData?.skippedExercises ? ` · ${tp('week.skipped', statusData.skippedExercises)}` : ''}
                                        </Text>
                                    </View>
                                )}
                            </View>
                            <Ionicons
                                name={isLocked ? "lock-closed" : isExpanded ? "chevron-up" : "chevron-down"}
                                size={isLocked ? 16 : 20}
                                color={isLocked ? colors.textDisabled : colors.textSecondary}
                            />
                        </Pressable>

                        {isExpanded && (
                            <View style={[styles.exercisesList, (isCompleted || isPartial) && { opacity: 0.8 }, isLocked && { opacity: 0.45 }]}>
                                {day.exercises.map((slot) => {
                                    const activeEx = activeExercise(slot);
                                    const isSwapped = slot.currentExerciseId !== slot.originalExerciseId;
                                    // Planning ahead: any day, locked ones included, since the weeks after
                                    // this one cannot be opened yet. A day already done only changes from next
                                    // week on, so the last week's done days have nothing left to change. Not
                                    // mid-workout, which keeps its own copy.
                                    const hasNextWeeks = mesocycle !== undefined
                                        && Number(week) < PlanningService.getCalendarWeekCount(mesocycle.weeks);
                                    const canChangeRange = !isInProgress
                                        && mesocycle !== undefined && getRepRangeOptions(activeEx.id).length > 0
                                        && (!isCompleted || hasNextWeeks);

                                    return (
                                        <Card key={slot.plannedExerciseId} style={styles.exerciseCard}>
                                            <View style={styles.exerciseRow}>
                                                <ExerciseIllustration
                                                    exerciseId={activeEx.id}
                                                    group={activeEx.group || 'Upper'}
                                                    pattern={activeEx.pattern}
                                                    size={60}
                                                />
                                                <View style={styles.exerciseInfo}>
                                                    <Text style={styles.exerciseName}>{localizeExerciseName(activeEx.name, language)}</Text>
                                                    <Text style={styles.exerciseDesc}>{localizeDescription(activeEx.description, language)}</Text>
                                                    <Pressable
                                                        style={styles.prescriptionContainer}
                                                        onPress={() => setRangeTarget({ day, slot })}
                                                        disabled={!canChangeRange}
                                                        hitSlop={6}
                                                        accessibilityRole={canChangeRange ? 'button' : undefined}
                                                        accessibilityLabel={canChangeRange
                                                            ? t('reps.change.a11y', { exercise: localizeExerciseName(activeEx.name, language) })
                                                            : undefined}
                                                    >
                                                        <Ionicons name="fitness-outline" size={14} color={colors.primary} />
                                                        <Text style={styles.prescriptionText}>
                                                            {activeEx.hold
                                                                ? describeHoldPrescription(activeEx.hold, holdSets(activeEx.hold, isDeload), language)
                                                                : localizePrescription(slot.prescription, language)}
                                                        </Text>
                                                        {canChangeRange && (
                                                            <Ionicons name="create-outline" size={13} color={colors.primary} style={styles.prescriptionEdit} />
                                                        )}
                                                    </Pressable>
                                                    {isSwapped && (
                                                        <View style={styles.badge}>
                                                            <Text style={styles.badgeText}>{t('week.substituted')}</Text>
                                                        </View>
                                                    )}
                                                </View>

                                                <View style={styles.actions}>
                                                    {isSwapped ? (
                                                        <Pressable
                                                            onPress={() => undoSwap(slot)}
                                                            style={styles.undoButton}
                                                            disabled={isCompleted || isPartial || isLocked}
                                                        >
                                                            <Ionicons name="refresh" size={18} color={(isCompleted || isLocked) ? colors.textDisabled : colors.accent} />
                                                            <Text style={[styles.undoText, (isCompleted || isLocked) && { color: colors.textDisabled }]}>{t('common.undo')}</Text>
                                                        </Pressable>
                                                    ) : (
                                                        <Pressable
                                                            onPress={() => handleSwapPress(slot)}
                                                            style={styles.swapButton}
                                                            disabled={isCompleted || isPartial || isLocked}
                                                        >
                                                            <Ionicons name="swap-horizontal" size={20} color={(isCompleted || isLocked) ? colors.textDisabled : colors.secondary} />
                                                        </Pressable>
                                                    )}
                                                </View>
                                            </View>
                                        </Card>
                                    );
                                })}

                                {isLocked ? (
                                    <Button
                                        title={t('week.completeFirst', { day: localizeDayName(plan[dayIndex - 1].name, language) })}
                                        onPress={() => { }}
                                        style={{ marginTop: spacing.m, opacity: 0.4 }}
                                        variant="secondary"
                                        disabled={true}
                                    />
                                ) : (
                                    <>
                                        <Button
                                            title={isInProgress
                                                ? t('week.resumeWorkout')
                                                : statusData ? (isCompleted ? t('week.completed') : t('week.incomplete')) : t('week.start')}
                                            onPress={() => handleStartPress(day, statusData)}
                                            style={{ marginTop: spacing.m, opacity: statusData && !isInProgress ? 0.6 : 1 }}
                                            variant={statusData && !isInProgress ? 'secondary' : 'primary'}
                                        />
                                        {statusData && !isInProgress && (
                                            <Text style={{ textAlign: 'center', marginTop: 8, ...typography.caption, color: colors.textDim }}>
                                                {t('week.relogHint')}
                                            </Text>
                                        )}
                                    </>
                                )}
                            </View>
                        )}
                    </View>
                );
            })}

            {/* Swap Modal */}
            <Modal
                visible={swapModalVisible}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setSwapModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>{t('week.swap.title')}</Text>
                            <Pressable onPress={() => setSwapModalVisible(false)}>
                                <Ionicons name="close" size={24} color={colors.textSecondary} />
                            </Pressable>
                        </View>
                        <Text style={styles.modalSubtitle}>
                            {t('week.swap.alternativesFor')}
                            <Text style={{ fontWeight: '700' }}>
                                {activeSwapSlot
                                    ? localizeExerciseName(catalog.get(activeSwapSlot.originalExerciseId)?.name ?? activeSwapSlot.plannedName, language)
                                    : ''}
                            </Text>
                        </Text>

                        {activeSwapSlot?.alternatives.map((alt) => (
                            <Pressable
                                key={alt.id}
                                style={styles.altOption}
                                onPress={() => confirmSwap(alt)}
                            >
                                <ExerciseIllustration exerciseId={alt.id} group={alt.group} pattern={alt.pattern} size={44} />
                                <View style={styles.altInfo}>
                                    <Text style={styles.altName}>{localizeExerciseName(alt.name, language)}</Text>
                                    <Text style={styles.altDesc}>{localizeDescription(alt.description, language)}</Text>
                                </View>
                            </Pressable>
                        ))}
                        {activeSwapSlot?.alternatives.length === 0 && (
                            <Text style={{ color: colors.textDim, fontStyle: 'italic', marginTop: spacing.m }}>
                                {t('week.swap.none')}
                            </Text>
                        )}

                        <View style={{ marginTop: spacing.l }}>
                            <Button
                                title={t('common.cancel')}
                                variant="secondary"
                                onPress={() => setSwapModalVisible(false)}
                            />
                        </View>
                    </View>
                </View>
            </Modal>

            {rangeTarget && (
                <RepRangeSheet
                    visible
                    exerciseId={activeExercise(rangeTarget.slot).id}
                    exerciseName={localizeExerciseName(activeExercise(rangeTarget.slot).name, language)}
                    currentReps={rangeTarget.slot.targetReps}
                    isDeload={isDeload}
                    saving={savingRange}
                    onApply={applyRepRange}
                    onlyNextWeeks={dayStatuses[rangeTarget.day.id]?.status === 'completed'}
                    onClose={() => setRangeTarget(null)}
                />
            )}

            {/* Override Alert Modal (Simulated Alert) */}
            <Modal
                visible={overrideAlertVisible}
                animationType="fade"
                transparent={true}
                onRequestClose={() => setOverrideAlertVisible(false)}
            >
                <View style={[styles.modalOverlay, { justifyContent: 'center', padding: spacing.xl }]}>
                    <View style={[styles.modalContent, { minHeight: undefined, borderRadius: borderRadius.l }]}>
                        <Text style={styles.modalTitle}>{t('week.relog.title')}</Text>
                        <Text style={{ ...typography.body, color: colors.textSecondary, marginVertical: spacing.m }}>
                            {dayStatuses[pendingOverrideDay?.id || '']?.status === 'partial'
                                ? t('week.relog.partial')
                                : t('week.relog.completed')}
                        </Text>
                        <View style={{ gap: spacing.m }}>
                            <Button
                                title={t('week.relog.confirm')}
                                onPress={() => {
                                    setOverrideAlertVisible(false);
                                    if (pendingOverrideDay) startWorkoutFlow(pendingOverrideDay);
                                }}
                            />
                            <Button
                                title={t('common.cancel')}
                                variant="secondary"
                                onPress={() => setOverrideAlertVisible(false)}
                            />
                        </View>
                    </View>
                </View>
            </Modal>
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    content: { padding: spacing.l },
    headerContainer: { marginBottom: spacing.l },
    title: { ...typography.h2, color: colors.text, marginBottom: spacing.xs },
    subtitle: { ...typography.body, color: colors.textSecondary },

    dayContainer: { marginBottom: spacing.m },
    dayHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: colors.surface,
        padding: spacing.m,
        borderRadius: borderRadius.m,
        marginBottom: 2,
    },
    dayHeaderActive: {
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        backgroundColor: colors.surfaceHighlight,
    },
    dayHeaderLocked: {
        opacity: 0.5,
    },
    lockIconContainer: {
        marginRight: spacing.s,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: colors.surfaceHighlight,
        justifyContent: 'center',
        alignItems: 'center',
    },
    dayTitle: { ...typography.h3, color: colors.text },
    dayFocus: { ...typography.caption, color: colors.secondary },

    exercisesList: {
        backgroundColor: colors.surface,
        borderBottomLeftRadius: borderRadius.m,
        borderBottomRightRadius: borderRadius.m,
        padding: spacing.s,
    },
    exerciseCard: {
        marginBottom: spacing.s,
        backgroundColor: '#252525',
        borderWidth: 0,
    },
    exerciseRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: spacing.m,
    },
    exerciseInfo: { flex: 1 },
    exerciseName: { ...typography.bodyBold, color: colors.text, fontSize: 16 },
    exerciseDesc: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.xs, fontSize: 12 },

    prescriptionContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: spacing.xs,
        backgroundColor: 'rgba(212, 255, 0, 0.1)',
        alignSelf: 'flex-start',
        paddingHorizontal: spacing.s,
        paddingVertical: 2,
        borderRadius: borderRadius.s,
    },
    prescriptionText: { ...typography.caption, color: colors.primary, marginLeft: 4, fontWeight: '600' },
    prescriptionEdit: { marginLeft: 6 },

    badge: {
        marginTop: spacing.s,
        backgroundColor: colors.surfaceHighlight,
        alignSelf: 'flex-start',
        paddingHorizontal: spacing.s,
        paddingVertical: 2,
        borderRadius: borderRadius.s,
        borderWidth: 1,
        borderColor: colors.accent,
    },
    badgeText: { ...typography.caption, color: colors.accent, fontWeight: '700' },

    actions: { justifyContent: 'center', alignItems: 'center' },
    swapButton: {
        padding: spacing.s,
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.round,
    },
    undoButton: {
        alignItems: 'center',
    },
    undoText: { ...typography.caption, color: colors.accent, marginTop: 2 },

    // Modal
    modalOverlay: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: colors.overlay,
    },
    modalContent: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: borderRadius.xl,
        borderTopRightRadius: borderRadius.xl,
        padding: spacing.l,
        minHeight: '40%',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.m,
    },
    modalTitle: { ...typography.h2, color: colors.text },
    modalSubtitle: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.l },
    altOption: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        padding: spacing.m,
        backgroundColor: colors.background,
        borderRadius: borderRadius.m,
        marginBottom: spacing.s,
        borderWidth: 1,
        borderColor: colors.border,
    },
    altInfo: { flex: 1 },
    altName: { ...typography.bodyBold, color: colors.text },
    altDesc: { ...typography.caption, color: colors.textDim },

    // Status Styles
    dayHeaderCompleted: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: 0.8
    },
    dayHeaderPartial: {
        backgroundColor: colors.warningBg,
        borderColor: colors.warning,
        borderWidth: 1,
    },
    statusBadgeCompleted: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surfaceHighlight,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: borderRadius.round,
        marginLeft: spacing.m,
        gap: 4
    },
    statusBadgePartial: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.warningBg,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: borderRadius.round,
        marginLeft: spacing.m,
        gap: 4
    },
    statusTextCompleted: {
        ...typography.caption,
        color: colors.textSecondary,
        fontWeight: 'bold'
    },
    statusTextPartial: {
        ...typography.caption,
        color: colors.warning,
        fontWeight: 'bold'
    }
});
