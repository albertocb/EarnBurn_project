import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BodyMap, BodyView } from '../../src/components/BodyMap';
import { Card } from '../../src/components/common/Card';
import { ExportReportSheet } from '../../src/components/ExportReportSheet';
import { PhysioCard } from '../../src/components/PhysioCard';
import { exercises as allExercises } from '../../src/data/exercises';
import { dateLocale, Language } from '../../src/i18n';
import { localizeExerciseName } from '../../src/i18n/content';
import { describeRegion, describeZone } from '../../src/i18n/discomfort';
import { useT } from '../../src/i18n/useT';
import { workoutRepository } from '../../src/repositories/workoutRepository';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { BodyRegion, BodySide, DiscomfortIntensity, formatScore, SavedDiscomfortReport, zoneKey } from '../../src/training/discomfort';
import { filterByZone, groupBySession, summarizeZones } from '../../src/training/discomfortHistory';
import {
    DISCOMFORT_LOOKBACK_DAYS,
    DiscomfortContext,
    getPhysioAdvice,
    getZoneStates,
    ZoneState,
} from '../../src/training/discomfortRules';
import { LoggedExercise } from '../../src/training/loadRamp';

const DAY_MS = 24 * 60 * 60 * 1000;
const catalogByName = new Map(allExercises.map((exercise) => [exercise.name, exercise]));

/** Zones on the figure: reported within the rules' window, or only before it. */
const RECENT_FILL = colors.warning;
const OLDER_FILL = 'rgba(255, 193, 7, 0.35)';
const FADED_FILL = 'rgba(255, 193, 7, 0.2)';
const INTENSITY_COLOR: Record<DiscomfortIntensity, string> = {
    mild: colors.warning,
    moderate: '#FF8A00',
    severe: colors.error,
};

interface Loaded {
    reports: SavedDiscomfortReport[];
    /** Exercises logged within the rules' window, to tell which sessions loaded a zone. */
    log: LoggedExercise[];
    /** When it was read: the history is described as of then. */
    now: number;
}

/** "3 Dec", with the year when it is not this one. */
function shortDate(iso: string, language: Language, now: Date): string {
    const date = new Date(iso);
    return date.toLocaleDateString(dateLocale(language), {
        day: 'numeric',
        month: 'short',
        ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    });
}

