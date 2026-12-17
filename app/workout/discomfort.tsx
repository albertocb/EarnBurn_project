import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { BODY_MAP_RATIO, BodyMap, BodyView } from '../../src/components/BodyMap';
import { Button } from '../../src/components/common/Button';
import { RedFlags } from '../../src/components/RedFlags';
import { localizeExerciseName } from '../../src/i18n/content';
import { describeRegion, describeSpot } from '../../src/i18n/discomfort';
import { useT } from '../../src/i18n/useT';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import {
    DISCOMFORT_INTENSITIES,
    DISCOMFORT_KINDS,
    DISCOMFORT_SCORES,
    DISCOMFORT_TRENDS,
    DiscomfortKind,
    DiscomfortTrend,
    DiscomfortZone,
    INTENSITY_SCORES,
    intensityFromScore,
    REGION_SPOTS,
} from '../../src/training/discomfort';
import { createId } from '../../src/utils/id';

interface ChipProps {
    label: string;
    selected: boolean;
    onPress: () => void;
    testID?: string;
}

const Chip = ({ label, selected, onPress, testID }: ChipProps) => (
    <Pressable
        onPress={onPress}
        style={[styles.chip, selected && styles.chipSelected]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={testID}
    >
        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
);

/**
 * Where something hurts, picked on a figure, and how much. Opened from an
 * exercise (`kind` "exercise" with its `exerciseKey`) or from the check-in at
 * the start of a session ("morning" or "spot"); `id` edits a report already made.
 */
export default function DiscomfortScreen() {
    const router = useRouter();
    const { t, language } = useT();
    const { width, height } = useWindowDimensions();
    const params = useLocalSearchParams<{ kind?: string; exerciseKey?: string; id?: string }>();

    const draft = useWorkoutDraftStore((state) => state.draft);
    const existing = useWorkoutDraftStore((state) => state.discomfort.find((report) => report.id === params.id));
    const saveDiscomfort = useWorkoutDraftStore((state) => state.saveDiscomfort);
    const removeDiscomfort = useWorkoutDraftStore((state) => state.removeDiscomfort);

    const kind: DiscomfortKind = existing?.kind
        ?? ((DISCOMFORT_KINDS as readonly string[]).includes(params.kind ?? '') ? params.kind as DiscomfortKind : 'exercise');
    const exerciseKey = existing?.exerciseKey ?? params.exerciseKey;
    const exercise = draft?.exercises.find((item) => item.key === exerciseKey);
    const exerciseName = existing?.exerciseName ?? exercise?.name;

    const [view, setView] = useState<BodyView>('front');
    const [zone, setZone] = useState<DiscomfortZone | null>(
        existing ? { region: existing.region, side: existing.side, spot: existing.spot } : null
    );
    const [score, setScore] = useState<number | undefined>(existing?.score);
    const intensity = score === undefined ? undefined : intensityFromScore(score);
    const [eased, setEased] = useState<boolean | undefined>(existing?.easedWithWarmup);
    const [trend, setTrend] = useState<DiscomfortTrend | undefined>(existing?.trend);
    const [note, setNote] = useState(existing?.note ?? '');

    const canSave = zone !== null && (kind !== 'exercise' || score !== undefined);

    const save = () => {
        if (!zone || !canSave) return;
        saveDiscomfort({
            id: existing?.id ?? createId(),
            kind,
            exerciseKey: kind === 'exercise' ? exerciseKey : undefined,
            exerciseName: kind === 'exercise' ? exerciseName : undefined,
            ...zone,
            intensity: kind === 'exercise' ? intensity : undefined,
            score: kind === 'exercise' ? score : undefined,
            easedWithWarmup: kind === 'exercise' ? eased : undefined,
            trend: kind === 'morning' ? trend : undefined,
            note: note.trim() === '' ? undefined : note.trim(),
        });
        router.back();
    };

    const remove = () => {
        if (existing) removeDiscomfort(existing.id);
        router.back();
    };

    const spots = zone ? REGION_SPOTS[zone.region] : [];
    // As large as fits, keeping the whole figure and the front/back switch on one screen.
    const mapWidth = Math.min(width - 2 * spacing.l, 320, ((height - 280) * BODY_MAP_RATIO));

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Stack.Screen options={{ title: t(`discomfort.title.${kind}`) }} />

            {kind === 'exercise' && exerciseName && (
                <Text style={styles.subtitle}>{t('discomfort.in', { exercise: localizeExerciseName(exerciseName, language) })}</Text>
            )}

            <Text style={styles.section}>{t('discomfort.where')}</Text>
            <View style={styles.row}>
                {(['front', 'back'] as const).map((option) => (
                    <Chip
                        key={option}
                        label={t(`discomfort.view.${option}`)}
                        selected={view === option}
                        onPress={() => setView(option)}
                        testID={`body-view-${option}`}
                    />
                ))}
            </View>

            <View style={styles.map}>
                <BodyMap
                    view={view}
                    width={mapWidth}
                    selected={zone ?? undefined}
                    onSelect={(region, side) => setZone({ region, side })}
                />
            </View>

            <View style={styles.row}>
                <Chip
                    label={t('zone.other')}
                    selected={zone?.region === 'other'}
                    onPress={() => setZone({ region: 'other' })}
                    testID="body-other"
                />
            </View>

            {zone && <Text style={styles.zone} testID="discomfort-zone">{describeRegion(zone, t)}</Text>}

            {spots.length > 0 && zone && (
                <>
                    <Text style={styles.section}>{t('discomfort.spot')}</Text>
                    <View style={styles.wrap}>
                        {spots.map((spot) => (
                            <Chip
                                key={spot}
                                label={describeSpot({ ...zone, spot }, t) ?? spot}
                                selected={zone.spot === spot}
                                onPress={() => setZone({ ...zone, spot: zone.spot === spot ? undefined : spot })}
                                testID={`spot-${spot}`}
                            />
                        ))}
                    </View>
                </>
            )}

            {kind === 'exercise' && (
                <>
                    <Text style={styles.section}>{t('discomfort.intensity')}</Text>
                    <Text style={styles.scaleHint}>{t('discomfort.scale')}</Text>
                    <View style={styles.scores}>
                        {DISCOMFORT_SCORES.map((value) => (
                            <Pressable
                                key={value}
                                onPress={() => setScore(value)}
                                style={[styles.score, score === value && styles.scoreSelected]}
                                accessibilityRole="button"
                                accessibilityLabel={`${value}/10`}
                                accessibilityState={{ selected: score === value }}
                                testID={`score-${value}`}
                            >
                                <Text style={[styles.scoreText, score === value && styles.scoreTextSelected]}>{value}</Text>
                            </Pressable>
                        ))}
                    </View>
                    {DISCOMFORT_INTENSITIES.map((level) => (
                        <View key={level} style={[styles.band, intensity === level && styles.bandSelected]} testID={`intensity-${level}`}>
                            <Text style={[styles.optionTitle, intensity === level && styles.chipTextSelected]}>
                                {`${INTENSITY_SCORES[level].min}–${INTENSITY_SCORES[level].max} · ${t(`discomfort.intensity.${level}`)}`}
                            </Text>
                            <Text style={styles.optionHint}>{t(`discomfort.intensity.${level}.hint`)}</Text>
                        </View>
                    ))}
                    {intensity === 'severe' && <RedFlags />}

                    <Text style={styles.section}>{t('discomfort.eased')}</Text>
                    <View style={styles.row}>
                        <Chip label={t('common.yes')} selected={eased === true} onPress={() => setEased(eased === true ? undefined : true)} testID="eased-yes" />
                        <Chip label={t('common.no')} selected={eased === false} onPress={() => setEased(eased === false ? undefined : false)} testID="eased-no" />
                    </View>
                </>
            )}

            {kind === 'morning' && (
                <>
                    <Text style={styles.section}>{t('discomfort.trend')}</Text>
                    <View style={styles.row}>
                        {DISCOMFORT_TRENDS.map((option) => (
                            <Chip
                                key={option}
                                label={t(`discomfort.trend.${option}`)}
                                selected={trend === option}
                                onPress={() => setTrend(trend === option ? undefined : option)}
                                testID={`trend-${option}`}
                            />
                        ))}
                    </View>
                </>
            )}

            <Text style={styles.section}>{t('discomfort.note')}</Text>
            <TextInput
                style={styles.note}
                value={note}
                onChangeText={setNote}
                placeholder={t('discomfort.notePlaceholder')}
                placeholderTextColor={colors.textDim}
                multiline
                accessibilityLabel={t('discomfort.note')}
                testID="discomfort-note"
            />

            <Text style={styles.disclaimer}>{t('discomfort.disclaimer')}</Text>

            <Button title={t('common.save')} onPress={save} disabled={!canSave} style={!canSave && styles.disabled} testID="discomfort-save" />
            {existing && (
                <Pressable onPress={remove} style={styles.remove} hitSlop={8} testID="discomfort-remove">
                    <Text style={styles.removeText}>{t('common.remove')}</Text>
                </Pressable>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { padding: spacing.l, paddingBottom: spacing.xxl },
    subtitle: { ...typography.body, marginBottom: spacing.s },
    section: { ...typography.bodyBold, color: colors.text, marginTop: spacing.l, marginBottom: spacing.s },
    row: { flexDirection: 'row', gap: spacing.s },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    map: { alignItems: 'center', marginVertical: spacing.m },
    zone: { ...typography.h3, color: colors.primary, marginTop: spacing.m },
    chip: {
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    chipSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceHighlight },
    chipText: { ...typography.body, fontSize: 14, color: colors.text },
    chipTextSelected: { color: colors.primary },
    scaleHint: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.s },
    scores: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.m },
    score: {
        width: 48,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    scoreSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceHighlight },
    scoreText: { ...typography.bodyBold, color: colors.text },
    scoreTextSelected: { color: colors.primary },
    band: {
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderLeftWidth: 3,
        borderLeftColor: colors.border,
        marginBottom: spacing.xs,
    },
    bandSelected: { borderLeftColor: colors.primary },
    optionTitle: { ...typography.bodyBold },
    optionHint: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    note: {
        ...typography.body,
        color: colors.text,
        minHeight: 72,
        padding: spacing.m,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        textAlignVertical: 'top',
    },
    disclaimer: { ...typography.caption, color: colors.textSecondary, marginVertical: spacing.l },
    disabled: { opacity: 0.4 },
    remove: { alignSelf: 'center', marginTop: spacing.l },
    removeText: { ...typography.bodyBold, color: colors.error },
});
