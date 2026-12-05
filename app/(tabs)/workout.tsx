import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { RestTimer } from '../../src/components/RestTimer';
import { workoutRepository } from '../../src/repositories/workoutRepository';
import { useTimerStore } from '../../src/store/timerStore';
import { useUserStore } from '../../src/store/userStore';
import { DraftExercise, SetLog, useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { localizeDayName, localizeExerciseName, localizePrescription, localizeTerm } from '../../src/i18n/content';
import { useT } from '../../src/i18n/useT';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { formatBodyweightLoad, getLoadKind, isBodyweightExercise } from '../../src/training/bodyweight';
import { LastPerformance } from '../../src/training/lastPerformance';
import { getProgressionHint } from '../../src/training/progression';
import { isValidLoggedSet } from '../../src/training/setValidation';
import { createId } from '../../src/utils/id';
import { parseDecimal, parseWholeNumber } from '../../src/utils/number';
import { displayToKg, formatWeight, weightUnit } from '../../src/utils/units';

/** A set as it will be stored: weight in kilograms, whole reps. */
interface ParsedSet {
    weightKg: number;
    reps: number;
}

export default function WorkoutScreen() {
    const router = useRouter();
    const draft = useWorkoutDraftStore((state) => state.draft);
    const sets = useWorkoutDraftStore((state) => state.sets);
    const updateSet = useWorkoutDraftStore((state) => state.updateSet);
    const addSet = useWorkoutDraftStore((state) => state.addSet);
    const removeSet = useWorkoutDraftStore((state) => state.removeSet);
    const startRest = useWorkoutDraftStore((state) => state.startRest);
    const clearDraft = useWorkoutDraftStore((state) => state.clearDraft);
    const warmupEnded = useTimerStore((state) => state.warmupMs !== null);
    const units = useUserStore((state) => state.profile.units);
    const { t, language } = useT();

    const [previous, setPrevious] = useState<Record<string, LastPerformance>>({});
    /** `exerciseKey:index` of the row that was ticked without valid numbers. */
    const [invalidSet, setInvalidSet] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const scrollRef = useRef<ScrollView>(null);

    const unit = weightUnit(units);

    // The tab stays mounted, so a new workout would open where the last one was left.
    useEffect(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
    }, [draft]);

    // What was lifted last time, for the "Previous" column and one-tap repeats.
    useEffect(() => {
        if (!draft) {
            setPrevious({});
            return;
        }

        let cancelled = false;
        workoutRepository.getLastPerformance(draft.exercises.map((exercise) => exercise.name))
            .then((result) => {
                if (!cancelled) setPrevious(result);
            })
            .catch((e) => console.error('Failed to load previous performance', e));

        return () => {
            cancelled = true;
        };
    }, [draft]);

    /**
     * Reads a row, falling back to last session's numbers for anything left blank.
     * A bodyweight row with no extra load stays blank, so it keeps showing "BW".
     */
    const resolveSet = (exercise: DraftExercise, index: number, log: SetLog) => {
        const last = previous[exercise.name]?.sets[index];
        const bodyweight = isBodyweightExercise(exercise.id);
        const lastWeight = last && !(bodyweight && last.weight === 0) ? formatWeight(last.weight, units) : null;
        const weightText = log.weight.trim() !== '' ? log.weight : lastWeight ?? (bodyweight ? '' : '0');
        const repsText = log.reps.trim() !== '' ? log.reps : last ? String(last.reps) : '';
        return { weightText, repsText };
    };

    /** For bodyweight exercises the weight is extra load, and blank means none. */
    const parseSet = (weightText: string, repsText: string, bodyweight = false): ParsedSet | null => {
        const weight = bodyweight && weightText.trim() === '' ? 0 : parseDecimal(weightText);
        const reps = parseWholeNumber(repsText);
        if (weight === null || reps === null) return null;

        const weightKg = displayToKg(weight, units);
        return isValidLoggedSet(weightKg, reps) ? { weightKg, reps } : null;
    };

    const editSet = (exercise: DraftExercise, index: number, patch: Partial<SetLog>) => {
        updateSet(exercise.key, index, patch);
        if (invalidSet === `${exercise.key}:${index}`) setInvalidSet(null);
    };

    const toggleSet = (exercise: DraftExercise, index: number) => {
        const log = sets[exercise.key]?.[index];
        if (!log) return;

        // Ticking a set ends typing: closes the keyboard and drops the cursor from the row.
        Keyboard.dismiss();

        if (log.completed) {
            updateSet(exercise.key, index, { completed: false });
            return;
        }

        const { weightText, repsText } = resolveSet(exercise, index, log);
        if (!parseSet(weightText, repsText, isBodyweightExercise(exercise.id))) {
            setInvalidSet(`${exercise.key}:${index}`);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => { });
            return;
        }

        setInvalidSet(null);
        updateSet(exercise.key, index, { weight: weightText, reps: repsText, completed: true });
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        startRest(exercise.restSeconds);
    };

    /** Ends the session on screen, whether it was saved or thrown away. */
    const closeWorkout = () => {
        useTimerStore.getState().stop();
        clearDraft();
    };

    const confirmDiscard = () => {
        Alert.alert(t('workout.discard.title'), t('workout.discard.message'), [
            { text: t('common.keepGoing'), style: 'cancel' },
            { text: t('workout.discard.confirm'), style: 'destructive', onPress: closeWorkout },
        ]);
    };

    const handleFinishWorkout = async () => {
        if (!draft || saving) return;

        const loggedSets: { exerciseIndex: number; exercise: DraftExercise; setIndex: number; set: ParsedSet }[] = [];
        for (const [exerciseIndex, exercise] of draft.exercises.entries()) {
            for (const [setIndex, log] of (sets[exercise.key] ?? []).entries()) {
                if (!log.completed) continue;

                const parsed = parseSet(log.weight, log.reps, isBodyweightExercise(exercise.id));
                if (!parsed) {
                    setInvalidSet(`${exercise.key}:${setIndex}`);
                    Alert.alert(
                        t('workout.check.title'),
                        t('workout.check.message', { set: setIndex + 1, exercise: localizeExerciseName(exercise.name, language) })
                    );
                    return;
                }
                loggedSets.push({ exerciseIndex, exercise, setIndex, set: parsed });
            }
        }

        if (loggedSets.length === 0) {
            Alert.alert(t('workout.nothing.title'), t('workout.nothing.message'), [
                { text: t('common.keepGoing'), style: 'cancel' },
                { text: t('workout.nothing.discard'), style: 'destructive', onPress: closeWorkout },
            ]);
            return;
        }

        const totalExercises = draft.exercises.length;
        const completedExercises = new Set(loggedSets.map((item) => item.exerciseIndex)).size;
        const isCompleted = completedExercises === totalExercises;
        const now = new Date().toISOString();
        const durationMs = useTimerStore.getState().getWorkoutMs();
        const sessionId = createId('session');

        setSaving(true);
        try {
            await workoutRepository.saveWorkout({
                session: {
                    id: sessionId,
                    date: now,
                    durationMs,
                    durationSeconds: Math.floor(durationMs / 1000),
                    plannedSessionId: draft.plannedSessionId,
                },
                sets: loggedSets.map(({ exerciseIndex, exercise, setIndex, set }) => ({
                    id: `${sessionId}-${exerciseIndex}-${setIndex}`,
                    exerciseName: exercise.name,
                    setOrder: setIndex,
                    weight: set.weightKg,
                    reps: set.reps,
                    isWarmup: false,
                })),
                dayStatus: draft.mesocycleId
                    ? {
                        mesocycleId: draft.mesocycleId,
                        week: draft.week,
                        dayId: draft.dayId,
                        status: isCompleted ? 'completed' : 'partial',
                        totalExercises,
                        completedExercises,
                        completedAt: now,
                    }
                    : undefined,
            });
        } catch (e) {
            console.error('Failed to save workout', e);
            Alert.alert(t('workout.saveFailed.title'), t('workout.saveFailed.message'));
            setSaving(false);
            return;
        }

        closeWorkout();
        setSaving(false);
        router.navigate('/');
        Alert.alert(
            t('workout.saved.title'),
            isCompleted
                ? t('workout.saved.completed')
                : t('workout.saved.partial', { done: completedExercises, total: totalExercises })
        );
    };

    if (!draft) {
        return (
            <AppScreen contentContainerStyle={styles.scroll}>
                <Text style={styles.title}>{t('workout.none.title')}</Text>
                <Text style={styles.subtitle}>{t('workout.none.subtitle')}</Text>
                <Button title={t('workout.none.goToPlan')} onPress={() => router.navigate('/')} style={{ marginTop: spacing.l }} />
            </AppScreen>
        );
    }

    const allSets = draft.exercises.flatMap((exercise) => sets[exercise.key] ?? []);
    const doneCount = allSets.filter((log) => log.completed).length;

    return (
        <AppScreen contentContainerStyle={styles.scroll} footer={<RestTimer />} scrollRef={scrollRef}>
            <View style={styles.header}>
                <View style={styles.headerText}>
                    <Text style={styles.title}>{localizeDayName(draft.dayName, language)}</Text>
                    <Text style={styles.subtitle}>
                        {t('workout.subtitle', { week: draft.week, focus: localizeTerm(draft.title, language) })
                            + (draft.isDeload ? t('workout.deloadTag') : '')}
                    </Text>
                    <Text style={styles.progress}>{t('workout.setsDone', { done: doneCount, total: allSets.length })}</Text>
                </View>
                <Pressable onPress={confirmDiscard} hitSlop={12} accessibilityLabel={t('workout.discard.a11y')}>
                    <Ionicons name="trash-outline" size={22} color={colors.textSecondary} />
                </Pressable>
            </View>

            {!warmupEnded && (
                <Card style={styles.warmupCard}>
                    <Text style={styles.warmupTitle}>{t('workout.warmup.title')}</Text>
                    <Text style={styles.warmupText}>{t('workout.warmup.text')}</Text>
                    <View style={styles.warmupActions}>
                        <Pressable onPress={() => router.push('/workout/warmup')} hitSlop={8}>
                            <Text style={styles.linkText}>{t('workout.warmup.back')}</Text>
                        </Pressable>
                        <Pressable onPress={() => useTimerStore.getState().endWarmup()} hitSlop={8}>
                            <Text style={[styles.linkText, { color: colors.primary }]}>{t('workout.warmup.startNow')}</Text>
                        </Pressable>
                    </View>
                </Card>
            )}

            {draft.exercises.map((exercise) => {
                const exerciseSets = sets[exercise.key] ?? [];
                const last = previous[exercise.name];
                const bodyweight = isBodyweightExercise(exercise.id);
                const hint = getProgressionHint(
                    draft.progressionModel ?? 'Double Progression',
                    exercise.targetReps,
                    last?.sets ?? [],
                    draft.isDeload,
                    getLoadKind(exercise.id),
                    language
                );
                const exerciseName = localizeExerciseName(exercise.name, language);

                return (
                    <View key={exercise.key} style={styles.exerciseContainer}>
                        <View style={styles.exerciseHeader}>
                            <Text style={styles.exerciseName}>{exerciseName}</Text>
                            <Text style={styles.targetText}>
                                {exercise.prescription
                                    ? localizePrescription(exercise.prescription, language)
                                    : t('prescription.reps', { reps: exercise.targetReps })}
                            </Text>
                        </View>
                        {hint && <Text style={styles.hint}>{hint}</Text>}

                        {exerciseSets.map((set, index) => {
                            const lastSet = last?.sets[index];
                            const isInvalid = invalidSet === `${exercise.key}:${index}`;
                            const lastLoad = lastSet
                                ? bodyweight
                                    ? formatBodyweightLoad(lastSet.weight, units, language)
                                    : `${formatWeight(lastSet.weight, units)} ${unit}`
                                : null;
                            // Bodyweight rows take only optional extra load, so "BW" until something is typed.
                            const weightPlaceholder = bodyweight
                                ? lastSet && lastSet.weight > 0 ? `+${formatWeight(lastSet.weight, units)}` : t('load.bodyweight')
                                : lastSet ? formatWeight(lastSet.weight, units) : unit;

                            return (
                                <View
                                    key={index}
                                    style={[
                                        styles.setRow,
                                        set.completed && styles.setRowCompleted,
                                        isInvalid && styles.setRowInvalid,
                                    ]}
                                >
                                    <View style={styles.setIndex}>
                                        <Text style={[styles.setNumber, set.completed && styles.completedText]}>{index + 1}</Text>
                                    </View>

                                    <View style={styles.setData}>
                                        <Text style={styles.label}>{t('workout.previous')}</Text>
                                        <Text style={styles.value} numberOfLines={1}>
                                            {lastSet ? `${lastLoad} × ${lastSet.reps}` : '—'}
                                        </Text>
                                    </View>

                                    {/* No selectTextOnFocus on these inputs: on Android it can select the
                                        first digit again just after it is typed, so 65 is saved as 5. */}
                                    <View style={[styles.inputContainer, set.completed && styles.inputContainerCompleted]}>
                                        <TextInput
                                            style={[styles.inputValue, set.completed && styles.completedText]}
                                            value={set.weight}
                                            onChangeText={(text) => editSet(exercise, index, { weight: text })}
                                            keyboardType="decimal-pad"
                                            placeholder={weightPlaceholder}
                                            placeholderTextColor={colors.textDim}
                                            accessibilityLabel={
                                                t(bodyweight ? 'workout.a11y.extraWeight' : 'workout.a11y.weight', {
                                                    exercise: exerciseName,
                                                    set: index + 1,
                                                    unit,
                                                })
                                            }
                                        />
                                    </View>

                                    <View style={[styles.inputContainer, set.completed && styles.inputContainerCompleted]}>
                                        <TextInput
                                            style={[styles.inputValue, set.completed && styles.completedText]}
                                            value={set.reps}
                                            onChangeText={(text) => editSet(exercise, index, { reps: text })}
                                            keyboardType="number-pad"
                                            placeholder={lastSet ? String(lastSet.reps) : t('workout.repsPlaceholder')}
                                            placeholderTextColor={colors.textDim}
                                            accessibilityLabel={t('workout.a11y.reps', { exercise: exerciseName, set: index + 1 })}
                                        />
                                    </View>

                                    <TouchableOpacity
                                        style={[styles.checkCircle, set.completed && styles.checkCircleCompleted]}
                                        onPress={() => toggleSet(exercise, index)}
                                        hitSlop={8}
                                        accessibilityRole="checkbox"
                                        accessibilityState={{ checked: set.completed }}
                                        accessibilityLabel={t('workout.a11y.done', { exercise: exerciseName, set: index + 1 })}
                                    >
                                        {set.completed && <Ionicons name="checkmark" size={20} color={colors.background} />}
                                    </TouchableOpacity>
                                </View>
                            );
                        })}

                        {invalidSet?.startsWith(`${exercise.key}:`) && (
                            <Text style={styles.invalidText}>{t('workout.invalid')}</Text>
                        )}

                        <View style={styles.setActions}>
                            {exerciseSets.length > 1 && !exerciseSets[exerciseSets.length - 1].completed && (
                                <Pressable onPress={() => removeSet(exercise.key)} hitSlop={8}>
                                    <Text style={styles.linkText}>{t('workout.removeSet')}</Text>
                                </Pressable>
                            )}
                            <Pressable onPress={() => addSet(exercise.key)} hitSlop={8}>
                                <Text style={[styles.linkText, { color: colors.secondary }]}>{t('workout.addSet')}</Text>
                            </Pressable>
                        </View>
                    </View>
                );
            })}

            <Button
                title={t('workout.finish')}
                onPress={handleFinishWorkout}
                loading={saving}
                disabled={saving}
                style={styles.finishButton}
            />
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    header: {
        paddingBottom: spacing.m,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: spacing.m,
    },
    headerText: { flex: 1 },
    title: { ...typography.h1, color: colors.primary, fontSize: 28 },
    subtitle: { ...typography.body, color: colors.textSecondary },
    progress: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    scroll: { padding: spacing.l },

    warmupCard: { borderColor: colors.warning, backgroundColor: colors.warningBg },
    warmupTitle: { ...typography.bodyBold, color: colors.warning },
    warmupText: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    warmupActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m },

    exerciseContainer: { marginBottom: spacing.xl },
    exerciseHeader: { marginBottom: spacing.s },
    exerciseName: { ...typography.h2, color: colors.text },
    targetText: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    hint: { ...typography.caption, color: colors.secondary, marginBottom: spacing.s },

    setRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        marginBottom: spacing.s,
        padding: spacing.m,
        borderRadius: borderRadius.m,
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    setRowCompleted: {
        backgroundColor: colors.success + '20', // 20% opacity
    },
    setRowInvalid: {
        borderColor: colors.error,
    },
    setIndex: { width: 24, alignItems: 'center' },
    setNumber: { ...typography.bodyBold, color: colors.textSecondary },
    setData: { flex: 1, paddingLeft: spacing.m },
    label: { ...typography.caption, color: colors.textDim },
    value: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 14 },

    inputContainer: {
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.s,
        paddingHorizontal: spacing.s,
        paddingVertical: spacing.s,
        flexDirection: 'row',
        alignItems: 'center',
        width: 70,
        justifyContent: 'center',
        marginRight: spacing.s,
        borderWidth: 1,
        borderColor: 'transparent'
    },
    inputContainerCompleted: {
        backgroundColor: 'transparent',
        borderColor: colors.success + '40',
    },
    inputValue: { ...typography.h3, color: colors.text, textAlign: 'center', width: '100%', padding: 0 },

    checkCircle: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: colors.surfaceHighlight,
        justifyContent: 'center',
        alignItems: 'center'
    },
    checkCircleCompleted: {
        backgroundColor: colors.success,
    },
    completedText: {
        color: colors.success,
    },
    invalidText: { ...typography.caption, color: colors.error, marginBottom: spacing.s },

    setActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.l, marginTop: spacing.xs },
    linkText: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', fontSize: 13 },

    finishButton: { marginTop: spacing.m, marginBottom: spacing.xl },
});