/** "Thursday, 3 December 2026". */
function longDate(iso: string, language: Language): string {
    const text = new Date(iso).toLocaleDateString(dateLocale(language), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
    return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/**
 * Everything reported about tendons and joints, to read back later: what the
 * rules are doing now, where it has hurt on a figure, and each report by
 * session. A zone, tapped on the figure or in the list, shows only its reports.
 */
export default function DiscomfortHistoryScreen() {
    const { t, tp, language } = useT();
    const { width } = useWindowDimensions();
    const [data, setData] = useState<Loaded | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const now = Date.now();
        const since = new Date(now - DISCOMFORT_LOOKBACK_DAYS * DAY_MS).toISOString();
        Promise.all([workoutRepository.getDiscomfortHistory(), workoutRepository.getLoggedExercisesSince(since)])
            .then(([reports, log]) => {
                if (!cancelled) setData({ reports, log, now });
            })
            .catch((e) => console.error('Failed to load the discomfort history', e));
        return () => {
            cancelled = true;
        };
    }, []);

    const header = <Stack.Screen options={{ title: t('history.title') }} />;

    if (!data) {
        return (
            <View style={styles.loading}>
                {header}
                <ActivityIndicator color={colors.primary} />
            </View>
        );
    }

    if (data.reports.length === 0) {
        return (
            <View style={styles.screen}>
                {header}
                <Text style={[styles.intro, styles.empty]} testID="history-empty">{t('history.empty')}</Text>
            </View>
        );
    }

    const now = new Date(data.now);
    const since = data.now - DISCOMFORT_LOOKBACK_DAYS * DAY_MS;
    const context: DiscomfortContext = {
        reports: data.reports.filter((report) => new Date(report.date).getTime() >= since),
        log: data.log,
        catalogByName,
    };
    const states = getZoneStates(context);
    const physio = getPhysioAdvice(context, now);
    const zones = summarizeZones(data.reports, now, DISCOMFORT_LOOKBACK_DAYS);
    const selectedZone = zones.find((zone) => zone.key === selected);
    // With a zone picked, the others step back so it stands out.
    const marks = Object.fromEntries(zones.map((zone) => [
        zone.key,
        selectedZone ? FADED_FILL : zone.recent ? RECENT_FILL : OLDER_FILL,
    ]));
    const sessions = groupBySession(filterByZone(data.reports, selectedZone ? selectedZone.key : null));

    const toggle = (key: string) => setSelected((current) => (current === key ? null : key));
    /** A tap on the figure picks the zone if anything was reported there, on that side or with no side. */
    const selectOnFigure = (region: BodyRegion, side?: BodySide) => {
        const key = zoneKey({ region, side });
        if (zones.some((zone) => zone.key === key)) toggle(key);
        else if (zones.some((zone) => zone.key === region)) toggle(region);
    };

    const date = (iso: string) => shortDate(iso, language, now);
    const intensityLabel = (intensity: DiscomfortIntensity) => t(`discomfort.intensity.${intensity}`);

    const describeState = (state: ZoneState) => {
        const zone = describeRegion(state.zone, t);
        switch (state.kind) {
            case 'pause':
                return t('history.state.pause', { zone, date: date(state.since), cause: t(`history.cause.${state.cause}`) });
            case 'hold':
                return t('history.state.hold', { zone });
            case 'return':
                return t('history.state.return', { zone });
        }
    };

    /** What the report answers, and how it went: "During Barbell Squat · Moderate · eased with the warm-up". */
    const describeReport = (report: SavedDiscomfortReport) => {
        const parts: string[] = [];
        if (report.kind === 'exercise') {
            parts.push(t('discomfort.in', { exercise: localizeExerciseName(report.exerciseName ?? '', language) }));
            if (report.intensity) parts.push(report.score !== undefined ? `${intensityLabel(report.intensity)} ${formatScore(report)}` : intensityLabel(report.intensity));
            if (report.easedWithWarmup !== undefined) parts.push(t(report.easedWithWarmup ? 'history.eased.yes' : 'history.eased.no'));
        } else {
            parts.push(t(report.kind === 'morning' ? 'history.kind.morning' : 'history.kind.spot'));
            if (report.trend) parts.push(t(`history.trend.${report.trend}`));
        }
        return parts.join(' · ');
    };

    const figureWidth = Math.min(170, (width - 3 * spacing.m) / 2);
    const figure = (view: BodyView) => (
        <View style={styles.figure}>
            <Text style={styles.figureLabel}>{t(`discomfort.view.${view}`)}</Text>
            <BodyMap view={view} width={figureWidth} marks={marks} selected={selectedZone?.zone} onSelect={selectOnFigure} />
        </View>
    );

    return (
        <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
            {header}
            <Text style={styles.intro}>{t('history.intro')}</Text>
            <Pressable
                onPress={() => setExporting(true)}
                style={styles.export}
                accessibilityRole="button"
                testID="history-export"
            >
                <Ionicons name="document-text-outline" size={18} color={colors.primary} />
                <Text style={styles.exportText}>{t('history.export')}</Text>
            </Pressable>
            <ExportReportSheet visible={exporting} onClose={() => setExporting(false)} />

            {states.length > 0 && (
                <Card style={styles.nowCard}>
                    <Text style={styles.nowTitle} testID="history-now">{t('history.now')}</Text>
                    {states.map((state) => (
                        <Text key={zoneKey(state.zone)} style={styles.nowLine}>{describeState(state)}</Text>
                    ))}
                    <Text style={styles.nowScope}>{t('history.nowScope')}</Text>
                </Card>
            )}
            {physio.length > 0 && <PhysioCard items={physio} />}

            <View style={styles.figures}>
                {figure('front')}
                {figure('back')}
            </View>
            <View style={styles.legend}>
                <View style={[styles.swatch, { backgroundColor: RECENT_FILL }]} />
                <Text style={styles.legendText}>{t('history.legend.recent')}</Text>
                <View style={[styles.swatch, { backgroundColor: OLDER_FILL }]} />
                <Text style={styles.legendText}>{t('history.legend.older')}</Text>
            </View>

            <View style={styles.chips}>
                <Pressable
                    onPress={() => setSelected(null)}
                    style={[styles.chip, !selectedZone && styles.chipSelected]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !selectedZone }}
                    testID="history-zone-all"
                >
                    <Text style={[styles.chipText, !selectedZone && styles.chipTextSelected]}>
                        {`${t('history.all')} · ${data.reports.length}`}
                    </Text>
                </Pressable>
                {zones.map((zone) => {
                    const isSelected = zone.key === selectedZone?.key;
                    const name = describeRegion(zone.zone, t);
                    return (
                        <Pressable
                            key={zone.key}
                            onPress={() => toggle(zone.key)}
                            style={[styles.chip, isSelected && styles.chipSelected]}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={`${name}, ${tp('history.times', zone.count)}`}
                            testID={`history-zone-${zone.key}`}
                        >
                            <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{`${name} · ${zone.count}`}</Text>
                        </Pressable>
                    );
                })}
            </View>

            {selectedZone && (
                <Text style={styles.zoneSummary} testID="history-zone-summary">
                    {tp('history.zone.summary', selectedZone.count, { first: date(selectedZone.firstDate), last: date(selectedZone.lastDate) })}
                    {selectedZone.worst
                        ? ` ${t('history.zone.worst', { intensity: intensityLabel(selectedZone.worst).toLocaleLowerCase() })}`
                        : ''}
                </Text>
            )}

            {sessions.map((session) => (
                <View key={session.sessionId} style={styles.session} testID={`history-session-${session.sessionId}`}>
                    <Text style={styles.sessionDate}>{longDate(session.date, language)}</Text>
                    {session.reports.map((report) => (
                        <View key={report.id} style={styles.report} testID={`history-report-${report.id}`}>
                            <View
                                style={[
                                    styles.intensityBar,
                                    { backgroundColor: report.intensity ? INTENSITY_COLOR[report.intensity] : colors.textDim },
                                ]}
                            />
                            <View style={styles.reportBody}>
                                <Text style={styles.reportZone}>{describeZone(report, t)}</Text>
                                <Text style={styles.reportDetail}>{describeReport(report)}</Text>
                                {report.nextMorning && (
                                    <Text style={[styles.reportDetail, report.nextMorning !== 'fine' && styles.reportWorse]}>
                                        {t(`history.nextMorning.${report.nextMorning}`)}
                                    </Text>
                                )}
                                {report.note && <Text style={styles.reportNote}>{language === 'es' ? `«${report.note}»` : `“${report.note}”`}</Text>}
                            </View>
                        </View>
                    ))}
                </View>
            ))}

            <Text style={styles.disclaimer}>{t('discomfort.disclaimer')}</Text>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    loading: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' },
    content: { padding: spacing.m, paddingBottom: spacing.xl },
    intro: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.m },
    empty: { padding: spacing.m },
    export: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: spacing.s,
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.primary,
        marginBottom: spacing.m,
    },
    exportText: { ...typography.bodyBold, color: colors.primary, fontSize: 14 },
    nowCard: { borderColor: colors.warning },
    nowTitle: { ...typography.bodyBold, color: colors.warning },
    nowLine: { ...typography.body, color: colors.text, fontSize: 15, marginTop: spacing.s },
    nowScope: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.s },
    figures: { flexDirection: 'row', justifyContent: 'space-around', marginTop: spacing.s },
    figure: { alignItems: 'center' },
    figureLabel: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.xs },
    legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.s, marginTop: spacing.m },
    swatch: { width: 12, height: 12, borderRadius: 3 },
    legendText: { ...typography.caption, color: colors.textSecondary, marginRight: spacing.s },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.l },
    chip: {
        paddingHorizontal: spacing.m,
        paddingVertical: spacing.s,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceHighlight,
    },
    chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { ...typography.caption, color: colors.text, fontWeight: '600' },
    chipTextSelected: { color: colors.background },
    zoneSummary: { ...typography.body, color: colors.textSecondary, fontSize: 14, marginTop: spacing.m },
    session: { marginTop: spacing.l },
    sessionDate: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.s },
    report: {
        flexDirection: 'row',
        backgroundColor: colors.surface,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: spacing.s,
        overflow: 'hidden',
    },
    intensityBar: { width: 4 },
    reportBody: { flex: 1, padding: spacing.m, gap: spacing.xs },
    reportZone: { ...typography.bodyBold, color: colors.text, fontSize: 15 },
    reportDetail: { ...typography.caption, color: colors.textSecondary },
    reportWorse: { color: colors.warning },
    reportNote: { ...typography.caption, color: colors.text, fontStyle: 'italic' },
    disclaimer: { ...typography.caption, color: colors.textDim, marginTop: spacing.l },
});
