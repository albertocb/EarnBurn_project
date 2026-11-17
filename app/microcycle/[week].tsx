import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ImageSourcePropType, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { ExerciseIllustration } from '../../src/components/ExerciseIllustration';
import { exercises as allExercises } from '../../src/data/exercises';
import { programRepository, WeekPlanExercise, WeekPlanSession } from '../../src/repositories/programRepository';
import { workoutDayStatusRepository, WorkoutDayStatusData } from '../../src/repositories/workoutDayStatusRepository';
import { PlanningService } from '../../src/services/planningService';
import { useTimerStore } from '../../src/store/timerStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

interface Exercise {
    id: string;
    name: string;
    description: string;
    image?: ImageSourcePropType;
    group?: string;
    pattern?: string;
}

interface ExerciseSlot {
    id: string;
    plannedExerciseId: string;
    originalExerciseId: string;
    currentExerciseId: string;
    primary: Exercise;
    alternatives: Exercise[];
    prescription: string;
    numSets: number;
    targetReps: string;
}

interface WorkoutDay {
    id: string;
    plannedSessionId: string;
    name: string;
    focus: string;
    exercises: ExerciseSlot[];
}

function catalogExercise(id: string): Exercise | undefined {
    const found = allExercises.find((exercise) => exercise.id === id);
    if (!found) return undefined;
    return {
        id: found.id,
        name: found.name,
        description: found.description,
        image: found.image,
        group: found.group,
        pattern: found.pattern,
    };
}

function toWorkoutDay(session: WeekPlanSession): WorkoutDay {
    return {
        id: session.dayId,
        plannedSessionId: session.id,
        name: session.name,
        focus: session.focus,
        exercises: session.exercises.map((exercise) => toSlot(exercise)),
    };
}

function toSlot(exercise: WeekPlanExercise): ExerciseSlot {
    const current = catalogExercise(exercise.exerciseId);
    const original = catalogExercise(exercise.originalExerciseId) ?? current;
    const primary: Exercise = current ?? {
        id: exercise.exerciseId,
        name: exercise.name,
        description: '',
    };
    const originalRef = original ?? primary;
    const alternatives = PlanningService.findAlternatives(allExercises, {
        id: originalRef.id,
        name: originalRef.name,
        description: originalRef.description,
        group: originalRef.group || 'Upper',
        pattern: originalRef.pattern || 'Isolation',
    }).map((alt) => catalogExercise(alt.id)).filter((item): item is Exercise => Boolean(item));

    return {
        id: exercise.plannedExerciseId,
        plannedExerciseId: exercise.plannedExerciseId,
        originalExerciseId: exercise.originalExerciseId,
        currentExerciseId: exercise.exerciseId,
        primary: originalRef,
        alternatives,
        prescription: exercise.prescription,
        numSets: exercise.numSets,
        targetReps: exercise.targetReps,
    };
}

