import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OneRepMax } from '../../services/analyticsService';
import { colors, spacing, typography } from '../../theme/theme';
import { dateLocale, Language, translate } from '../../i18n';
import { localizeExerciseName } from '../../i18n/content';
import { useT } from '../../i18n/useT';
import { parseLocalDay } from '../../utils/date';
import { formatWeight, Units, weightUnit } from '../../utils/units';
import { Card } from '../common/Card';

interface Props {
    prs: OneRepMax[];
    units?: Units;
}

/** "120 kg", or for an assisted machine the help used: "25 kg assist". */
function formatRecord(pr: OneRepMax, units: Units, language: Language): string {
    const value = `${formatWeight(pr.weight, units)} ${weightUnit(units)}`;
    if (pr.assistedReps === undefined) return value;
    return pr.weight > 0 ? translate(language, 'records.assist', { weight: value }) : translate(language, 'records.noAssist');
}

/** The date, after the reps for an assisted record, whose reps break ties at the same assistance. */
function formatRecordDetail(pr: OneRepMax, language: Language): string {
    const date = parseLocalDay(pr.date).toLocaleDateString(dateLocale(language));
    return pr.assistedReps === undefined ? date : translate(language, 'records.repsOn', { reps: pr.assistedReps, date });
}

export const PRWidget = ({ prs, units = 'metric' }: Props) => {
    const { t, language } = useT();
    if (!prs.length) {
        return (
            <Card style={styles.container}>
                <View style={styles.header}>
                    <Ionicons name="trophy" size={20} color={colors.accent} />
                    <Text style={styles.title}>{t('records.recent')}</Text>
                </View>
                <Text style={styles.emptyText}>{t('records.empty')}</Text>
            </Card>
        );
    }

    return (
        <Card style={styles.container}>
            <View style={styles.header}>
                <Ionicons name="trophy" size={20} color={colors.accent} />
                <Text style={styles.title}>{t('records.title')}</Text>
            </View>

            {prs.map((pr) => (
                <View key={pr.exerciseName} style={styles.row}>
                    <Text style={styles.exerciseName} numberOfLines={1}>{localizeExerciseName(pr.exerciseName, language)}</Text>
                    <View style={styles.valueContainer}>
                        <Text style={styles.weight}>{formatRecord(pr, units, language)}</Text>
                        <Text style={styles.date}>{formatRecordDetail(pr, language)}</Text>
                    </View>
                </View>
            ))}
        </Card>
    );
};

const styles = StyleSheet.create({
    container: {
        marginBottom: spacing.m,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: spacing.m,
    },
    title: {
        ...typography.h3,
        marginLeft: spacing.s,
    },
    emptyText: {
        ...typography.body,
        color: colors.textSecondary,
        fontStyle: 'italic',
    },
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.s,
        paddingVertical: spacing.xs,
        borderBottomWidth: 1,
        borderBottomColor: colors.surfaceHighlight,
    },
    exerciseName: {
        ...typography.body,
        fontWeight: '600',
        color: colors.text,
        flex: 1,
        marginRight: spacing.m,
    },
    valueContainer: {
        alignItems: 'flex-end',
    },
    weight: {
        ...typography.h3,
        color: colors.accent,
    },
    date: {
        ...typography.caption,
        color: colors.textSecondary,
    },
});
