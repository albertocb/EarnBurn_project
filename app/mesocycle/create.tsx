import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { SectionHeader } from '../../src/components/common/SectionHeader';
import { Select } from '../../src/components/common/Select';
import { Slider } from '../../src/components/common/Slider';
import { showDialog } from '../../src/store/dialogStore';
import { useProgramStore } from '../../src/store/programStore';
import { useSelectionStore } from '../../src/store/selectionStore';
import { Focus, Mesocycle, ProgressionModel, SplitStrategy } from '../../src/store/types';
import { createId } from '../../src/utils/id';
import { getHoldDays, getSplitTemplate, PlanningService } from '../../src/services/planningService';
import { exercises } from '../../src/data/exercises';
import { localizeFocus } from '../../src/i18n/content';
import { useT } from '../../src/i18n/useT';
import { blockName, CHAIN_IDS, ChainId, chainPhases, phasesCalendarWeeks } from '../../src/training/season';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

/** The holds with studies behind them (knee and calf): what the switch adds. */
const TENDON_HOLD_IDS = exercises
    .filter((exercise) => exercise.hold?.evidence === 'studied')
    .map((exercise) => exercise.id);

/** Peaking is no longer offered; older blocks may still carry it. */
const FOCUS_OPTIONS = ['Hypertrophy', 'HighRep', 'Strength'] as const;
const FOCUS_LABELS = {
    Hypertrophy: 'focus.Hypertrophy',
    HighRep: 'focus.HighRep',
    Strength: 'focus.Strength',
    Peaking: 'focus.Peaking',
} as const;
const FOCUS_HINTS = {
    Hypertrophy: 'meso.focus.hint.Hypertrophy',
    HighRep: 'meso.focus.hint.HighRep',
    Strength: 'meso.focus.hint.Strength',
    Peaking: 'meso.focus.hint.Strength',
} as const;
const CHAIN_LABELS = {
    none: 'meso.chain.none',
    alternate: 'meso.chain.alternate',
    repeat: 'meso.chain.repeat',
    strength: 'meso.chain.strength',
} as const;

