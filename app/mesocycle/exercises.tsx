import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { Input } from '../../src/components/common/Input';
import { ExerciseIllustration } from '../../src/components/ExerciseIllustration';
import { exercises } from '../../src/data/exercises';
import { useSelectionStore } from '../../src/store/selectionStore';
import { localizeDescription, localizeExerciseName, localizeTerm } from '../../src/i18n/content';
import { useT } from '../../src/i18n/useT';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';

const FILTERS = ['All', 'Upper', 'Lower', 'Push', 'Pull', 'Legs', 'Full Body', 'Cardio', 'Holds'];

export default function ExerciseSelection() {
    const router = useRouter();
    const { t, language } = useT();
    const params = useLocalSearchParams<{ splitStrategy?: string; focus?: string; sessionsPerWeek?: string }>();
    const {
        selectedExerciseIds,
        selectionOrigin,
        autoKey,
        hasManualEdits,
        toggleExercise,
        markSelectionManual,
        applyRecommendedDefaults,
        clearSelection,
    } = useSelectionStore();
    const [search, setSearch] = useState('');
    const [activeFilter, setActiveFilter] = useState('All');

    const recommendationParams = useMemo(() => {
        const splitStrategy = Array.isArray(params.splitStrategy) ? params.splitStrategy[0] : params.splitStrategy;
        const focus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
        const sessionsPerWeekParam = Array.isArray(params.sessionsPerWeek) ? params.sessionsPerWeek[0] : params.sessionsPerWeek;

        return {
            splitStrategy: splitStrategy ?? 'Full Body',
            focus,
            sessionsPerWeek: sessionsPerWeekParam ? Number(sessionsPerWeekParam) : undefined,
        };
    }, [params.focus, params.sessionsPerWeek, params.splitStrategy]);

    useEffect(() => {
        const nextAutoKey = `${recommendationParams.splitStrategy}|${recommendationParams.focus ?? ''}|${recommendationParams.sessionsPerWeek ?? ''}`;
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
    ]);

    const query = search.trim().toLowerCase();
    const filteredExercises = exercises.filter((ex) => {
        // Either name finds it: the one on screen, or the English one.
        const matchesSearch = ex.name.toLowerCase().includes(query)
            || localizeExerciseName(ex.name, language).toLowerCase().includes(query);
        const matchesFilter =
            activeFilter === 'All' ||
            (activeFilter === 'Holds' && ex.hold !== undefined) ||
            ex.group === activeFilter ||
            ex.pattern === activeFilter ||
            (activeFilter === 'Legs' && ex.group === 'Lower'); // Simple mapping

        return matchesSearch && matchesFilter;
    });

    const handleSave = () => {
        router.back();
    };

    return (
        <AppScreen scroll={false} style={styles.container}>
            <Stack.Screen
                options={{
                    title: t('meso.selectExercises'),
                    headerStyle: { backgroundColor: colors.background },
                    headerTintColor: colors.text,
                }}
            />

            <View style={styles.header}>
                <Input
                    label={t('exercises.search')}
                    placeholder={t('exercises.searchPlaceholder')}
                    value={search}
                    onChangeText={setSearch}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
                    {FILTERS.map((filter) => (
                        <Pressable
                            key={filter}
                            style={[
                                styles.chip,
                                activeFilter === filter ? styles.chipActive : null,
                            ]}
                            onPress={() => setActiveFilter(filter)}
                        >
                            <Text
                                style={[
                                    styles.chipText,
                                    activeFilter === filter ? styles.chipTextActive : null,
                                ]}
                            >
                                {filter === 'All'
                                    ? t('exercises.all')
                                    : filter === 'Holds' ? t('exercises.holds') : localizeTerm(filter, language)}
                            </Text>
                        </Pressable>
                    ))}
                </ScrollView>
            </View>

            <FlatList
                data={filteredExercises}
                style={{ flex: 1 }}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.listContent}
                renderItem={({ item }) => {
                    const isSelected = selectedExerciseIds.includes(item.id);
                    return (
                        <Pressable onPress={() => { markSelectionManual(); toggleExercise(item.id); }}>
                            <Card style={[styles.card, isSelected ? styles.cardSelected : null]}>
                                <View style={styles.cardRow}>
                                    <ExerciseIllustration
                                        exerciseId={item.id}
                                        group={item.group}
                                        pattern={item.pattern}
                                        size={48}
                                    />
                                    <View style={styles.cardContent}>
                                        <View style={styles.cardHeader}>
                                            <Text style={styles.exerciseName}>{localizeExerciseName(item.name, language)}</Text>
                                            {isSelected && <View style={styles.checkBadge} />}
                                        </View>
                                        <Text style={styles.description}>{localizeDescription(item.description, language)}</Text>
                                        <View style={styles.tags}>
                                            <Text style={styles.tag}>{localizeTerm(item.group, language)}</Text>
                                            <Text style={styles.tagSeparator}>•</Text>
                                            <Text style={styles.tag}>{localizeTerm(item.equipment, language)}</Text>
                                            {item.hold && (
                                                <>
                                                    <Text style={styles.tagSeparator}>•</Text>
                                                    <Text style={styles.tag}>
                                                        {t(item.hold.evidence === 'studied' ? 'exercises.tag.hold' : 'exercises.tag.extrapolated')}
                                                    </Text>
                                                </>
                                            )}
                                        </View>
                                    </View>
                                </View>
                            </Card>
                        </Pressable>
                    );
                }}
            />

            <View style={styles.footer}>
                <View style={styles.footerInfo}>
                    <Text style={styles.footerText}>{t('exercises.selected', { n: selectedExerciseIds.length })}</Text>
                    <View style={styles.footerActions}>
                        <Pressable onPress={() => applyRecommendedDefaults(recommendationParams)}>
                            <Text style={styles.resetText}>{t('exercises.reset')}</Text>
                        </Pressable>
                        <Pressable onPress={clearSelection}>
                            <Text style={styles.clearText}>{t('exercises.clear')}</Text>
                        </Pressable>
                    </View>
                </View>
                <Button title={t('exercises.save')} onPress={handleSave} />
            </View>
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { padding: spacing.m, paddingBottom: 0 },
    filterScroll: { marginVertical: spacing.s },
    chip: {
        paddingHorizontal: spacing.m,
        paddingVertical: spacing.s,
        borderRadius: borderRadius.round,
        backgroundColor: colors.surface,
        marginRight: spacing.s,
        borderWidth: 1,
        borderColor: colors.border,
    },
    chipActive: {
        backgroundColor: colors.primary,
        borderColor: colors.primary,
    },
    chipText: {
        ...typography.caption,
        color: colors.textSecondary,
        fontWeight: '600',
    },
    chipTextActive: {
        color: colors.background,
    },
    listContent: { padding: spacing.m },
    card: {
        borderWidth: 1,
        borderColor: colors.border,
    },
    cardSelected: {
        borderColor: colors.primary,
        backgroundColor: colors.surfaceHighlight, // Subtle highlight
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.xs,
    },
    cardRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
    },
    cardContent: {
        flex: 1,
    },
    exerciseName: {
        ...typography.bodyBold,
        fontSize: 18,
    },
    checkBadge: {
        width: 12,
        height: 12,
        borderRadius: 6,
        backgroundColor: colors.primary,
    },
    description: {
        ...typography.caption,
        fontSize: 14,
        marginBottom: spacing.s,
        color: colors.textSecondary,
    },
    tags: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    tag: {
        ...typography.caption,
        color: colors.textDim,
    },
    tagSeparator: {
        marginHorizontal: spacing.xs,
        color: colors.textDim,
    },
    footer: {
        padding: spacing.m,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        backgroundColor: colors.surface,
    },
    footerInfo: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.m
    },
    footerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
    },
    footerText: {
        ...typography.bodyBold
    },
    resetText: {
        ...typography.caption,
        color: colors.primary,
        fontWeight: '600',
    },
    clearText: {
        ...typography.body,
        color: colors.error,
        fontSize: 14
    }
});
