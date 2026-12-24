import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { Input } from '../../src/components/common/Input';
import { useBlurOnBackground } from '../../src/hooks/useBlurOnBackground';
import { shortDay } from '../../src/i18n/measurements';
import { useT } from '../../src/i18n/useT';
import { showDialog } from '../../src/store/dialogStore';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { useUserStore } from '../../src/store/userStore';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import {
    MEASUREMENT_SITES,
    MeasurementPlace,
    MeasurementSite,
    MeasurementSiteId,
    pointsOf,
} from '../../src/training/measurements';
import { parseLocalDay, toLocalDayKey } from '../../src/utils/date';
import { formatDecimal, parseDecimal } from '../../src/utils/number';
import { cmToDisplay, displayToCm, formatHeight, heightUnit } from '../../src/utils/units';

type Typed = Partial<Record<MeasurementPlace, string>>;

/** Everything measured on one day, today unless another is picked. Emptying a box deletes its value. */
export default function LogMeasurementsScreen() {
    const router = useRouter();
    const navigation = useNavigation();
    const params = useLocalSearchParams<{ date?: string }>();
    const { t, language } = useT();
    const entries = useMeasurementStore((state) => state.entries);
    const saveDay = useMeasurementStore((state) => state.saveDay);
    const units = useUserStore((state) => state.profile.units);
    const unit = heightUnit(units);
    useBlurOnBackground();

    const today = toLocalDayKey(new Date());
    const [date, setDate] = useState(params.date ?? today);
    // Only what was changed: the rest keeps showing, and keeps, what is stored for the day.
    const [typed, setTyped] = useState<Typed>({});
    const [guide, setGuide] = useState<MeasurementSiteId | null>(null);
    // Boxes already left: only these are judged, so a half-typed number is not.
    const [finished, setFinished] = useState<MeasurementPlace[]>([]);
    const [refused, setRefused] = useState(false);
    const focused = useRef<MeasurementPlace | null>(null);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    const storedText = (place: MeasurementPlace) => {
        const entry = entries.find((item) => item.date === date && item.place === place);
        return entry ? formatHeight(entry.valueCm, units) : '';
    };
    const textOf = (place: MeasurementPlace) => typed[place] ?? storedText(place);
    /** The last value before this day, as a guide. */
    const previousText = (place: MeasurementPlace) => {
        const before = pointsOf(entries, place).filter((point) => point.date < date);
        return before.length > 0 ? formatHeight(before[before.length - 1].value, units) : '';
    };

    // An untouched value must not be saved back: in inches it is a rounded conversion.
    const changed = MEASUREMENT_SITES.flatMap((site) =>
        site.places
            .filter(({ place }) => typed[place] !== undefined && typed[place]?.trim() !== storedText(place))
            .map(({ place }) => ({ site, place, text: typed[place]?.trim() ?? '' }))
    );

    const finish = (place: MeasurementPlace) =>
        setFinished((current) => (current.includes(place) ? current : [...current, place]));

    // Closing the keyboard on Android keeps the box focused, so no blur tells.
    useEffect(() => {
        const hidden = Keyboard.addListener('keyboardDidHide', () => {
            if (focused.current) finish(focused.current);
        });
        return () => hidden.remove();
    }, []);

    /** What an edited box would store: null when emptied, undefined when it makes no sense. */
    const toCm = (site: MeasurementSite, text: string) => {
        if (text === '') return null;
        const value = parseDecimal(text);
        const cm = value === null ? null : displayToCm(value, units);
        return cm === null || cm < site.range.min || cm > site.range.max ? undefined : cm;
    };
    const wrong = changed.filter(({ site, text }) => toCm(site, text) === undefined);
    const flagged = wrong.filter(({ place }) => finished.includes(place));

    usePreventRemove(changed.length > 0 && !saved, ({ data }) => {
        showDialog(t('measure.log.leave.title'), t('measure.log.leave.message'), [
            { text: t('common.keepGoing'), style: 'cancel' },
            { text: t('measure.log.leave.confirm'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
        ]);
    });

    // Leaves once the guard above has seen that there is nothing left to lose.
    useEffect(() => {
        if (saved) router.back();
    }, [saved, router]);

    const shiftDay = (days: number) => {
        const current = parseLocalDay(date);
        setDate(toLocalDayKey(new Date(current.getFullYear(), current.getMonth(), current.getDate() + days)));
        setRefused(false);
    };

    const save = async () => {
        if (wrong.length > 0) {
            setFinished(wrong.map(({ place }) => place));
            setRefused(true);
            return;
        }
        const values: Partial<Record<MeasurementPlace, number | null>> = {};
        for (const { site, place, text } of changed) values[place] = toCm(site, text);

        setSaving(true);
        try {
            await saveDay(date, values);
            setSaved(true);
        } catch (e) {
            console.error('Failed to save the measurements', e);
            showDialog(t('measure.log.failed'), t('common.nothingSaved'), undefined, { tone: 'warning' });
        } finally {
            setSaving(false);
        }
    };

    const invalidText = (site: MeasurementSite) => t('measure.log.invalid', {
        site: t(`measure.site.${site.id}`),
        min: formatDecimal(cmToDisplay(site.range.min, units)),
        max: formatDecimal(cmToDisplay(site.range.max, units)),
        unit,
    });

    return (
        <AppScreen contentContainerStyle={styles.scroll} avoidKeyboard>
            <Stack.Screen options={{ title: t('measure.log.title') }} />

            <Card style={styles.dateCard}>
                <Text style={styles.name}>{t('measure.log.date')}</Text>
                <View style={styles.dateStepper}>
                    <Pressable
                        onPress={() => shiftDay(-1)}
                        style={styles.stepButton}
                        accessibilityRole="button"
                        accessibilityLabel={t('measure.log.previousDay')}
                        hitSlop={6}
                        testID="measure-previous-day"
                    >
                        <Ionicons name="chevron-back" size={20} color={colors.text} />
                    </Pressable>
                    <Text style={styles.date} testID="measure-date">
                        {date === today ? t('measure.log.today') : shortDay(date, language)}
                    </Text>
                    <Pressable
                        onPress={() => shiftDay(1)}
                        disabled={date >= today}
                        style={[styles.stepButton, date >= today && styles.stepDisabled]}
                        accessibilityRole="button"
                        accessibilityLabel={t('measure.log.nextDay')}
                        hitSlop={6}
                        testID="measure-next-day"
                    >
                        <Ionicons name="chevron-forward" size={20} color={colors.text} />
                    </Pressable>
                </View>
            </Card>

            <Text style={styles.hint}>{t('measure.log.hint')}</Text>
            <Text style={[styles.hint, styles.tips]}>{t('measure.tips')}</Text>

            {MEASUREMENT_SITES.map((site) => {
                const open = guide === site.id;
                const name = t(`measure.site.${site.id}`);
                return (
                    <Card key={site.id}>
                        <View style={styles.siteHeader}>
                            <Text style={styles.name}>{name}</Text>
                            <Pressable
                                onPress={() => setGuide(open ? null : site.id)}
                                style={styles.guideButton}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: open }}
                                accessibilityLabel={`${t('measure.how')}: ${name}`}
                                hitSlop={10}
                                testID={`measure-guide-${site.id}`}
                            >
                                <Text style={styles.guideLink}>{t('measure.how')}</Text>
                                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.secondary} />
                            </Pressable>
                        </View>
                        {open && <Text style={styles.guide}>{t(`measure.guide.${site.id}`)}</Text>}
                        <View style={styles.inputs}>
                            {site.places.map(({ place, side }) => (
                                <View key={place} style={styles.flex}>
                                    <Input
                                        label={side ? t(`measure.side.${side}`) : undefined}
                                        suffix={unit}
                                        value={textOf(place)}
                                        placeholder={previousText(place)}
                                        onChangeText={(text) => {
                                            setTyped((current) => ({ ...current, [place]: text }));
                                            setFinished((current) => current.filter((item) => item !== place));
                                        }}
                                        onFocus={() => { focused.current = place; }}
                                        onBlur={() => {
                                            focused.current = null;
                                            finish(place);
                                        }}
                                        keyboardType="decimal-pad"
                                        accessibilityLabel={side ? `${name}, ${t(`measure.side.${side}`)}` : name}
                                        style={flagged.some((item) => item.place === place) ? styles.inputInvalid : undefined}
                                        testID={`measure-input-${place}`}
                                    />
                                </View>
                            ))}
                        </View>
                        {flagged.some((item) => item.site.id === site.id) && (
                            <Text style={styles.invalidText} accessibilityLiveRegion="polite">
                                {invalidText(site)}
                            </Text>
                        )}
                    </Card>
                );
            })}

            {refused && flagged.length > 0 && (
                <Text style={styles.invalidText}>{t('measure.log.check')}</Text>
            )}
            <Button
                title={t('measure.log.save')}
                onPress={save}
                loading={saving}
                disabled={saving || changed.length === 0}
                style={[styles.save, changed.length === 0 && styles.saveDisabled]}
                testID="measure-save"
            />
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    flex: { flex: 1 },
    dateCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    dateStepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    date: { ...typography.bodyBold, minWidth: 96, textAlign: 'center' },
    stepButton: {
        width: 36,
        height: 36,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceHighlight,
        borderWidth: 1,
        borderColor: colors.border,
    },
    stepDisabled: { opacity: 0.35 },
    hint: { ...typography.caption, color: colors.textSecondary, fontSize: 13 },
    tips: { marginTop: spacing.s, marginBottom: spacing.m },
    siteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.s },
    name: { ...typography.bodyBold, color: colors.text },
    guideButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    guideLink: { ...typography.caption, color: colors.secondary, fontSize: 13 },
    guide: { ...typography.body, color: colors.textSecondary, fontSize: 15, marginBottom: spacing.m },
    inputs: { flexDirection: 'row', gap: spacing.m },
    inputInvalid: { color: colors.error },
    invalidText: { ...typography.alert, color: colors.error, marginBottom: spacing.s },
    save: { marginTop: spacing.s },
    saveDisabled: { opacity: 0.4 },
});
