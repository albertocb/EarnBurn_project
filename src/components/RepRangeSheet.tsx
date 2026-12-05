import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n/useT';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { getRepRangeOptions, isHighRepRange, parseCustomRange, RepGoal } from '../training/repRanges';
import { Button } from './common/Button';

/**
 * Which weeks a new range is for: this week only, this week to the end of the
 * block, or from next week on (for a day already done).
 */
export type RepRangeScope = 'week' | 'following' | 'next';

interface RepRangeSheetProps {
    visible: boolean;
    exerciseId: string;
    /** Already in the user's language. */
    exerciseName: string;
    currentReps: string;
    isDeload: boolean;
    /** The day is done: only the weeks after it can change. */
    onlyNextWeeks?: boolean;
    saving?: boolean;
    onApply: (targetReps: string, scope: RepRangeScope) => void;
    onClose: () => void;
}

/** Picks a rep range for one planned exercise: a preset for its kind of exercise, or a custom one. */
export const RepRangeSheet = ({
    visible,
    exerciseId,
    exerciseName,
    currentReps,
    isDeload,
    onlyNextWeeks = false,
    saving = false,
    onApply,
    onClose,
}: RepRangeSheetProps) => {
    const { t } = useT();
    const insets = useSafeAreaInsets();
    const [selected, setSelected] = useState(currentReps);
    const [usingCustom, setUsingCustom] = useState(false);
    const [customMin, setCustomMin] = useState('');
    const [customMax, setCustomMax] = useState('');
    const [invalid, setInvalid] = useState(false);

    // Every time it opens, start from the exercise's current range.
    useEffect(() => {
        if (!visible) return;
        setSelected(currentReps);
        setUsingCustom(false);
        setCustomMin('');
        setCustomMax('');
        setInvalid(false);
    }, [visible, currentReps]);

    const presets: { targetReps: string; goal: RepGoal | null }[] = getRepRangeOptions(exerciseId);
    // A range the presets do not list (the plan's 10-15, or an earlier custom one) is shown first.
    const options = presets.some((option) => option.targetReps === currentReps)
        ? presets
        : [{ targetReps: currentReps, goal: null }, ...presets];

    const chosen = usingCustom ? parseCustomRange(customMin, customMax) : selected;
    const showHighNote = !isDeload && chosen !== null && isHighRepRange(chosen);

    const pick = (targetReps: string) => {
        setSelected(targetReps);
        setUsingCustom(false);
        setInvalid(false);
    };

    const editCustom = (field: 'min' | 'max', text: string) => {
        (field === 'min' ? setCustomMin : setCustomMax)(text);
        setUsingCustom(true);
        setInvalid(false);
    };

    const apply = (scope: RepRangeScope) => {
        if (chosen === null) {
            setInvalid(true);
            return;
        }
        onApply(chosen, scope);
    };

    return (
        // Drawn edge to edge, so the sheet reaches the bottom of the screen and pads itself above the navigation bar.
        <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
            <KeyboardAvoidingView
                style={styles.overlay}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
                <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.cancel')} />
                <View style={[styles.sheet, { paddingBottom: spacing.l + insets.bottom }]} testID="rep-range-sheet">
                    <View style={styles.header}>
                        <Text style={styles.title}>{t('reps.title')}</Text>
                        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t('common.cancel')}>
                            <Ionicons name="close" size={24} color={colors.textSecondary} />
                        </Pressable>
                    </View>
                    <Text style={styles.subtitle}>{t('reps.subtitle', { exercise: exerciseName, reps: currentReps })}</Text>

                    <ScrollView keyboardShouldPersistTaps="handled" style={styles.body}>
                        <View style={styles.options}>
                            {options.map((option) => {
                                const isSelected = !usingCustom && option.targetReps === selected;
                                const labels = [
                                    option.goal ? t(`reps.goal.${option.goal}`) : null,
                                    option.targetReps === currentReps ? t('reps.current') : null,
                                ].filter(Boolean).join(' · ');
                                return (
                                    <Pressable
                                        key={option.targetReps}
                                        onPress={() => pick(option.targetReps)}
                                        style={[styles.option, isSelected && styles.optionSelected]}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected: isSelected }}
                                        accessibilityLabel={`${option.targetReps} reps, ${labels}`}
                                    >
                                        <Text style={[styles.optionReps, isSelected && styles.optionTextSelected]}>
                                            {option.targetReps}
                                        </Text>
                                        <Text style={[styles.optionGoal, isSelected && styles.optionTextSelected]} numberOfLines={1}>
                                            {labels}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <View style={[styles.custom, usingCustom && styles.customActive]}>
                            <Text style={[styles.customLabel, usingCustom && { color: colors.primary }]}>{t('reps.custom')}</Text>
                            <TextInput
                                style={styles.customInput}
                                value={customMin}
                                onChangeText={(text) => editCustom('min', text)}
                                keyboardType="number-pad"
                                placeholder={t('reps.customMin')}
                                placeholderTextColor={colors.textDim}
                                maxLength={3}
                                accessibilityLabel={`${t('reps.custom')} ${t('reps.customMin')}`}
                            />
                            <Text style={styles.customDash}>–</Text>
                            <TextInput
                                style={styles.customInput}
                                value={customMax}
                                onChangeText={(text) => editCustom('max', text)}
                                keyboardType="number-pad"
                                placeholder={t('reps.customMax')}
                                placeholderTextColor={colors.textDim}
                                maxLength={3}
                                accessibilityLabel={`${t('reps.custom')} ${t('reps.customMax')}`}
                            />
                        </View>

                        {invalid && <Text style={styles.error}>{t('reps.customInvalid')}</Text>}
                        {showHighNote && <Text style={styles.note}>{t('reps.highNote')}</Text>}
                    </ScrollView>

                    <View style={styles.actions}>
                        {onlyNextWeeks ? (
                            <Button title={t('reps.applyNext')} onPress={() => apply('next')} disabled={saving} loading={saving} />
                        ) : (
                            <>
                                <Button
                                    title={t('reps.applyFollowing')}
                                    onPress={() => apply('following')}
                                    disabled={saving}
                                    loading={saving}
                                />
                                <Button
                                    title={t('reps.applyWeek')}
                                    variant="secondary"
                                    onPress={() => apply('week')}
                                    disabled={saving}
                                />
                            </>
                        )}
                    </View>
                </View>
            </KeyboardAvoidingView>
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
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
    title: { ...typography.h2, color: colors.text },
    subtitle: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.m },
    body: { flexGrow: 0 },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    option: {
        width: '31%',
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.xs,
        alignItems: 'center',
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.background,
    },
    optionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    optionReps: { ...typography.bodyBold, color: colors.text, fontSize: 18 },
    optionGoal: { ...typography.caption, color: colors.textSecondary, fontSize: 11, marginTop: 2 },
    optionTextSelected: { color: colors.background },
    custom: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.s,
        marginTop: spacing.m,
        padding: spacing.s,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
    },
    customActive: { borderColor: colors.primary },
    customLabel: { ...typography.bodyBold, color: colors.textSecondary, flex: 1 },
    customInput: {
        ...typography.bodyBold,
        color: colors.text,
        width: 64,
        textAlign: 'center',
        paddingVertical: spacing.xs,
        borderRadius: borderRadius.s,
        backgroundColor: colors.surfaceHighlight,
    },
    customDash: { ...typography.bodyBold, color: colors.textSecondary },
    error: { ...typography.caption, color: colors.error, marginTop: spacing.s },
    note: { ...typography.caption, color: colors.warning, marginTop: spacing.m },
    actions: { gap: spacing.s, marginTop: spacing.l },
});