export default function CreateMesocycle() {
    const router = useRouter();
    const { t, tp, language } = useT();
    const { activeMacrocycleId, addMesocycle } = useProgramStore();
    const {
        selectedExerciseIds,
        selectionOrigin,
        autoKey,
        hasManualEdits,
        applyRecommendedDefaults,
        setHolds,
        resetSelectionState,
    } = useSelectionStore();

    const [weeks, setWeeks] = useState(4);
    const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>('Full Body');
    const [sessionsPerWeek, setSessionsPerWeek] = useState(5);
    const [focus, setFocus] = useState<Focus>('Hypertrophy');
    const [progression, setProgression] = useState<ProgressionModel>('Linear');
    const [rir, setRir] = useState(2);
    const [volumeRamp, setVolumeRamp] = useState(true);
    const [chain, setChain] = useState<ChainId>('none');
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

    const seasonPhases = chainPhases({ focus, weeks }, chain);

    const withHolds = TENDON_HOLD_IDS.some((id) => selectedExerciseIds.includes(id));
    const holdDays = getHoldDays(getSplitTemplate({ splitStrategy, sessionsPerWeek })).length;

    const handleSave = async () => {
        if (saving) return;
        if (!activeMacrocycleId) {
            showDialog(t('meso.noPlan.title'), t('meso.noPlan.message'), undefined, { tone: 'warning' });
            return;
        }

        const newMeso: Mesocycle = {
            id: createId('meso'),
            name: blockName(focus, splitStrategy),
            weeks,
            focus,
            splitStrategy,
            sessionsPerWeek,
            progressionModel: progression,
            volumeRamp,
            targetRir: rir,
            exercises: selectedExerciseIds,
        };

        setSaving(true);
        try {
            await addMesocycle(activeMacrocycleId, newMeso, chain);
        } catch {
            setSaving(false);
            showDialog(t('meso.saveFailed'), t('common.nothingSaved'), undefined, { tone: 'warning' });
            return;
        }
        router.back();
    };

    return (
        <AppScreen contentContainerStyle={[styles.content, { paddingBottom: 100, paddingTop: spacing.xl }]}>
            <Stack.Screen options={{ title: t('plan.addMesocycle'), headerBackTitle: t('common.cancel') }} />

            <SectionHeader title={t('meso.split')} variant="pillDivider" icon="🧩" />
            <View style={styles.splitOptionsContainer}>
                {[
                    { label: t('meso.split.fullBody'), value: 'Full Body', desc: t('meso.split.fullBody.desc') },
                    { label: t('meso.split.upperLower'), value: 'Upper/Lower', desc: t('meso.split.upperLower.desc') },
                    { label: t('meso.split.ppl'), value: 'PPL', desc: t('meso.split.ppl.desc') },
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

            <Text style={styles.helperText}>{t('meso.split.helper')}</Text>

            <SectionHeader title={t('meso.sessions')} variant="pillDivider" icon="📅" />
            <Slider
                label=""
                value={sessionsPerWeek}
                min={3}
                max={7}
                unit={t('meso.sessionsUnit')}
                onValueChange={setSessionsPerWeek}
            />

            <SectionHeader title={t('meso.focus')} variant="pillDivider" icon="🎯" />
            <Select
                label=""
                value={focus}
                onChange={(v) => setFocus(v as Focus)}
                options={FOCUS_OPTIONS.map((value) => ({ label: t(FOCUS_LABELS[value]), value }))}
            />
            <Text style={styles.helperText} testID="meso-focus-hint">{t(FOCUS_HINTS[focus])}</Text>

            <SectionHeader title={t('meso.weeks')} variant="pillDivider" icon="⏱️" />
            <Slider
                label=""
                value={weeks}
                min={4}
                max={8}
                unit={t('meso.weeksUnit')}
                onValueChange={setWeeks}
            />
            <Text style={styles.helperText}>
                {t('meso.deloadHelper', { weeks: PlanningService.getCalendarWeekCount(weeks) })}
            </Text>

            <SectionHeader title={t('meso.chain')} variant="pillDivider" icon="🔗" />
            <Select
                label=""
                value={chain}
                onChange={(v) => setChain(v as ChainId)}
                options={CHAIN_IDS.map((value) => ({ label: t(CHAIN_LABELS[value]), value }))}
            />
            <Text style={styles.helperText} testID="meso-chain-hint">
                {chain === 'none'
                    ? t('meso.chain.noneHint')
                    : t('meso.chain.hint', {
                        phases: seasonPhases.map((phase) => t('meso.chain.phase', {
                            focus: localizeFocus(phase.focus, language),
                            n: phase.weeks,
                        })).join(' → '),
                        weeks: phasesCalendarWeeks(seasonPhases),
                    })}
            </Text>

            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: spacing.m }}>
                    <Text style={styles.rowTitle}>{t('meso.ramp')}</Text>
                    <Text style={styles.rowHint}>{t('meso.ramp.hint')}</Text>
                </View>
                <Switch
                    value={volumeRamp}
                    onValueChange={setVolumeRamp}
                    trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                />
            </View>

            <View style={styles.row}>
                <View style={{ flex: 1, marginRight: spacing.m }}>
                    <Text style={styles.rowTitle}>{t('meso.holds')}</Text>
                    <Text style={styles.rowHint}>{t('meso.holds.hint')}</Text>
                </View>
                <Switch
                    testID="meso-holds"
                    value={withHolds}
                    onValueChange={(on) => setHolds(TENDON_HOLD_IDS, on)}
                    trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                />
            </View>
            {withHolds && (
                <Text style={styles.helperText} testID="meso-holds-days">
                    {holdDays >= 4 ? t('meso.holds.daysStudied') : tp('meso.holds.days', holdDays)}
                </Text>
            )}
            <Text style={styles.helperText}>{t('meso.holds.grip')}</Text>
            <SectionHeader title={t('meso.progression')} variant="pillDivider" icon="📈" />
            <Select
                label=""
                value={progression}
                onChange={(v) => setProgression(v as ProgressionModel)}
                options={[
                    { label: t('progression.Linear'), value: 'Linear' },
                    { label: t('meso.progression.double'), value: 'Double Progression' },
                    { label: t('progression.RPE Stop'), value: 'RPE Stop' },
                ]}
            />

            <SectionHeader title={t('meso.rir')} variant="pillDivider" icon="🧠" />
            <Slider
                label=""
                value={rir}
                min={0}
                max={3}
                unit=" RIR"
                onValueChange={setRir}
            />
            <Text style={styles.helperText}>{t('meso.rirHelper', { rirs: rirByWeek })}</Text>


            <View style={styles.section}>
                <SectionHeader title={t('meso.exercises')} variant="pillDivider" icon="🏋️" />
                <Text style={styles.selectionCount}>
                    {t('meso.selectedCount', { n: selectedExerciseIds.length })}
                </Text>
                <Button
                    title={t('meso.selectExercises')}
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
            <Button title={t('meso.addToPlan')} onPress={handleSave} loading={saving} disabled={saving} />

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