export default function MicrocycleScreen() {
    const { week, title, mesocycleId, type } = useLocalSearchParams();
    const router = useRouter();
    const { setDraft } = useWorkoutDraftStore();

    const [plan, setPlan] = useState<WorkoutDay[]>([]);
    const [isDeload, setIsDeload] = useState(type === 'deload');
    const [loading, setLoading] = useState(true);
    const [dayStatuses, setDayStatuses] = useState<Record<string, WorkoutDayStatusData>>({});
    const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
    const [swapModalVisible, setSwapModalVisible] = useState(false);
    const [activeSwapSlot, setActiveSwapSlot] = useState<ExerciseSlot | null>(null);

    useEffect(() => {
        const fetchStatuses = async () => {
            if (typeof week === 'string') {
                try {
                    const statuses = await workoutDayStatusRepository.getStatusesForWeek(week);
                    setDayStatuses(statuses);
                } catch (e) {
                    console.error('Failed to load day statuses', e);
                    setDayStatuses({});
                }
            }
        };
        fetchStatuses();
    }, [week]);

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
    }, [mesocycleId, week, type]);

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

    const confirmSwap = async (exercise: Exercise) => {
        if (!activeSwapSlot) return;
        try {
            await programRepository.swapPlannedExercise(activeSwapSlot.plannedExerciseId, {
                exerciseId: exercise.id,
                name: exercise.name,
            });
            setPlan((prev) => prev.map((day) => ({
                ...day,
                exercises: day.exercises.map((slot) =>
                    slot.plannedExerciseId === activeSwapSlot.plannedExerciseId
                        ? { ...slot, currentExerciseId: exercise.id }
                        : slot
                ),
            })));
        } catch (e) {
            console.error('Failed to persist swap', e);
        }
        setSwapModalVisible(false);
        setActiveSwapSlot(null);
    };

    const undoSwap = async (slot: ExerciseSlot) => {
        const original = catalogExercise(slot.originalExerciseId) ?? slot.primary;
        try {
            await programRepository.swapPlannedExercise(slot.plannedExerciseId, {
                exerciseId: original.id,
                name: original.name,
            });
            setPlan((prev) => prev.map((day) => ({
                ...day,
                exercises: day.exercises.map((item) =>
                    item.plannedExerciseId === slot.plannedExerciseId
                        ? { ...item, currentExerciseId: original.id }
                        : item
                ),
            })));
        } catch (e) {
            console.error('Failed to undo swap', e);
        }
    };

    const getActiveExercise = (slot: ExerciseSlot): Exercise => {
        if (slot.currentExerciseId === slot.originalExerciseId) {
            return catalogExercise(slot.currentExerciseId) ?? slot.primary;
        }
        return slot.alternatives.find((alt) => alt.id === slot.currentExerciseId)
            ?? catalogExercise(slot.currentExerciseId)
            ?? slot.primary;
    };

    const startWorkoutFlow = (day: WorkoutDay) => {
        const draftExercises = day.exercises.map((slot) => {
            const activeEx = getActiveExercise(slot);
            return {
                id: activeEx.id,
                name: activeEx.name,
                description: activeEx.description,
                prescription: slot.prescription,
                numSets: slot.numSets,
                targetReps: slot.targetReps,
                plannedExerciseId: slot.plannedExerciseId,
            };
        });

        setDraft({
            title: day.focus,
            week: typeof week === 'string' ? week : '1',
            dayId: day.id,
            dayName: day.name,
            isDeload: isDeload,
            plannedSessionId: day.plannedSessionId,
            exercises: draftExercises,
        });

        // Start Timer
        const { reset, start } = useTimerStore.getState();
        reset();
        start();

        router.push('/workout/warmup');
    };

    const handleStartPress = (day: WorkoutDay, status: WorkoutDayStatusData | undefined) => {
        if (status) {
            // Already completed or partial
            setPendingOverrideDay(day);
            setOverrideAlertVisible(true);
        } else {
            startWorkoutFlow(day);
        }
    };

    const displayTitle = typeof title === 'string' ? title : `Week ${week} Microcycle`;
    const subtitle = "Open the planned workout. If equipment is taken, swap to an alternative.";

    return (
        <AppScreen contentContainerStyle={styles.content}>
            <Stack.Screen
                options={{
                    title: '',
                    headerBackTitle: 'Plan',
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
                    This week has no planned sessions. Reset the local database from Profile and create a new mesocycle.
                </Text>
            )}

            {plan.map((day, dayIndex) => {
                const isExpanded = !!expandedDays[day.id];
                const statusData = dayStatuses[day.id];
                const isCompleted = statusData?.status === 'completed';
                const isPartial = statusData?.status === 'partial';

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
                                        <Ionicons name="lock-closed" size={16} color={colors.textDim} />
                                    </View>
                                )}
                                <View>
                                    <Text style={[styles.dayTitle, isCompleted && { color: colors.textSecondary }, isLocked && { color: colors.textDim }]}>{day.name}</Text>
                                    <Text style={[styles.dayFocus, isLocked && { color: colors.textDim }]}>{day.focus}</Text>
                                </View>
                                {isCompleted && (
                                    <View style={styles.statusBadgeCompleted}>
                                        <Ionicons name="checkmark-circle" size={14} color={colors.textSecondary} />
                                        <Text style={styles.statusTextCompleted}>Done</Text>
                                    </View>
                                )}
                                {isPartial && (
                                    <View style={styles.statusBadgePartial}>
                                        <Ionicons name="alert-circle" size={14} color={colors.warning} />
                                        <Text style={styles.statusTextPartial}>Partial</Text>
                                    </View>
                                )}
                            </View>
                            <Ionicons
                                name={isLocked ? "lock-closed" : isExpanded ? "chevron-up" : "chevron-down"}
                                size={isLocked ? 16 : 20}
                                color={isLocked ? colors.textDim : colors.textSecondary}
                            />
                        </Pressable>

                        {isExpanded && (
                            <View style={[styles.exercisesList, (isCompleted || isPartial) && { opacity: 0.8 }, isLocked && { opacity: 0.45 }]}>
                                {day.exercises.map((slot) => {
                                    const activeEx = getActiveExercise(slot);
                                    const isSwapped = slot.currentExerciseId !== slot.originalExerciseId;

                                    return (
                                        <Card key={slot.id} style={styles.exerciseCard}>
                                            <View style={styles.exerciseRow}>
                                                <ExerciseIllustration
                                                    image={activeEx.image}
                                                    group={activeEx.group || 'Upper'}
                                                    pattern={activeEx.pattern}
                                                    size={60}
                                                />
                                                <View style={styles.exerciseInfo}>
                                                    <Text style={styles.exerciseName}>{activeEx.name}</Text>
                                                    <Text style={styles.exerciseDesc}>{activeEx.description}</Text>
                                                    <View style={styles.prescriptionContainer}>
                                                        <Ionicons name="fitness-outline" size={14} color={colors.primary} />
                                                        <Text style={styles.prescriptionText}>{slot.prescription}</Text>
                                                    </View>
                                                    {isSwapped && (
                                                        <View style={styles.badge}>
                                                            <Text style={styles.badgeText}>Substituted</Text>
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
                                                            <Ionicons name="refresh" size={18} color={(isCompleted || isLocked) ? colors.textDim : colors.accent} />
                                                            <Text style={[styles.undoText, (isCompleted || isLocked) && { color: colors.textDim }]}>Undo</Text>
                                                        </Pressable>
                                                    ) : (
                                                        <Pressable
                                                            onPress={() => handleSwapPress(slot)}
                                                            style={styles.swapButton}
                                                            disabled={isCompleted || isPartial || isLocked}
                                                        >
                                                            <Ionicons name="swap-horizontal" size={20} color={(isCompleted || isLocked) ? colors.textDim : colors.secondary} />
                                                        </Pressable>
                                                    )}
                                                </View>
                                            </View>
                                        </Card>
                                    );
                                })}

                                {isLocked ? (
                                    <Button
                                        title={`🔒  Complete Day ${dayIndex} First`}
                                        onPress={() => { }}
                                        style={{ marginTop: spacing.m, opacity: 0.4 }}
                                        variant="secondary"
                                        disabled={true}
                                    />
                                ) : (
                                    <>
                                        <Button
                                            title={statusData ? (isCompleted ? "Completed" : "Incomplete") : "Start This Workout"}
                                            onPress={() => handleStartPress(day, statusData)}
                                            style={{ marginTop: spacing.m, opacity: statusData ? 0.6 : 1 }}
                                            variant={statusData ? 'secondary' : 'primary'}
                                            disabled={false}
                                        />
                                        {statusData && (
                                            <Text style={{ textAlign: 'center', marginTop: 8, ...typography.caption, color: colors.textDim }}>
                                                Tap to re-log (Duplicate)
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
                            <Text style={styles.modalTitle}>Swap Exercise</Text>
                            <Pressable onPress={() => setSwapModalVisible(false)}>
                                <Ionicons name="close" size={24} color={colors.textSecondary} />
                            </Pressable>
                        </View>
                        <Text style={styles.modalSubtitle}>
                            Alternatives for <Text style={{ fontWeight: '700' }}>{activeSwapSlot?.primary.name}</Text>
                        </Text>

                        {activeSwapSlot?.alternatives.map((alt) => (
                            <Pressable
                                key={alt.id}
                                style={styles.altOption}
                                onPress={() => confirmSwap(alt)}
                            >
                                <Text style={styles.altName}>{alt.name}</Text>
                                <Text style={styles.altDesc}>{alt.description}</Text>
                            </Pressable>
                        ))}
                        {activeSwapSlot?.alternatives.length === 0 && (
                            <Text style={{ color: colors.textDim, fontStyle: 'italic', marginTop: spacing.m }}>
                                No alternatives available.
                            </Text>
                        )}

                        <View style={{ marginTop: spacing.l }}>
                            <Button
                                title="Cancel"
                                variant="secondary"
                                onPress={() => setSwapModalVisible(false)}
                            />
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Override Alert Modal (Simulated Alert) */}
            <Modal
                visible={overrideAlertVisible}
                animationType="fade"
                transparent={true}
                onRequestClose={() => setOverrideAlertVisible(false)}
            >
                <View style={[styles.modalOverlay, { justifyContent: 'center', padding: spacing.xl }]}>
                    <View style={[styles.modalContent, { minHeight: undefined, borderRadius: borderRadius.l }]}>
                        <Text style={styles.modalTitle}>Re-log Workout?</Text>
                        <Text style={{ ...typography.body, color: colors.textSecondary, marginVertical: spacing.m }}>
                            This workout is already marked as {dayStatuses[pendingOverrideDay?.id || '']?.status}.
                            Starting it again will create a NEW session log.
                        </Text>
                        <View style={{ gap: spacing.m }}>
                            <Button
                                title="Yes, Start New Session"
                                onPress={() => {
                                    setOverrideAlertVisible(false);
                                    if (pendingOverrideDay) startWorkoutFlow(pendingOverrideDay);
                                }}
                            />
                            <Button
                                title="Cancel"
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
    container: { flex: 1, backgroundColor: colors.background },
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
    badgeText: { ...typography.caption, color: colors.accent, fontSize: 10, fontWeight: '700' },

    actions: { justifyContent: 'center', alignItems: 'center' },
    swapButton: {
        padding: spacing.s,
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.round,
    },
    undoButton: {
        alignItems: 'center',
    },
    undoText: { ...typography.caption, color: colors.accent, fontSize: 10, marginTop: 2 },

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
        padding: spacing.m,
        backgroundColor: colors.background,
        borderRadius: borderRadius.m,
        marginBottom: spacing.s,
        borderWidth: 1,
        borderColor: colors.border,
    },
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
