import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Exercise } from '../data/exercises';
import { localizeDescription, localizeExerciseName } from '../i18n/content';
import { useT } from '../i18n/useT';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { MYO_MAX_RIR, MyoBlock, STRAIGHT_SETS_PER_MYO_SET } from '../training/myoReps';
import { SKIP_REASONS, SkipReason } from '../training/sessionSummary';
import { ExerciseIllustration } from './ExerciseIllustration';

const REASON_ICONS: Record<SkipReason, keyof typeof Ionicons.glyphMap> = {
    time: 'time-outline',
    equipment: 'barbell-outline',
    unwell: 'battery-dead-outline',
    other: 'ellipsis-horizontal',
};

/** Doing the exercise as MyoReps today, or back as straight sets. */
export interface MyoOption {
    active: boolean;
    /** Why it cannot change now; null when it can. */
    blocked: MyoBlock | null;
    /** The total MyoReps sets aim at: one number, or a range (40–45). */
    total: string;
    /** The week's planned reps in reserve, for the reason it waits. */
    rir?: number;
}

interface ExerciseOptionsSheetProps {
    visible: boolean;
    /** In English, as stored; translated here. */
    exerciseName: string;
    /** Exercises it can be swapped for today, the planned one first if it was swapped. */
    alternatives: Exercise[];
    /** Some sets are already ticked: they stay as they are whatever is picked. */
    hasDoneSets: boolean;
    /** Null when the exercise is not one done as MyoReps. */
    myo: MyoOption | null;
    onToggleMyo: () => void;
    onSwap: (exercise: Exercise) => void;
    onSkip: (reason: SkipReason) => void;
    /** Opens the figure to say where something hurts. */
    onReportDiscomfort: () => void;
    onClose: () => void;
}

/**
 * During a workout: report discomfort, do an exercise as MyoReps, swap it for
 * today, or mark it as not done and say why.
 */
