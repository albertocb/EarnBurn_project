import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OneRepMax } from '../../services/analyticsService';
import { colors, spacing, typography } from '../../theme/theme';
import { parseLocalDay } from '../../utils/date';
import { formatWeight, Units, weightUnit } from '../../utils/units';
import { Card } from '../common/Card';

interface Props {
    prs: OneRepMax[];
    units?: Units;
}

/** "120 kg", or for an assisted machine the help used: "25 kg assist". */
function formatRecord(pr: OneRepMax, units: Units): string {
    if (pr.assistedReps === undefined || pr.weight > 0) {
        const value = `${formatWeight(pr.weight, units)} ${weightUnit(units)}`;
        return pr.assistedReps === undefined ? value : `${value} assist`;
    }
    return 'No assist';
}

/** The date, after the reps for an assisted record, whose reps break ties at the same assistance. */
function formatRecordDetail(pr: OneRepMax): string {
    const date = parseLocalDay(pr.date).toLocaleDateString();
    return pr.assistedReps === undefined ? date : `${pr.assistedReps} reps · ${date}`;
}

export const PRWidget = ({ prs, units = 'metric' }: Props) => {
    if (!prs.length) {
        return (
            <Card style={styles.container}>
                <View style={styles.header}>
                    <Ionicons name="trophy" size={20} color={colors.accent} />
                    <Text style={styles.title}>Recent Records</Text>
                </View>
                <Text style={styles.emptyText}>No personal records yet. Start lifting!</Text>
            </Card>
        );
    }

    return (
        <Card style={styles.container}>
            <View style={styles.header}>
                <Ionicons name="trophy" size={20} color={colors.accent} />
                <Text style={styles.title}>Estimated 1RM Records</Text>
            </View>

            {prs.map((pr) => (
                <View key={pr.exerciseName} style={styles.row}>
                    <Text style={styles.exerciseName} numberOfLines={1}>{pr.exerciseName}</Text>
                    <View style={styles.valueContainer}>
                        <Text style={styles.weight}>{formatRecord(pr, units)}</Text>
                        <Text style={styles.date}>{formatRecordDetail(pr)}</Text>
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
