import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Card } from '../../src/components/common/Card';
import { ChartSpan, MeasurementChart, WeeklySetsChart } from '../../src/components/MeasurementCharts';
import { useMeasurementContext } from '../../src/hooks/useMeasurementContext';
import { describeChange, shortDay } from '../../src/i18n/measurements';
import { useT } from '../../src/i18n/useT';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { useUserStore } from '../../src/store/userStore';
import { colors, spacing, typography } from '../../src/theme/theme';
import {
    changeSinceBlock,
    changeSinceFirst,
    findSite,
    MeasurementChange,
    MeasurementSite,
    pointsOf,
    sideDifference,
    TAPE_ERROR_CM,
} from '../../src/training/measurements';
import { averageWeeklySets, weeklySets } from '../../src/training/muscleSets';
import { startOfWeekKey, toLocalDayKey } from '../../src/utils/date';
import { formatDecimal } from '../../src/utils/number';
import { cmToDisplay, formatHeight, heightUnit } from '../../src/utils/units';

/** The charts look back this far; the history below them has it all. */
const CHART_DAYS = 365;

export default function MeasurementScreen() {
    const { site: id } = useLocalSearchParams<{ site: string }>();
    const site = findSite(id);
    return site ? <SiteDetail site={site} /> : <Redirect href="/measurements" />;
}

