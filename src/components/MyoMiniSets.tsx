import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useT } from '../i18n/useT';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { MyoStage } from '../training/myoReps';

interface MyoMiniSetsProps {
    /** Translated, for the accessibility labels. */
    exerciseName: string;
    /** 1-based number of the MyoReps set. */
    setNumber: number;
    /** Reps of the mini-sets ticked, as typed. */
    minis: string[];
    nextMini: string;
    stage: MyoStage;
    /** Where the set stands: "24 of 40 reps · mini-set 2 next". */
    status: string | null;
    /** The next mini-set was ticked without valid reps. */
    invalid: boolean;
    /** False once the exercise is marked as not done: what was logged only shows. */
    editable: boolean;
    onChangeNext: (text: string) => void;
    onTickNext: () => void;
    onUndo: () => void;
    /** Ends the set before its total, as when technique breaks. */
    onEnd: () => void;
}

/** The mini-sets of one MyoReps set, under its activation row. */
export const MyoMiniSets = ({
    exerciseName,
    setNumber,
    minis,
    nextMini,
    stage,
    status,
    invalid,
    editable,
    onChangeNext,
    onTickNext,
    onUndo,
    onEnd,
}: MyoMiniSetsProps) => {
    const { t } = useT();
    if (stage.kind === 'activation') return null;
    const done = stage.kind === 'done';

    return (
        <View style={styles.container} testID={`myo-minis-${setNumber}`}>
            {status && (
                <Text style={[styles.status, done && stage.reason === 'target' && styles.statusReached]} testID={`myo-status-${setNumber}`}>
                    {status}
                </Text>
            )}

            {minis.length > 0 && (
                <View style={styles.listRow}>
                    <Text style={styles.list}>{t('myo.minis', { list: minis.join(' · ') })}</Text>
                    {editable && (
                        <Pressable
                            onPress={onUndo}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={t('myo.a11y.undo')}
                            testID={`myo-undo-${setNumber}`}
                        >
                            <Ionicons name="arrow-undo-outline" size={18} color={colors.textSecondary} />
                        </Pressable>
                    )}
                </View>
            )}

            {stage.kind === 'mini' && editable && (
                <>
                    <View style={[styles.row, invalid && styles.rowInvalid]}>
                        <Text style={styles.label}>{t('myo.mini', { n: stage.next })}</Text>
                        <View style={styles.input}>
                            <TextInput
                                style={styles.inputValue}
                                value={nextMini}
                                onChangeText={onChangeNext}
                                keyboardType="number-pad"
                                placeholder={t('workout.repsPlaceholder')}
                                placeholderTextColor={colors.textDim}
                                accessibilityLabel={t('myo.a11y.mini', { exercise: exerciseName, set: setNumber, n: stage.next })}
                            />
                        </View>
                        <TouchableOpacity
                            style={styles.check}
                            onPress={onTickNext}
                            hitSlop={8}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: false }}
                            accessibilityLabel={t('myo.a11y.miniDone', { exercise: exerciseName, set: setNumber, n: stage.next })}
                        />
                    </View>
                    {invalid && <Text style={styles.invalid}>{t('myo.invalidMini')}</Text>}
                    <Pressable onPress={onEnd} hitSlop={8} style={styles.end} accessibilityRole="button" testID={`myo-end-${setNumber}`}>
                        <Text style={styles.endText}>{t('myo.end')}</Text>
                    </Pressable>
                </>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: { marginLeft: spacing.l, marginTop: -spacing.xs, marginBottom: spacing.s },
    status: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.xs },
    statusReached: { color: colors.success, fontWeight: '700' },
    listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, marginBottom: spacing.xs },
    list: { ...typography.bodyBold, color: colors.text, fontSize: 14, flexShrink: 1 },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.surface,
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: 'transparent',
        marginBottom: spacing.xs,
    },
    rowInvalid: { borderColor: colors.error },
    label: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 14, flex: 1 },
    input: {
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.s,
        paddingHorizontal: spacing.s,
        paddingVertical: spacing.xs,
        width: 70,
        marginRight: spacing.s,
    },
    inputValue: { ...typography.h3, color: colors.text, textAlign: 'center', width: '100%', padding: 0 },
    check: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceHighlight },
    invalid: { ...typography.alert, color: colors.error, marginBottom: spacing.xs },
    end: { alignSelf: 'flex-end', paddingVertical: spacing.xs },
    endText: { ...typography.caption, color: colors.secondary, fontWeight: '700', fontSize: 13 },
});
