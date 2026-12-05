import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppScreen } from '../../src/components/AppScreen';
import { Card } from '../../src/components/common/Card';
import { HoldButton } from '../../src/components/common/HoldButton';
import { Input } from '../../src/components/common/Input';
import { resetDatabase } from '../../src/db/reset';
import { AnalyticsService } from '../../src/services/analyticsService';
import { useProgramStore } from '../../src/store/programStore';
import { useTimerStore } from '../../src/store/timerStore';
import { AthleteStats } from '../../src/store/types';
import { useUserStore } from '../../src/store/userStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { formatDecimal, parseDecimal, parseWholeNumber } from '../../src/utils/number';
import {
    cmToDisplay,
    displayToCm,
    displayToKg,
    formatHeight,
    formatWeight,
    heightUnit,
    kgToDisplay,
    Units,
    weightUnit,
} from '../../src/utils/units';

type Field = 'name' | 'age' | 'height' | 'weight' | 'bodyFat';
type Form = Record<Field, string>;

const TREND_POINTS = 8;

function toForm(profile: AthleteStats): Form {
    return {
        name: profile.name,
        age: String(profile.age),
        height: formatHeight(profile.height, profile.units),
        weight: formatWeight(profile.weight, profile.units),
        bodyFat: formatDecimal(profile.bodyFat),
    };
}

/** Turns what was typed into a profile change, or null when it is not a sensible value. */
function parseField(field: Field, text: string, units: Units): Partial<AthleteStats> | null {
    if (field === 'name') {
        const name = text.trim();
        return name ? { name } : null;
    }

    if (field === 'age') {
        const age = parseWholeNumber(text);
        return age !== null && age >= 10 && age <= 100 ? { age } : null;
    }

    const value = parseDecimal(text);
    if (value === null) return null;

    if (field === 'height') {
        const height = displayToCm(value, units);
        return height >= 100 && height <= 250 ? { height } : null;
    }
    if (field === 'weight') {
        const weight = displayToKg(value, units);
        return weight >= 30 && weight <= 300 ? { weight } : null;
    }
    return value <= 70 ? { bodyFat: value } : null;
}

interface TrendCardProps {
    label: string;
    unit: string;
    color: string;
    /** Oldest first. */
    points: { date: string; value: number }[];
}

const TrendCard = ({ label, unit, color, points }: TrendCardProps) => {
    const recent = points.slice(-TREND_POINTS);
    const values = recent.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const change = AnalyticsService.getChange(points);

    return (
        <View style={styles.trendCard}>
            <Text style={styles.trendLabel}>{label}</Text>
            {recent.length < 2 ? (
                <Text style={styles.trendEmpty}>Update it on different days to see a trend.</Text>
            ) : (
                <View style={styles.chart}>
                    {recent.map((point) => (
                        <View
                            key={point.date}
                            style={[
                                styles.bar,
                                // Bars span 25–100% so the lowest value is still visible.
                                { height: `${25 + 75 * (max === min ? 1 : (point.value - min) / (max - min))}%`, backgroundColor: color },
                            ]}
                        />
                    ))}
                </View>
            )}
            <Text style={styles.trendValue}>
                {recent.length > 0 ? `${formatDecimal(values[values.length - 1])} ${unit}` : '—'}
                {change && (
                    <Text style={styles.trendChange}>
                        {`  ${change.delta > 0 ? '+' : ''}${formatDecimal(change.delta)} in 30d`}
                    </Text>
                )}
            </Text>
        </View>
    );
};

