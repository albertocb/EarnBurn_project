import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { SectionHeader } from '../../src/components/common/SectionHeader';
import { Select } from '../../src/components/common/Select';
import { Slider } from '../../src/components/common/Slider';
import { useProgramStore } from '../../src/store/programStore';
import { useSelectionStore } from '../../src/store/selectionStore';
import { Focus, Mesocycle, ProgressionModel, SplitStrategy, VolumePreset } from '../../src/store/types';
import { createId } from '../../src/utils/id';
import { PlanningService } from '../../src/services/planningService';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

export default function CreateMesocycle() {
    const router = useRouter();
    const { activeMacrocycleId, addMesocycle } = useProgramStore();
    const {
        selectedExerciseIds,
        selectionOrigin,
        autoKey,
        hasManualEdits,
        applyRecommendedDefaults,
        resetSelectionState,
    } = useSelectionStore();

    const [weeks, setWeeks] = useState(4);
    const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>('Full Body');
    const [sessionsPerWeek, setSessionsPerWeek] = useState(5);
    const [volumePreset, setVolumePreset] = useState<VolumePreset>('Hypertrophy');
    const [focus, setFocus] = useState<Focus>('Hypertrophy');
    const [progression, setProgression] = useState<ProgressionModel>('Linear');
    const [rir, setRir] = useState(2);
    const [volumeRamp, setVolumeRamp] = useState(true);
    const [saving, setSaving] = useState(false);

    const recommendationParams = useMemo(() => ({
        splitStrategy,
        focus,
        sessionsPerWeek,
    }), [splitStrategy, focus, sessionsPerWeek]);

    useEffect(() => {
        resetSelectionState();
    }, [resetSelectionState]);

    useEffect(() => {
        const nextAutoKey = `${splitStrategy}|${focus}|${sessionsPerWeek}`;
        if (selectedExerciseIds.length === 0 && !hasManualEdits) {
            applyRecommendedDefaults(recommendationParams);
            return;
        }

        if (selectionOrigin === 'auto' && autoKey !== nextAutoKey) {
            applyRecommendedDefaults(recommendationParams);
        }
    }, [
        selectedExerciseIds.length,
        selectionOrigin,
        autoKey,
        hasManualEdits,
        applyRecommendedDefaults,
        recommendationParams,
        splitStrategy,
        focus,
        sessionsPerWeek,
    ]);

    // Effort of each work week, e.g. "3 · 2 · 2 · 1": the plan eases into the target.
    const rirByWeek = Array.from({ length: weeks }, (_, weekIndex) =>
        PlanningService.getWeekScheme({ weeks, volumeRamp, targetRir: rir }, weekIndex).rir
    ).join(' · ');

    const handleSave = async () => {
        if (saving) return;
        if (!activeMacrocycleId) {
            Alert.alert('No plan selected', 'Create a macrocycle first, then add this block to it.');
            return;
        }

        const newMeso: Mesocycle = {
            id: createId('meso'),
            name: `${focus} Block (${splitStrategy})`,
            weeks,
            focus,
            splitStrategy,
            sessionsPerWeek,
            volumePreset,
            progressionModel: progression,
            volumeRamp,
            targetRir: rir,
            exercises: selectedExerciseIds,
        };

        setSaving(true);
        try {
            await addMesocycle(activeMacrocycleId, newMeso);
        } catch {
            setSaving(false);
            Alert.alert('Could not add the block', 'Nothing was saved. Please try again.');
            return;
        }
        router.back();
    };

    return (
        <AppScreen contentContainerStyle={[styles.content, { paddingBottom: 100, paddingTop: spacing.xl }]}>
            <Stack.Screen options={{ title: 'Add Mesocycle', headerBackTitle: 'Cancel' }} />

            <SectionHeader title="Split Strategy" variant="pillDivider" icon="🧩" />
            <View style={styles.splitOptionsContainer}>
                {[
                    { label: 'Full-Body High Frequency', value: 'Full Body', desc: 'Rec. for 3-5 sessions' },
                    { label: 'Upper / Lower', value: 'Upper/Lower', desc: 'Rec. for 4-6 sessions' },
                    { label: 'Push / Pull / Legs', value: 'PPL', desc: 'Rec. for 6 sessions' },
                ].map((opt) => {
                    const isSelected = splitStrategy === opt.value;
                    return (
                        <Pressable
                            key={opt.value}
                            onPress={() => setSplitStrategy(opt.value as SplitStrategy)}
                            style={[
                                styles.splitCard,
                                isSelected ? styles.splitCardSelected : styles.splitCardUnselected
                            ]}
                        >
                            <View>
                                <Text style={[styles.splitLabel, isSelected && styles.splitLabelSelected]}>
                                    {opt.label}
                                </Text>
                                <Text style={[styles.splitDesc, isSelected && styles.splitDescSelected]}>
                                    {opt.desc}
                                </Text>
                            </View>
                            {isSelected && (
                                <View style={styles.checkCircle}>
                                    <View style={styles.checkInner} />
                                </View>
                            )}
                        </Pressable>
                    );
                })}
            </View>

            <Text style={styles.helperText}>
                Higher frequency (Full Body) allows for more quality sets per muscle group across the week.
            </Text>

            <SectionHeader title="Sessions per Week" variant="pillDivider" icon="📅" />
            <Slider
                label=""
                value={sessionsPerWeek}
                min={3}
                max={7}
                unit=" Sessions"
                onValueChange={setSessionsPerWeek}
            />

            <SectionHeader title="Weekly Volume Preset" variant="pillDivider" icon="📊" />
            <Select
                label=""
                value={volumePreset}
                onChange={(v) => setVolumePreset(v as VolumePreset)}
                options={[
                    { label: 'Hypertrophy (Moderate)', value: 'Hypertrophy' },
                    { label: 'Strength-Biased', value: 'Strength' },
                ]}
            />

            <View style={styles.divider} />

            <SectionHeader title="Focus" variant="pillDivider" icon="🎯" />
            <Select
                label=""
                value={focus}
                onChange={(v) => setFocus(v as Focus)}
                options={[
                    { label: 'Hypertrophy', value: 'Hypertrophy' },
                    { label: 'Strength', value: 'Strength' },
                    { label: 'Peaking', value: 'Peaking' },
                ]}
            />

            <SectionHeader title="Work Weeks" variant="pillDivider" icon="⏱️" />
            <Slider
                label=""
                value={weeks}
                min={4}
                max={8}
                unit=" Work Weeks"
                onValueChange={setWeeks}
            />
            <Text style={styles.helperText}>
                A deload week is added automatically ({PlanningService.getCalendarWeekCount(weeks)} weeks on the calendar).
            </Text>

            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: spacing.m }}>
                    <Text style={styles.rowTitle}>Volume ramp</Text>
                    <Text style={styles.rowHint}>Adds sets as the block goes on, instead of repeating week 1.</Text>
                </View>
                <Switch
                    value={volumeRamp}
                    onValueChange={setVolumeRamp}
                    trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                />
            </View>

            <SectionHeader title="Progression Model" variant="pillDivider" icon="📈" />
            <Select
                label=""
                value={progression}
                onChange={(v) => setProgression(v as ProgressionModel)}
                options={[
                    { label: 'Linear', value: 'Linear' },
                    { label: 'Double', value: 'Double Progression' },
                    { label: 'RPE Stop', value: 'RPE Stop' },
                ]}
            />

            <SectionHeader title="Target RIR (Reps In Reserve)" variant="pillDivider" icon="🧠" />
            <Slider
                label=""
                value={rir}
                min={0}
                max={3}
                unit=" RIR"
                onValueChange={setRir}
            />
            <Text style={styles.helperText}>
                Reached in the last work week. Week by week: {rirByWeek} RIR.
            </Text>


            <View style={styles.section}>
                <SectionHeader title="Exercises" variant="pillDivider" icon="🏋️" />
                <Text style={styles.selectionCount}>
                    {selectedExerciseIds.length} Selected
                </Text>
                <Button
                    title="Select Exercises"
                    onPress={() =>
                        router.push({
                            pathname: '/mesocycle/exercises',
                            params: {
                                splitStrategy,
                                focus,
                                sessionsPerWeek: String(sessionsPerWeek),
                            },
                        })
                    }
                    variant="secondary"
                />
            </View>

            <View style={{ height: 20 }} />
            <Button title="Add to Plan" onPress={handleSave} loading={saving} disabled={saving} />

        </AppScreen>
    );
}

const styles = StyleSheet.create({
    content: { padding: spacing.l },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.m },
    rowTitle: { ...typography.bodyBold, color: colors.text },
    rowHint: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    helperText: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.m, fontStyle: 'italic' },
    divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.m },
    section: { marginBottom: spacing.m },
    // sectionLabel removed - replaced by component
    splitOptionsContainer: { gap: spacing.s, marginBottom: spacing.s },
    splitCard: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: spacing.m,
        borderRadius: borderRadius.m,
        borderWidth: 1,
    },
    splitCardUnselected: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
    },
    splitCardSelected: {
        backgroundColor: colors.surfaceHighlight,
        borderColor: colors.primary,
    },
    splitLabel: { ...typography.bodyBold, color: colors.text },
    splitLabelSelected: { color: colors.primary },
    splitDesc: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    splitDescSelected: { color: colors.text },
    checkCircle: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: colors.primary,
        justifyContent: 'center',
        alignItems: 'center',
    },
    checkInner: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: colors.primary,
    },
    selectionCount: { ...typography.bodyBold, color: colors.primary, marginBottom: spacing.s, marginTop: spacing.xs },
});