export const ExerciseOptionsSheet = ({
    visible,
    exerciseName,
    alternatives,
    hasDoneSets,
    myo,
    onToggleMyo,
    onSwap,
    onSkip,
    onReportDiscomfort,
    onClose,
}: ExerciseOptionsSheetProps) => {
    const { t, language } = useT();
    const insets = useSafeAreaInsets();

    return (
        // Drawn edge to edge, so the sheet reaches the bottom of the screen and pads itself above the navigation bar.
        <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
            <View style={styles.overlay}>
                <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.cancel')} />
                <View style={[styles.sheet, { paddingBottom: spacing.l + insets.bottom }]} testID="exercise-options-sheet">
                    <View style={styles.header}>
                        <Text style={styles.title} numberOfLines={2}>{localizeExerciseName(exerciseName, language)}</Text>
                        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t('common.cancel')}>
                            <Ionicons name="close" size={24} color={colors.textSecondary} />
                        </Pressable>
                    </View>

                    <ScrollView style={styles.body}>
                        <Pressable
                            style={[styles.row, styles.discomfortRow]}
                            onPress={onReportDiscomfort}
                            accessibilityRole="button"
                            testID="report-discomfort"
                        >
                            <View style={styles.reasonIcon}>
                                <Ionicons name="bandage-outline" size={20} color={colors.warning} />
                            </View>
                            <View style={styles.rowText}>
                                <Text style={styles.rowTitle}>{t('workout.options.discomfort')}</Text>
                                <Text style={styles.rowSub}>{t('workout.options.discomfortNote')}</Text>
                            </View>
                        </Pressable>

                        {myo && (
                            <>
                                <Text style={[styles.section, { marginTop: spacing.m }]}>{t('myo.options.title')}</Text>
                                <Pressable
                                    style={[styles.row, myo.blocked !== null && styles.rowDisabled]}
                                    onPress={onToggleMyo}
                                    disabled={myo.blocked !== null}
                                    accessibilityRole="button"
                                    accessibilityState={{ disabled: myo.blocked !== null }}
                                    testID="myo-toggle"
                                >
                                    <View style={styles.reasonIcon}>
                                        <Ionicons name={myo.active ? 'list-outline' : 'flash-outline'} size={20} color={colors.secondary} />
                                    </View>
                                    <View style={styles.rowText}>
                                        <Text style={styles.rowTitle}>{t(myo.active ? 'myo.options.off' : 'myo.options.on')}</Text>
                                        <Text style={styles.rowSub}>
                                            {myo.blocked
                                                ? t(`myo.blocked.${myo.blocked}`, { max: MYO_MAX_RIR, rir: myo.rir ?? '' })
                                                : myo.active
                                                    ? t('myo.options.offNote')
                                                    : t('myo.options.onNote', { total: myo.total, n: STRAIGHT_SETS_PER_MYO_SET })}
                                        </Text>
                                    </View>
                                </Pressable>
                            </>
                        )}

                        <Text style={[styles.section, { marginTop: spacing.m }]}>{t('workout.options.swap')}</Text>
                        <Text style={styles.note}>
                            {hasDoneSets ? t('workout.options.swapAfterSets') : t('workout.options.swapToday')}
                        </Text>
                        {alternatives.map((alt) => (
                            <Pressable
                                key={alt.id}
                                style={styles.row}
                                onPress={() => onSwap(alt)}
                                accessibilityRole="button"
                                accessibilityLabel={t('workout.options.swapTo', { exercise: localizeExerciseName(alt.name, language) })}
                            >
                                <ExerciseIllustration exerciseId={alt.id} group={alt.group} pattern={alt.pattern} size={40} />
                                <View style={styles.rowText}>
                                    <Text style={styles.rowTitle}>{localizeExerciseName(alt.name, language)}</Text>
                                    <Text style={styles.rowSub} numberOfLines={1}>{localizeDescription(alt.description, language)}</Text>
                                </View>
                                <Ionicons name="swap-horizontal" size={20} color={colors.secondary} />
                            </Pressable>
                        ))}
                        {alternatives.length === 0 && <Text style={styles.empty}>{t('week.swap.none')}</Text>}

                        <Text style={[styles.section, { marginTop: spacing.l }]}>{t('workout.options.skip')}</Text>
                        {hasDoneSets && <Text style={styles.note}>{t('workout.options.skipAfterSets')}</Text>}
                        {SKIP_REASONS.map((reason) => (
                            <Pressable
                                key={reason}
                                style={styles.row}
                                onPress={() => onSkip(reason)}
                                accessibilityRole="button"
                                testID={`skip-${reason}`}
                            >
                                <View style={styles.reasonIcon}>
                                    <Ionicons name={REASON_ICONS[reason]} size={20} color={colors.textSecondary} />
                                </View>
                                <Text style={[styles.rowTitle, styles.rowText]}>{t(`skip.reason.${reason}`)}</Text>
                            </Pressable>
                        ))}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
    sheet: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: borderRadius.xl,
        borderTopRightRadius: borderRadius.xl,
        padding: spacing.l,
        maxHeight: '85%',
    },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m, marginBottom: spacing.s },
    title: { ...typography.h2, color: colors.text, flex: 1 },
    body: { flexGrow: 0 },
    section: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.xs },
    note: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.s },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        padding: spacing.s,
        paddingRight: spacing.m,
        backgroundColor: colors.background,
        borderRadius: borderRadius.m,
        marginBottom: spacing.s,
        borderWidth: 1,
        borderColor: colors.border,
    },
    rowText: { flex: 1 },
    rowDisabled: { opacity: 0.55 },
    discomfortRow: { borderColor: colors.warning },
    rowTitle: { ...typography.bodyBold, color: colors.text, fontSize: 15 },
    rowSub: { ...typography.caption, color: colors.textSecondary },
    reasonIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    empty: { ...typography.caption, color: colors.textDim, fontStyle: 'italic', marginBottom: spacing.s },
});