export default function ProfileScreen() {
    const router = useRouter();
    const profile = useUserStore((state) => state.profile);
    const history = useUserStore((state) => state.history);
    const updateProfile = useUserStore((state) => state.updateProfile);

    // Text is edited locally and saved when a field loses focus, so partial
    // input such as "72." is never parsed, and never reaches the database.
    const [form, setForm] = useState(() => toForm(profile));
    const [invalidField, setInvalidField] = useState<Field | null>(null);

    // Follow the stored profile: after a save, a unit switch or a reset.
    useEffect(() => {
        setForm(toForm(profile));
    }, [profile]);

    const setField = (field: Field, text: string) => {
        setForm((current) => ({ ...current, [field]: text }));
        if (invalidField === field) setInvalidField(null);
    };

    const commitField = (field: Field) => {
        // Untouched text must not be saved back: in imperial units it is a
        // rounded conversion, and re-saving it would nudge the stored value.
        if (form[field] === toForm(profile)[field]) {
            setInvalidField((current) => (current === field ? null : current));
            return;
        }

        const changes = parseField(field, form[field], profile.units);
        if (!changes) {
            setInvalidField(field);
            return;
        }
        setInvalidField(null);
        updateProfile(changes);
    };

    const discardField = (field: Field) => {
        setForm((current) => ({ ...current, [field]: toForm(profile)[field] }));
        setInvalidField(null);
    };

    const fieldProps = (field: Field) => ({
        value: form[field],
        onChangeText: (text: string) => setField(field, text),
        onEndEditing: () => commitField(field),
        style: invalidField === field ? styles.inputInvalid : undefined,
    });

    const confirmReset = () => {
        Alert.alert(
            'Erase all data?',
            'Your plan, every logged workout, your records and your profile will be deleted. This cannot be undone.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Erase Everything',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await resetDatabase();
                        } catch (e) {
                            console.error('Failed to reset database', e);
                            Alert.alert('Reset Failed', 'Nothing was deleted. Please try again.');
                            return;
                        }

                        useWorkoutDraftStore.getState().clearDraft();
                        useTimerStore.getState().stop();
                        useProgramStore.getState().reset();
                        useUserStore.getState().reset();
                        router.navigate('/');
                    },
                },
            ]
        );
    };

    const units = profile.units;
    const bodyComp = AnalyticsService.getBodyCompTrends(history);
    const weightPoints = bodyComp.map((entry) => ({ date: entry.date, value: kgToDisplay(entry.weight, units) }));
    const leanPoints = bodyComp.map((entry) => ({ date: entry.date, value: kgToDisplay(entry.leanMass, units) }));
    const bodyFatPoints = bodyComp.map((entry) => ({ date: entry.date, value: entry.bodyFat }));

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Text style={styles.title}>Athlete Profile</Text>

            <Card>
                <Text style={styles.sectionTitle}>Stats</Text>
                <Input label="Name" autoCapitalize="words" maxLength={30} {...fieldProps('name')} />
                <View style={styles.row}>
                    <View style={{ flex: 1, marginRight: spacing.s }}>
                        <Input label="Age" keyboardType="number-pad" {...fieldProps('age')} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.s }}>
                        <Input label="Height" suffix={heightUnit(units)} keyboardType="decimal-pad" {...fieldProps('height')} />
                    </View>
                </View>
                <View style={styles.row}>
                    <View style={{ flex: 1, marginRight: spacing.s }}>
                        <Input label="Weight" suffix={weightUnit(units)} keyboardType="decimal-pad" {...fieldProps('weight')} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.s }}>
                        <Input label="Body Fat" suffix="%" keyboardType="decimal-pad" {...fieldProps('bodyFat')} />
                    </View>
                </View>
                {invalidField && (
                    <View style={styles.invalidRow}>
                        <Text style={styles.invalidText}>That value does not look right, so it was not saved.</Text>
                        <Text style={styles.invalidAction} onPress={() => discardField(invalidField)}>Undo</Text>
                    </View>
                )}
            </Card>

            <Text style={styles.sectionTitle}>Trends</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.trendScroll}>
                <TrendCard label="Weight" unit={weightUnit(units)} color={colors.secondary} points={weightPoints} />
                <TrendCard label="Body Fat" unit="%" color={colors.warning} points={bodyFatPoints} />
                <TrendCard label="Lean Mass" unit={weightUnit(units)} color={colors.primary} points={leanPoints} />
            </ScrollView>

            <Card style={{ marginTop: spacing.l }}>
                <View style={styles.settingRow}>
                    <Text style={styles.settingText}>Use Metric Units</Text>
                    <Switch
                        value={units === 'metric'}
                        onValueChange={(metric) => updateProfile({ units: metric ? 'metric' : 'imperial' })}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                    />
                </View>
                <Text style={styles.settingHint}>
                    {`Weights are shown in ${weightUnit(units)} and height in ${heightUnit(units)} (${formatDecimal(cmToDisplay(profile.height, units))} ${heightUnit(units)}).`}
                </Text>
            </Card>

            {/* Held, then confirmed: a stray tap while scrolling cannot reach the dialog. */}
            <HoldButton
                title="Hold to Reset Database"
                style={{ marginTop: spacing.xl }}
                onConfirm={confirmReset}
                testID="reset-database-button"
            />
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    title: { ...typography.h1, color: colors.primary, marginBottom: spacing.l },
    sectionTitle: { ...typography.h3, marginBottom: spacing.m, marginTop: spacing.s },
    row: { flexDirection: 'row' },
    inputInvalid: { color: colors.error },
    invalidRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
    invalidText: { ...typography.caption, color: colors.error, flex: 1 },
    invalidAction: { ...typography.caption, color: colors.text, fontWeight: '700', padding: spacing.xs },
    trendScroll: { marginHorizontal: -spacing.m, paddingHorizontal: spacing.m },
    trendCard: {
        backgroundColor: colors.surface,
        padding: spacing.m,
        borderRadius: borderRadius.l,
        width: 180,
        height: 150,
        marginRight: spacing.m,
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: colors.border,
    },
    trendLabel: { ...typography.body, color: colors.textSecondary },
    trendEmpty: { ...typography.caption, color: colors.textDim },
    chart: { flexDirection: 'row', alignItems: 'flex-end', height: 50, gap: spacing.xs },
    bar: { flex: 1, maxWidth: 14, borderRadius: 4 },
    trendValue: { ...typography.bodyBold, color: colors.text },
    trendChange: { ...typography.caption, color: colors.textSecondary },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    settingText: { ...typography.body, color: colors.text },
    settingHint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
});
