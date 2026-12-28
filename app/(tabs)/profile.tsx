import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { isAvailable } from 'shared-health-contract';
import { AppScreen } from '../../src/components/AppScreen';
import { Card } from '../../src/components/common/Card';
import { HoldButton } from '../../src/components/common/HoldButton';
import { Input } from '../../src/components/common/Input';
import { UpdateSettings } from '../../src/components/UpdateNotice';
import { resetDatabase } from '../../src/db/reset';
import { useBlurOnBackground } from '../../src/hooks/useBlurOnBackground';
import { LANGUAGES } from '../../src/i18n';
import { useT } from '../../src/i18n/useT';
import { AnalyticsService } from '../../src/services/analyticsService';
import { openHealthConnectSettings, hasHealthConnect } from '../../src/services/healthConnect';
import { turnOffBodySharing, turnOnBodySharing } from '../../src/services/bodySharingService';
import { requestSessionCheckPermission } from '../../src/services/sessionCheckService';
import { useBackupStore } from '../../src/store/backupStore';
import { showDialog } from '../../src/store/dialogStore';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { useProgramStore } from '../../src/store/programStore';
import { useSharedBodyStore } from '../../src/store/sharedBodyStore';
import { useTimerStore } from '../../src/store/timerStore';
import { AthleteStats } from '../../src/store/types';
import { useUserStore } from '../../src/store/userStore';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { formatClock, hasStartTime, reminderTimes } from '../../src/training/gymReminders';
import { MEASURE_EVERY_DAYS } from '../../src/training/measurementReminder';
import { daysBetween, lastMeasuredDay } from '../../src/training/measurements';
import { WARMUP_EFFORTS } from '../../src/training/trainingDays';
import { formatDayMonth, toLocalDayKey } from '../../src/utils/date';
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
    const { t } = useT();
    const recent = points.slice(-TREND_POINTS);
    const values = recent.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const change = AnalyticsService.getChange(points);

    return (
        <View style={styles.trendCard}>
            <Text style={styles.trendLabel}>{label}</Text>
            {recent.length < 2 ? (
                <Text style={styles.trendEmpty}>{t('profile.trendEmpty')}</Text>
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
                        {`  ${t('profile.change30d', { delta: `${change.delta > 0 ? '+' : ''}${formatDecimal(change.delta)}` })}`}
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
    const language = useSettingsStore((state) => state.language);
    const setLanguage = useSettingsStore((state) => state.setLanguage);
    const shareTraining = useSettingsStore((state) => state.shareTraining);
    const setShareTraining = useSettingsStore((state) => state.setShareTraining);
    const shareBody = useSettingsStore((state) => state.shareBody);
    const bodyNeedsPermission = useSharedBodyStore((state) => state.needsPermission);
    const warmupEffort = useSettingsStore((state) => state.warmupEffort);
    const setWarmupEffort = useSettingsStore((state) => state.setWarmupEffort);
    const sessionCheck = useSettingsStore((state) => state.sessionCheck);
    const setSessionCheck = useSettingsStore((state) => state.setSessionCheck);
    const gymSchedule = useGymScheduleStore();
    const gymTimes = reminderTimes(gymSchedule);
    const backupAuto = useBackupStore((state) => state.autoEnabled);
    const lastAutoBackup = useBackupStore((state) => state.lastAutoAt);
    const measurements = useMeasurementStore((state) => state.entries);
    const lastMeasured = lastMeasuredDay(measurements);
    const measureDue = lastMeasured !== null && daysBetween(lastMeasured, toLocalDayKey(new Date())) >= MEASURE_EVERY_DAYS;
    const { t } = useT();
    useBlurOnBackground();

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
        showDialog(
            t('profile.reset.title'),
            t('profile.reset.message'),
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('profile.reset.confirm'),
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await resetDatabase();
                        } catch (e) {
                            console.error('Failed to reset database', e);
                            showDialog(t('profile.reset.failedTitle'), t('profile.reset.failed'), undefined, { tone: 'warning' });
                            return;
                        }

                        useWorkoutDraftStore.getState().clearDraft();
                        useTimerStore.getState().stop();
                        useProgramStore.getState().reset();
                        useUserStore.getState().reset();
                        useMeasurementStore.getState().reset();
                        router.navigate('/');
                    },
                },
            ]
        );
    };

    const startSharingBody = async () => {
        try {
            const result = await turnOnBodySharing();
            if (result === 'on') return;
            showDialog(
                t('profile.body.title'),
                t(`profile.body.${result}`),
                result === 'denied'
                    ? [
                        { text: t('common.cancel'), style: 'cancel' },
                        { text: t('profile.body.open'), onPress: openHealthConnectSettings },
                    ]
                    : undefined,
                { tone: 'warning' }
            );
        } catch (e) {
            console.error('Failed to turn on Health Connect', e);
            showDialog(t('profile.body.title'), t('profile.body.unavailable'), undefined, { tone: 'warning' });
        }
    };

    const changeSessionCheck = (on: boolean) => {
        setSessionCheck(on);
        // Without permission it still asks inside the app, so the switch stays on.
        if (on) requestSessionCheckPermission().catch((e) => console.error('Failed to ask for notifications', e));
    };

    const units = profile.units;
    const bodyComp = AnalyticsService.getBodyCompTrends(history);
    const weightPoints = bodyComp.map((entry) => ({ date: entry.date, value: kgToDisplay(entry.weight, units) }));
    // Without the body fat of that day there is no lean mass either.
    const withBodyFat = bodyComp.filter((entry) => entry.bodyFat > 0);
    const leanPoints = withBodyFat.map((entry) => ({ date: entry.date, value: kgToDisplay(entry.leanMass, units) }));
    const bodyFatPoints = withBodyFat.map((entry) => ({ date: entry.date, value: entry.bodyFat }));

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Text style={styles.title}>{t('profile.title')}</Text>

            <Card>
                <Text style={styles.sectionTitle}>{t('profile.stats')}</Text>
                <Input label={t('profile.name')} autoCapitalize="words" maxLength={30} {...fieldProps('name')} />
                <View style={styles.row}>
                    <View style={{ flex: 1, marginRight: spacing.s }}>
                        <Input label={t('profile.age')} keyboardType="number-pad" {...fieldProps('age')} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.s }}>
                        <Input label={t('profile.height')} suffix={heightUnit(units)} keyboardType="decimal-pad" {...fieldProps('height')} />
                    </View>
                </View>
                <View style={styles.row}>
                    <View style={{ flex: 1, marginRight: spacing.s }}>
                        <Input label={t('profile.weight')} suffix={weightUnit(units)} keyboardType="decimal-pad" {...fieldProps('weight')} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.s }}>
                        <Input label={t('profile.bodyFat')} suffix="%" keyboardType="decimal-pad" {...fieldProps('bodyFat')} />
                    </View>
                </View>
                <View style={styles.settingRow}>
                    <View style={styles.linkText}>
                        <Text style={styles.settingText}>{t('profile.sex')}</Text>
                        <Text style={styles.linkHint}>{t('profile.sex.hint')}</Text>
                    </View>
                    <View style={styles.languageOptions} accessibilityRole="radiogroup">
                        {(['male', 'female'] as const).map((sex) => {
                            const selected = profile.sex === sex;
                            return (
                                <Pressable
                                    key={sex}
                                    // Tapping it again takes the answer back.
                                    onPress={() => updateProfile({ sex: selected ? null : sex })}
                                    style={[styles.languageChip, selected && styles.languageChipSelected]}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                    hitSlop={4}
                                    testID={`profile-sex-${sex}`}
                                >
                                    <Text style={[styles.languageText, selected && styles.languageTextSelected]}>
                                        {t(`profile.sex.${sex}`)}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>
                {invalidField && (
                    <View style={styles.invalidRow}>
                        <Text style={styles.invalidText}>{t('profile.invalid')}</Text>
                        <Text style={styles.invalidAction} onPress={() => discardField(invalidField)}>{t('common.undo')}</Text>
                    </View>
                )}
            </Card>

            <Text style={styles.sectionTitle}>{t('profile.trends')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.trendScroll}>
                <TrendCard label={t('profile.weight')} unit={weightUnit(units)} color={colors.secondary} points={weightPoints} />
                <TrendCard label={t('profile.bodyFat')} unit="%" color={colors.warning} points={bodyFatPoints} />
                <TrendCard label={t('profile.leanMass')} unit={weightUnit(units)} color={colors.primary} points={leanPoints} />
            </ScrollView>

            <Pressable
                onPress={() => router.push('/measurements')}
                accessibilityRole="button"
                testID="profile-measurements"
                style={{ marginTop: spacing.l }}
            >
                <Card style={styles.linkCard}>
                    <Ionicons name="resize-outline" size={22} color={colors.primary} />
                    <View style={styles.linkText}>
                        <Text style={styles.settingText}>{t('profile.measure')}</Text>
                        <Text style={styles.linkHint}>
                            {lastMeasured
                                ? t(measureDue ? 'profile.measure.due' : 'profile.measure.last', { date: formatDayMonth(lastMeasured) })
                                : t('profile.measure.hint')}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Card>
            </Pressable>

            <Pressable
                onPress={() => router.push('/discomfort/history')}
                accessibilityRole="button"
                testID="profile-discomfort"
            >
                <Card style={styles.linkCard}>
                    <Ionicons name="body-outline" size={22} color={colors.secondary} />
                    <View style={styles.linkText}>
                        <Text style={styles.settingText}>{t('profile.discomfort')}</Text>
                        <Text style={styles.linkHint}>{t('profile.discomfort.hint')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Card>
            </Pressable>

            <Pressable
                onPress={() => router.push('/gym-schedule')}
                accessibilityRole="button"
                testID="profile-gym"
            >
                <Card style={styles.linkCard}>
                    <Ionicons name="alarm-outline" size={22} color={colors.primary} />
                    <View style={styles.linkText}>
                        <Text style={styles.settingText}>{t('profile.gym')}</Text>
                        <Text style={styles.linkHint}>
                            {!gymSchedule.enabled
                                ? t('profile.gym.hint')
                                : hasStartTime(gymSchedule)
                                    ? t('profile.gym.hintOn', {
                                        prepare: formatClock(gymTimes.prepare),
                                        leave: formatClock(gymTimes.leave),
                                    })
                                    : t('profile.gym.noStart')}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Card>
            </Pressable>

            <Pressable
                onPress={() => router.push('/backup')}
                accessibilityRole="button"
                testID="profile-backup"
            >
                <Card style={styles.linkCard}>
                    <Ionicons name="cloud-download-outline" size={22} color={colors.secondary} />
                    <View style={styles.linkText}>
                        <Text style={styles.settingText}>{t('profile.backup')}</Text>
                        <Text style={styles.linkHint}>
                            {backupAuto && lastAutoBackup
                                ? t('profile.backup.hintOn', { date: formatDayMonth(toLocalDayKey(new Date(lastAutoBackup))) })
                                : t('profile.backup.hint')}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                </Card>
            </Pressable>

            <Card>
                <View style={styles.settingRow}>
                    <Text style={[styles.settingText, styles.linkText]}>{t('profile.check')}</Text>
                    <Switch
                        value={sessionCheck}
                        onValueChange={changeSessionCheck}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                        accessibilityLabel={t('profile.check')}
                        testID="profile-session-check"
                    />
                </View>
                <Text style={styles.settingHint}>{t('profile.check.hint')}</Text>
            </Card>

            {/* Both cards, only on builds with their library: not in Expo Go. */}
            {hasHealthConnect() && (
                <Card>
                    <View style={styles.settingRow}>
                        <Text style={[styles.settingText, styles.linkText]}>{t('profile.body.title')}</Text>
                        <Switch
                            value={shareBody}
                            onValueChange={(on) => (on ? startSharingBody() : turnOffBodySharing())}
                            trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                            accessibilityLabel={t('profile.body.title')}
                            testID="profile-share-body"
                        />
                    </View>
                    <Text style={styles.settingHint}>{t('profile.body.hint')}</Text>
                    {shareBody && bodyNeedsPermission && (
                        <View style={styles.invalidRow}>
                            <Text style={styles.invalidText}>{t('profile.body.needsPermission')}</Text>
                            <Text style={styles.invalidAction} onPress={startSharingBody} testID="profile-body-allow">
                                {t('profile.body.allow')}
                            </Text>
                        </View>
                    )}
                </Card>
            )}
            {isAvailable() && (
                <Card>
                    <View style={styles.settingRow}>
                        <Text style={[styles.settingText, styles.linkText]}>{t('profile.share')}</Text>
                        <Switch
                            value={shareTraining}
                            onValueChange={setShareTraining}
                            trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                            accessibilityLabel={t('profile.share')}
                            testID="profile-share-training"
                        />
                    </View>
                    <Text style={styles.settingHint}>{t('profile.share.hint')}</Text>
                    {shareTraining && !(gymSchedule.enabled && gymSchedule.weekdays.length > 0) && (
                        <Text style={styles.settingHint}>{t('profile.share.noSchedule')}</Text>
                    )}
                    {shareTraining && (
                        <>
                            <View style={styles.settingDivider} />
                            <Text style={styles.settingText}>{t('profile.warmup')}</Text>
                            <View style={[styles.languageOptions, styles.chipsBelow]} accessibilityRole="radiogroup">
                                {WARMUP_EFFORTS.map((effort) => {
                                    const selected = effort === warmupEffort;
                                    return (
                                        <Pressable
                                            key={effort}
                                            onPress={() => setWarmupEffort(effort)}
                                            style={[styles.languageChip, selected && styles.languageChipSelected]}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected }}
                                            hitSlop={4}
                                            testID={`profile-warmup-${effort}`}
                                        >
                                            <Text style={[styles.languageText, selected && styles.languageTextSelected]}>
                                                {t(`profile.warmup.${effort}`)}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                            <Text style={styles.settingHint}>{t(`profile.warmup.${warmupEffort}Hint`)}</Text>
                        </>
                    )}
                </Card>
            )}

            <Card>
                <View style={styles.settingRow}>
                    <Text style={styles.settingText}>{t('profile.language')}</Text>
                    <View style={styles.languageOptions} accessibilityRole="radiogroup">
                        {LANGUAGES.map((option) => {
                            const selected = option.value === language;
                            return (
                                <Pressable
                                    key={option.value}
                                    onPress={() => setLanguage(option.value)}
                                    style={[styles.languageChip, selected && styles.languageChipSelected]}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                    hitSlop={4}
                                >
                                    <Text style={[styles.languageText, selected && styles.languageTextSelected]}>
                                        {option.label}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>
                <View style={styles.settingDivider} />
                <View style={styles.settingRow}>
                    <Text style={styles.settingText}>{t('profile.metric')}</Text>
                    <Switch
                        value={units === 'metric'}
                        onValueChange={(metric) => updateProfile({ units: metric ? 'metric' : 'imperial' })}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                    />
                </View>
                <Text style={styles.settingHint}>
                    {t('profile.unitsHint', {
                        weightUnit: weightUnit(units),
                        heightUnit: heightUnit(units),
                        height: formatDecimal(cmToDisplay(profile.height, units)),
                    })}
                </Text>
            </Card>

            <UpdateSettings />

            {/* Held, then confirmed: a stray tap while scrolling cannot reach the dialog. */}
            <HoldButton
                title={t('profile.reset.hold')}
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
    invalidText: { ...typography.alert, color: colors.error, flex: 1 },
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
    linkCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
    linkText: { flex: 1 },
    linkHint: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    settingText: { ...typography.body, color: colors.text },
    settingHint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
    settingDivider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.m },
    languageOptions: { flexDirection: 'row', gap: spacing.s },
    chipsBelow: { marginTop: spacing.s },
    languageChip: {
        paddingHorizontal: spacing.m,
        paddingVertical: spacing.xs,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    languageChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    languageText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
    languageTextSelected: { color: colors.background },
});