/** One measurement: its chart, how it changed, the sets its muscles got, and every value. */
function SiteDetail({ site }: { site: MeasurementSite }) {
    const router = useRouter();
    const { t, language } = useT();
    const { width } = useWindowDimensions();
    const entries = useMeasurementStore((state) => state.entries);
    const units = useUserStore((state) => state.profile.units);
    const context = useMeasurementContext();
    const blockStart = context?.blockStart ?? null;
    const unit = heightUnit(units);
    const name = t(`measure.site.${site.id}`);
    const day = (key: string) => shortDay(key, language);

    const sides = site.places.map(({ place, side }) => ({
        side,
        label: side ? t(`measure.side.${side}`) : null,
        points: pointsOf(entries, place),
    }));
    const measured = sides.filter(({ points }) => points.length > 0);
    const days = [...new Set(measured.flatMap(({ points }) => points.map(({ date }) => date)))].sort().reverse();

    const now = new Date();
    const today = toLocalDayKey(now);
    const oldestShown = toLocalDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - CHART_DAYS));
    const shownDays = days.filter((key) => key >= oldestShown);
    // From the Monday of the first measurement shown, so its week of training is whole.
    const span: ChartSpan | null = shownDays.length > 1
        ? { from: startOfWeekKey(new Date(`${shownDays[shownDays.length - 1]}T12:00:00`)), to: today }
        : null;

    /** The lines of one comparison, a line per side. Null when no side has it. */
    const changeLines = (compare: (points: (typeof sides)[number]['points']) => MeasurementChange | null) => {
        const lines = measured.flatMap(({ side, label, points }) => {
            const change = compare(points);
            return change ? [{ side, label, change }] : [];
        });
        if (lines.length === 0) return null;
        return lines.map(({ side, label, change }) => (
            <View key={side ?? 'single'} style={styles.changeRow}>
                <Text style={styles.change}>{[label, describeChange(change, units, language)].filter(Boolean).join(' · ')}</Text>
                {change.withinError && change.delta !== 0 && <Text style={styles.detail}>{t('measure.withinError')}</Text>}
            </View>
        ));
    };

    const sinceBlock = changeLines((points) => changeSinceBlock(points, blockStart));
    const sinceFirst = changeLines(changeSinceFirst);
    const difference = sideDifference(entries, site);
    const differenceText = difference && formatDecimal(cmToDisplay(Math.abs(difference.delta), units));

    // The sets are read against the same two measurements as the change.
    const compared = measured
        .map(({ points }) => changeSinceBlock(points, blockStart) ?? changeSinceFirst(points))
        .find((change) => change !== null);
    const chartWidth = width - 4 * spacing.m;

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Stack.Screen options={{ title: name }} />

            <Card>
                <Text style={styles.cardTitle}>{t('measure.how')}</Text>
                <Text style={styles.guide}>{t(`measure.guide.${site.id}`)}</Text>
            </Card>

            {measured.length === 0 ? (
                <Text style={styles.guide}>{t('measure.none')}</Text>
            ) : (
                <Card>
                    <Text style={styles.cardTitle}>{t('measure.chart.title', { unit })}</Text>
                    {span ? (
                        <MeasurementChart
                            series={sides.map(({ label, points }) => ({
                                label,
                                points: points
                                    .filter(({ date }) => date >= span.from)
                                    .map(({ date, value }) => ({ date, value: cmToDisplay(value, units) })),
                            }))}
                            span={span}
                            blockStart={blockStart}
                            blockLabel={t('measure.chart.blockStart')}
                            width={chartWidth}
                            accessibilityLabel={t('measure.chart.a11y', { site: name, from: day(span.from), to: day(span.to) })}
                        />
                    ) : (
                        <Text style={styles.guide}>{t('measure.chart.needTwo')}</Text>
                    )}
                </Card>
            )}

            {days.length > 1 && context && (
                <Card>
                    <Text style={styles.cardTitle}>{t('measure.block.title')}</Text>
                    {sinceBlock ?? (
                        <Text style={styles.guide}>
                            {blockStart ? t('measure.block.notYet', { date: day(blockStart) }) : t('measure.block.none')}
                        </Text>
                    )}
                    {sinceFirst && (
                        <>
                            <View style={styles.divider} />
                            <Text style={styles.cardTitle}>{t('measure.first.title')}</Text>
                            {sinceFirst}
                        </>
                    )}
                </Card>
            )}

            {difference && (
                <Card>
                    <Text style={styles.change} testID="measure-sides">
                        {t(
                            Number(differenceText) === 0
                                ? 'measure.sideDifference.same'
                                : difference.delta > 0 ? 'measure.sideDifference.left' : 'measure.sideDifference.right',
                            { delta: differenceText ?? '', unit, date: day(difference.date) }
                        )}
                    </Text>
                    <Text style={styles.detail}>
                        {t('measure.sideDifference.hint', { error: formatDecimal(cmToDisplay(TAPE_ERROR_CM, units)), unit })}
                    </Text>
                </Card>
            )}

            {span && context && site.muscles.length > 0 && (
                <Card>
                    {site.muscles.map((group) => {
                        const muscle = t(`measure.muscle.${group}`);
                        const average = compared ? averageWeeklySets(context.log, group, compared.from.date, compared.to.date) : null;
                        return (
                            <View key={group} style={styles.muscle}>
                                <Text style={styles.cardTitle}>{t('measure.sets.title', { muscle })}</Text>
                                {average !== null && compared && (
                                    <Text style={styles.detail} testID={`measure-sets-${group}`}>
                                        {t('measure.sets.average', {
                                            n: formatDecimal(average),
                                            from: day(compared.from.date),
                                            to: day(compared.to.date),
                                        })}
                                    </Text>
                                )}
                                <WeeklySetsChart
                                    weeks={weeklySets(context.log, group, span.from, span.to)}
                                    span={span}
                                    width={chartWidth}
                                    accessibilityLabel={t('measure.sets.a11y', { muscle })}
                                />
                            </View>
                        );
                    })}
                    <Text style={styles.detail}>{t('measure.sets.hint')}</Text>
                </Card>
            )}

            {days.length > 0 && (
                <Card>
                    <Text style={styles.cardTitle}>{t('measure.history')}</Text>
                    <Text style={styles.detail}>{t('measure.history.hint')}</Text>
                    {days.map((key) => (
                        <Pressable
                            key={key}
                            onPress={() => router.push({ pathname: '/measurements/log', params: { date: key } })}
                            style={styles.historyRow}
                            accessibilityRole="button"
                            testID={`measure-day-${key}`}
                        >
                            <Text style={styles.guide}>{day(key)}</Text>
                            <Text style={styles.value}>
                                {`${sides
                                    .map(({ points }) => points.find(({ date }) => date === key))
                                    .map((point) => (point ? formatHeight(point.value, units) : '—'))
                                    .join(' / ')} ${unit}`}
                            </Text>
                        </Pressable>
                    ))}
                </Card>
            )}
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    cardTitle: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.xs },
    guide: { ...typography.body, color: colors.textSecondary, fontSize: 15 },
    changeRow: { marginTop: spacing.xs },
    change: { ...typography.body, color: colors.text },
    detail: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.m },
    muscle: { marginBottom: spacing.m },
    historyRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        minHeight: 48,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        marginTop: spacing.xs,
    },
    value: { ...typography.bodyBold, color: colors.text },
});
